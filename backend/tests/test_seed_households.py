"""Task G / N28: demo household backfill."""
import uuid
from collections import Counter

from sqlalchemy import select

from app.billing.models import Household
from app.documents import dao as documents_dao
from app.documents.models import Document
from app.documents.types import DocumentScope, DocumentType
from scripts.seed_households import BOOKS, backfill
from tests.support import make_tenant


def _documents(session, tenant_id: uuid.UUID, count: int) -> list[uuid.UUID]:
    docs = [Document(tenant_id=tenant_id, document_key=f"doc-{i:03}", doc_type=DocumentType.contract, title=f"Doc {i}")
            for i in range(count)]
    session.add_all(docs)
    session.flush()
    for doc in docs:
        documents_dao.place_document(session, doc.id, DocumentScope.unassigned, None, "migration")
    session.commit()
    return [doc.id for doc in docs]


def _placements(session, ids):
    return [documents_dao.current_placement(session, i) for i in ids]


def test_books_are_three_advisors_with_three_disjoint_households_each():
    assert set(BOOKS) == {"advisor_a", "advisor_b", "advisor_c"}
    names = [n for book in BOOKS.values() for n in book]
    assert all(len(book) == 3 for book in BOOKS.values())
    assert len(set(names)) == 9
    assert "Tremblay" in BOOKS["advisor_a"] and "Okafor" in BOOKS["advisor_b"]


def test_backfill_places_clients_evenly_keeps_six_unassigned_and_three_firm(db_session, tenant_id):
    ids = _documents(db_session, tenant_id, 102)
    result = backfill(db_session, tenant_id)
    db_session.commit()
    placements = _placements(db_session, ids)
    scopes = Counter(p.scope for p in placements)
    assert scopes == {DocumentScope.client: 93, DocumentScope.firm: 3, DocumentScope.unassigned: 6}
    per_household = Counter(p.household_id for p in placements if p.scope is DocumentScope.client)
    assert len(per_household) == 9 and max(per_household.values()) - min(per_household.values()) <= 1
    assert [p.scope for p in placements[-6:]] == [DocumentScope.unassigned] * 6  # last by document_key
    assert [p.scope for p in placements[-9:-6]] == [DocumentScope.firm] * 3
    assert result.placed == 96
    owned = [h for book in result.books.values() for h in book]
    assert set(owned) == set(per_household) and len(owned) == 9


def test_existing_household_is_reused_by_name(db_session, tenant_id):
    existing = Household(tenant_id=tenant_id, name="Tremblay")
    db_session.add(existing)
    db_session.commit()
    result = backfill(db_session, tenant_id)
    assert existing.id in result.books["advisor_a"]
    names = list(db_session.scalars(select(Household.name).where(Household.tenant_id == tenant_id)))
    assert len(names) == 9 and len(set(names)) == 9


def test_second_run_writes_nothing(db_session, tenant_id):
    ids = _documents(db_session, tenant_id, 30)
    first = backfill(db_session, tenant_id)
    db_session.commit()
    before = _placements(db_session, ids)
    second = backfill(db_session, tenant_id)
    db_session.commit()
    assert second.placed == 0 and second.books == first.books
    assert _placements(db_session, ids) == before


def test_a_document_someone_already_placed_is_not_touched(db_session, tenant_id):
    ids = _documents(db_session, tenant_id, 30)
    household = Household(tenant_id=tenant_id, name="Hand Placed")
    db_session.add(household)
    db_session.flush()
    documents_dao.place_document(db_session, ids[0], DocumentScope.client, household.id, "admin")
    db_session.commit()
    backfill(db_session, tenant_id)
    db_session.commit()
    assert documents_dao.current_placement(db_session, ids[0]).household_id == household.id


def test_other_tenants_are_not_touched(db_session, tenant_id):
    other = _documents(db_session, make_tenant(db_session), 12)
    backfill(db_session, tenant_id)
    db_session.commit()
    assert {p.scope for p in _placements(db_session, other)} == {DocumentScope.unassigned}
