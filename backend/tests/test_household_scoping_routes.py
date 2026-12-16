import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from pathlib import Path

from app import config
from app.access import dao as access_dao
from app.access.types import Principal, Role
from app.billing import dao as billing_dao
from app.documents import dao as documents_dao
from app.documents.models import Document, DocumentVersion
from app.documents.store import original_path
from app.documents.types import DocumentScope, DocumentType
from tests.support import make_tenant, make_user

from tests.test_household_scoping_leaks import LeakWorld, _headers, _make_document, make_leak_world


@pytest.fixture(autouse=True)
def _demo_off(monkeypatch):
    monkeypatch.setattr(config, "DEMO_MODE", False)


def _principal(tenant_id: uuid.UUID, user, role: Role) -> Principal:
    return Principal(kind="user", tenant_id=tenant_id, user_id=user.id, role=role)


def _give_world_versions(session: Session, w: LeakWorld) -> None:
    """Give every document in the world a DocumentVersion so route reads (_row) don't 404."""
    for doc_id in (w.doc_a, w.doc_b, w.doc_firm, w.doc_unassigned):
        session.add(
            DocumentVersion(
                document_id=doc_id,
                version=1,
                file_sha256="0" * 64,
                mime_type="application/pdf",
                byte_size=1,
                page_count=1,
                uploaded_by="test",
            )
        )
        # FileResponse stats the real file, so write a placeholder at the content-addressed path.
        path = original_path(config.DOCUMENT_STORE_DIR, "0" * 64)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"%PDF-1.4 fake")
    session.commit()


# --- Route visibility tests (Task 6) ---

