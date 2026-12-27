import uuid
from pathlib import Path

import psycopg
import pytest
from alembic import command
from sqlalchemy import create_engine, text
from sqlalchemy.exc import IntegrityError, ProgrammingError

from app import config
from app.billing import dao as billing_dao
from app.documents import dao
from app.documents.models import Document, DocumentPlacement
from app.documents.sniff import PdfFacts
from app.documents.types import DocumentScope, DocumentType
from tests.support import alembic_config, reset_schema

FIXTURE = Path(__file__).parent / "fixtures" / "documents" / "client_agreement.pdf"


def _make_document(db_session, tenant_id, *, household_id=None, key=None) -> Document:
    document = Document(
        tenant_id=tenant_id,
        document_key=key or f"doc-{uuid.uuid4().hex[:8]}",
        doc_type=DocumentType.contract,
        title="Agreement",
        household_id=household_id,
    )
    db_session.add(document)
    db_session.commit()
    return document


def test_client_placement_without_household_is_rejected(db_session, tenant_id):
    document = _make_document(db_session, tenant_id)
    db_session.add(
        DocumentPlacement(
            document_id=document.id,
            scope=DocumentScope.client,
            household_id=None,
            placed_by="test",
        )
    )
    with pytest.raises(IntegrityError) as exc_info:
        db_session.commit()
    assert exc_info.value.orig.sqlstate == "23514"


def test_firm_placement_with_household_is_rejected(db_session, tenant_id):
    household = billing_dao.create_household(db_session, tenant_id=tenant_id, name="Tremblay")
    document = _make_document(db_session, tenant_id)
    db_session.add(
        DocumentPlacement(
            document_id=document.id,
            scope=DocumentScope.firm,
            household_id=household.id,
            placed_by="test",
        )
    )
    with pytest.raises(IntegrityError) as exc_info:
        db_session.commit()
    assert exc_info.value.orig.sqlstate == "23514"


def test_latest_placement_wins(db_session, tenant_id):
    household = billing_dao.create_household(db_session, tenant_id=tenant_id, name="Tremblay")
    document = _make_document(db_session, tenant_id)

    dao.place_document(db_session, document.id, DocumentScope.unassigned, None, "test")
    dao.place_document(db_session, document.id, DocumentScope.client, household.id, "test")
    db_session.commit()

    placement = dao.current_placement(db_session, document.id)
    assert placement == dao.Placement(scope=DocumentScope.client, household_id=household.id)


def test_ingest_writes_the_first_placement(db_session, tenant_id):
    household = billing_dao.create_household(db_session, tenant_id=tenant_id, name="Tremblay")
    data = FIXTURE.read_bytes()

    with_hh = dao.register_upload(
        db_session,
        tenant_id=tenant_id,
        document_key=f"tremblay-{uuid.uuid4().hex[:6]}",
        title="Tremblay IMA",
        source_url=None,
        data=data,
        facts=PdfFacts(2, len(data)),
        uploaded_by="test",
        store_root=config.DOCUMENT_STORE_DIR,
        household_id=household.id,
    ).document
    without_hh = dao.register_upload(
        db_session,
        tenant_id=tenant_id,
        document_key=f"unassigned-{uuid.uuid4().hex[:6]}",
        title="Unassigned IMA",
        source_url=None,
        data=data,
        facts=PdfFacts(2, len(data)),
        uploaded_by="test",
        store_root=config.DOCUMENT_STORE_DIR,
        household_id=None,
    ).document

    assert dao.current_placement(db_session, with_hh.id) == dao.Placement(
        scope=DocumentScope.client, household_id=household.id
    )
    assert dao.current_placement(db_session, without_hh.id) == dao.Placement(
        scope=DocumentScope.unassigned, household_id=None
    )


def test_app_role_cannot_update_a_placement(db_session, tenant_id):
    document = _make_document(db_session, tenant_id)
    dao.place_document(db_session, document.id, DocumentScope.unassigned, None, "test")
    db_session.commit()

    with pytest.raises(ProgrammingError) as exc_info:
        db_session.execute(
            text("UPDATE document_placements SET scope = 'firm' WHERE document_id = :doc_id"),
            {"doc_id": document.id},
        )
    assert isinstance(exc_info.value.orig, psycopg.errors.InsufficientPrivilege)


def test_migration_backfills_existing_documents():
    url = config.MIGRATION_ROUNDTRIP_DATABASE_URL
    reset_schema(url)
    alembic = alembic_config(url)
    command.upgrade(alembic, "0018_access_users_sessions")

    engine = create_engine(url)
    try:
        with engine.begin() as conn:
            t_id = conn.execute(
                text("INSERT INTO tenants (id, name) VALUES (gen_random_uuid(), 'Backfill Tenant') RETURNING id")
            ).scalar_one()
            hh_id = conn.execute(
                text("INSERT INTO households (id, tenant_id, name) VALUES (gen_random_uuid(), :t, 'Tremblay') RETURNING id"),
                {"t": t_id},
            ).scalar_one()
            doc_client = conn.execute(
                text(
                    "INSERT INTO documents (id, tenant_id, document_key, doc_type, title, household_id)"
                    " VALUES (gen_random_uuid(), :t, 'client-doc', 'contract', 'Client Doc', :hh) RETURNING id"
                ),
                {"t": t_id, "hh": hh_id},
            ).scalar_one()
            doc_unassigned = conn.execute(
                text(
                    "INSERT INTO documents (id, tenant_id, document_key, doc_type, title, household_id)"
                    " VALUES (gen_random_uuid(), :t, 'unassigned-doc', 'contract', 'Unassigned Doc', NULL) RETURNING id"
                ),
                {"t": t_id},
            ).scalar_one()

        command.upgrade(alembic, "head")

        with engine.connect() as conn:
            rows = {
                row.document_id: row
                for row in conn.execute(
                    text(
                        "SELECT document_id, scope::text AS scope, household_id, placed_by"
                        " FROM document_current_placement"
                        " WHERE document_id IN (:c, :u)"
                    ),
                    {"c": doc_client, "u": doc_unassigned},
                )
            }
        assert rows[doc_client].scope == "client"
        assert rows[doc_client].household_id == hh_id
        assert rows[doc_client].placed_by == "migration"
        assert rows[doc_unassigned].scope == "unassigned"
        assert rows[doc_unassigned].household_id is None
        assert rows[doc_unassigned].placed_by == "migration"
    finally:
        engine.dispose()