def test_list_shows_only_entitled_documents(client, db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    _give_world_versions(db_session, w)

    # Advisor A (book = [hh_a]) should see doc_a + doc_firm
    r = client.get("/documents", headers=_headers(db_session, w.advisor_a))
    assert r.status_code == 200
    ids = {uuid.UUID(d["id"]) for d in r.json()}
    assert ids == {w.doc_a, w.doc_firm}

    # Advisor B (book = [hh_b]) should see doc_b + doc_firm
    r = client.get("/documents", headers=_headers(db_session, w.advisor_b))
    assert r.status_code == 200
    ids = {uuid.UUID(d["id"]) for d in r.json()}
    assert ids == {w.doc_b, w.doc_firm}

    # Advisor C (empty book) should see doc_firm only
    r = client.get("/documents", headers=_headers(db_session, w.advisor_c))
    assert r.status_code == 200
    ids = {uuid.UUID(d["id"]) for d in r.json()}
    assert ids == {w.doc_firm}

    # Billing/compliance wide should see all
    for user in (w.billing, w.compliance):
        r = client.get("/documents", headers=_headers(db_session, user))
        assert r.status_code == 200
        ids = {uuid.UUID(d["id"]) for d in r.json()}
        assert ids == {w.doc_a, w.doc_b, w.doc_firm, w.doc_unassigned}

    # Admin sees firm only
    r = client.get("/documents", headers=_headers(db_session, w.admin))
    assert r.status_code == 200
    ids = {uuid.UUID(d["id"]) for d in r.json()}
    assert ids == {w.doc_firm}


def test_detail_foreign_404_identical_shape_to_missing(client, db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    _give_world_versions(db_session, w)
    headers_a = _headers(db_session, w.advisor_a)

    # Advisor A can see their own doc
    r = client.get(f"/documents/{w.doc_a}", headers=headers_a)
    assert r.status_code == 200
    assert r.json()["id"] == str(w.doc_a)

    # Advisor A cannot see foreign doc_b -> 404
    r = client.get(f"/documents/{w.doc_b}", headers=headers_a)
    assert r.status_code == 404
    error_foreign = r.json()

    # Missing document also 404
    missing_id = uuid.uuid4()
    r = client.get(f"/documents/{missing_id}", headers=headers_a)
    assert r.status_code == 404
    error_missing = r.json()

    # Shapes must be identical (same type/title/status; only the cited ID differs in detail)
    assert error_foreign["type"] == error_missing["type"] == "/problems/document-not-found"
    assert error_foreign["title"] == error_missing["title"] == "Document not found"
    assert error_foreign["status"] == error_missing["status"] == 404
    assert error_foreign["detail"] == f"Document {w.doc_b} does not exist."
    assert error_missing["detail"] == f"Document {missing_id} does not exist."


def test_pdf_foreign_404_no_bytes_and_scoped_cache_header(client, db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    _give_world_versions(db_session, w)
    headers_a = _headers(db_session, w.advisor_a)

    # Advisor A can access their own PDF
    r = client.get(f"/documents/{w.doc_a}/versions/1/file", headers=headers_a)
    assert r.status_code == 200
    assert r.headers["content-type"] == "application/pdf"
    # In non-demo mode: private, no-store
    assert r.headers["cache-control"] == "private, no-store"

    # Advisor A cannot access foreign PDF -> 404, no file bytes leaked
    r = client.get(f"/documents/{w.doc_b}/versions/1/file", headers=headers_a)
    assert r.status_code == 404
    assert r.headers["content-type"].startswith("application/problem+json")
    assert b"%PDF" not in r.content  # no document content leaked

    # Missing PDF also 404
    missing_id = uuid.uuid4()
    r = client.get(f"/documents/{missing_id}/versions/1/file", headers=headers_a)
    assert r.status_code == 404


def test_terms_and_timeline_foreign_404(client, db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    _give_world_versions(db_session, w)
    headers_a = _headers(db_session, w.advisor_a)

    # Advisor A can see terms for own doc
    r = client.get(f"/documents/{w.doc_a}/terms", headers=headers_a)
    assert r.status_code == 200

    # Advisor A cannot see terms for foreign doc -> 404
    r = client.get(f"/documents/{w.doc_b}/terms", headers=headers_a)
    assert r.status_code == 404

    # Advisor A can see timeline for own doc
    r = client.get(f"/documents/{w.doc_a}/timeline", headers=headers_a)
    assert r.status_code == 200

    # Advisor A cannot see timeline for foreign doc -> 404
    r = client.get(f"/documents/{w.doc_b}/timeline", headers=headers_a)
    assert r.status_code == 404


def test_unassigned_visible_only_to_billing_and_compliance_on_routes(client, db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    _give_world_versions(db_session, w)

    # Advisor should NOT see unassigned on any route
    headers_advisor = _headers(db_session, w.advisor_a)
    r = client.get("/documents", headers=headers_advisor)
    ids = {uuid.UUID(d["id"]) for d in r.json()}
    assert w.doc_unassigned not in ids

    # Billing SHOULD see unassigned on list
    headers_billing = _headers(db_session, w.billing)
    r = client.get("/documents", headers=headers_billing)
    ids = {uuid.UUID(d["id"]) for d in r.json()}
    assert w.doc_unassigned in ids

    # Compliance SHOULD see unassigned on list
    headers_compliance = _headers(db_session, w.compliance)
    r = client.get("/documents", headers=headers_compliance)
    ids = {uuid.UUID(d["id"]) for d in r.json()}
    assert w.doc_unassigned in ids

    # Billing/compliance can access unassigned detail/pdf/terms/timeline
    for user, headers in [(w.billing, headers_billing), (w.compliance, headers_compliance)]:
        for route in ("", f"/versions/1/file", "/terms", "/timeline"):
            r = client.get(f"/documents/{w.doc_unassigned}{route}", headers=headers)
            assert r.status_code == 200, f"{user} failed on {route}: {r.status_code}"


def test_list_household_selection_validated(client, db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    _give_world_versions(db_session, w)
    headers_a = _headers(db_session, w.advisor_a)

    # No household param -> wide mode (advisor's book + firm)
    r = client.get("/documents", headers=headers_a)
    assert r.status_code == 200
    ids = {uuid.UUID(d["id"]) for d in r.json()}
    assert ids == {w.doc_a, w.doc_firm}

    # Valid household selection (own household) -> narrow mode
    r = client.get(f"/documents?household_id={w.hh_a}", headers=headers_a)
    assert r.status_code == 200
    ids = {uuid.UUID(d["id"]) for d in r.json()}
    assert ids == {w.doc_a, w.doc_firm}

    # A foreign household is indistinguishable from one that does not exist
    missing_id = uuid.uuid4()
    foreign = client.get(f"/documents?household_id={w.hh_b}", headers=headers_a)
    missing = client.get(f"/documents?household_id={missing_id}", headers=headers_a)
    assert foreign.status_code == missing.status_code == 404
    assert foreign.text.replace(str(w.hh_b), "ID") == missing.text.replace(str(missing_id), "ID")

    # Admin has no entitled households -> any selection fails closed
    headers_admin = _headers(db_session, w.admin)
    r = client.get(f"/documents?household_id={w.hh_a}", headers=headers_admin)
    assert r.status_code == 404

    # Billing can narrow to a household they're entitled to
    headers_billing = _headers(db_session, w.billing)
    r = client.get(f"/documents?household_id={w.hh_a}", headers=headers_billing)
    assert r.status_code == 200
    ids = {uuid.UUID(d["id"]) for d in r.json()}
    assert ids == {w.doc_a, w.doc_firm}  # unassigned excluded in household mode


def test_reassigned_document_disappears_from_old_household_routes(client, db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    _give_world_versions(db_session, w)
    headers_a = _headers(db_session, w.advisor_a)
    headers_b = _headers(db_session, w.advisor_b)

    # Initially advisor_a sees doc_a, advisor_b does not
    r = client.get("/documents", headers=headers_a)
    assert w.doc_a in {uuid.UUID(d["id"]) for d in r.json()}
    r = client.get("/documents", headers=headers_b)
    assert w.doc_a not in {uuid.UUID(d["id"]) for d in r.json()}

    # Reassign doc_a from hh_a to hh_b
    documents_dao.place_document(db_session, w.doc_a, DocumentScope.client, w.hh_b, placed_by="test")
    db_session.commit()

    # Now advisor_b sees it, advisor_a does not
    r = client.get("/documents", headers=headers_a)
    assert w.doc_a not in {uuid.UUID(d["id"]) for d in r.json()}
    r = client.get("/documents", headers=headers_b)
    assert w.doc_a in {uuid.UUID(d["id"]) for d in r.json()}

    # Detail/PDF/terms/timeline follow the move
    r = client.get(f"/documents/{w.doc_a}", headers=headers_a)
    assert r.status_code == 404
    r = client.get(f"/documents/{w.doc_a}", headers=headers_b)
    assert r.status_code == 200

    r = client.get(f"/documents/{w.doc_a}/versions/1/file", headers=headers_a)
    assert r.status_code == 404
    r = client.get(f"/documents/{w.doc_a}/versions/1/file", headers=headers_b)
    assert r.status_code == 200

    r = client.get(f"/documents/{w.doc_a}/terms", headers=headers_a)
    assert r.status_code == 404
    r = client.get(f"/documents/{w.doc_a}/terms", headers=headers_b)
    assert r.status_code == 200

    r = client.get(f"/documents/{w.doc_a}/timeline", headers=headers_a)
    assert r.status_code == 404
    r = client.get(f"/documents/{w.doc_a}/timeline", headers=headers_b)
    assert r.status_code == 200


def test_demo_mode_pdf_cache_header_immutable(client, db_session, tenant_id, monkeypatch):
    monkeypatch.setattr(config, "DEMO_MODE", True)
    w = make_leak_world(db_session, tenant_id)
    _give_world_versions(db_session, w)
    headers_a = _headers(db_session, w.advisor_a)

    r = client.get(f"/documents/{w.doc_a}/versions/1/file", headers=headers_a)
    assert r.status_code == 200
    # In demo mode: private, max-age=31536000, immutable
    assert r.headers["cache-control"] == "private, max-age=31536000, immutable"

def test_responses_report_the_current_household_after_a_reassignment(client, db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    _give_world_versions(db_session, w)  # doc_a's frozen column is hh_a
    documents_dao.place_document(db_session, w.doc_a, DocumentScope.client, w.hh_b, placed_by="test")
    db_session.commit()
    headers_b = _headers(db_session, w.advisor_b)

    listed = {d["id"]: d for d in client.get("/documents", headers=headers_b).json()}
    assert listed[str(w.doc_a)]["household_id"] == str(w.hh_b)
    assert client.get(f"/documents/{w.doc_a}", headers=headers_b).json()["household_id"] == str(w.hh_b)
