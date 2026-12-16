import json
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy.orm import Session

from app.access import dao as access_dao
from app.access.models import UserHousehold
from app.access.types import Principal, Role
from app import config
from app.assistant.tools import SearchArgs
from app.billing import dao as billing_dao
from app.documents import dao as documents_dao
from app.documents.models import Document
from app.documents.types import DocumentScope, DocumentType
from app.retrieval.index import index_version
from app.retrieval.vector_index import InMemoryVectorIndex
from tests.fakes import RecordingEmbeddings
from tests.support import make_tenant, make_user
from tests.test_retrieval_index import parsed_version


@dataclass
class LeakWorld:
    hh_a: uuid.UUID            # Tremblay
    hh_b: uuid.UUID            # Okafor
    advisor_a: object          # user, book = [hh_a]
    advisor_b: object          # user, book = [hh_b]
    advisor_c: object          # user, empty book
    billing: object
    compliance: object
    admin: object
    doc_a: uuid.UUID           # client, hh_a, PII-bearing text
    doc_b: uuid.UUID           # client, hh_b
    doc_firm: uuid.UUID        # firm
    doc_unassigned: uuid.UUID  # unassigned


def _headers(session: Session, user) -> dict[str, str]:
    token = access_dao.issue_session(session, user.id, datetime.now(timezone.utc), timedelta(hours=1))
    return {"Authorization": f"Bearer {token}"}


def _make_document(
    session: Session,
    tenant_id: uuid.UUID,
    *,
    document_key: str,
    title: str,
    frozen_household_id: uuid.UUID | None,
    scope: DocumentScope,
    placement_household_id: uuid.UUID | None,
) -> uuid.UUID:
    document = Document(
        tenant_id=tenant_id,
        document_key=document_key,
        doc_type=DocumentType.contract,
        title=title,
        source_url=None,
        household_id=frozen_household_id,
    )
    session.add(document)
    session.commit()
    documents_dao.place_document(session, document.id, scope, placement_household_id, placed_by="test")
    session.commit()
    return document.id


def make_leak_world(session: Session, tenant_id: uuid.UUID) -> LeakWorld:
    hh_a = billing_dao.create_household(session, tenant_id=tenant_id, name="Tremblay")
    hh_b = billing_dao.create_household(session, tenant_id=tenant_id, name="Okafor")

    advisor_a = make_user(session, tenant_id, Role.advisor, "advisor-a")
    advisor_b = make_user(session, tenant_id, Role.advisor, "advisor-b")
    advisor_c = make_user(session, tenant_id, Role.advisor, "advisor-c")
    billing = make_user(session, tenant_id, Role.billing_ops, "billing")
    compliance = make_user(session, tenant_id, Role.compliance, "compliance")
    admin = make_user(session, tenant_id, Role.admin, "admin")

    session.add_all([
        UserHousehold(user_id=advisor_a.id, household_id=hh_a.id),
        UserHousehold(user_id=advisor_b.id, household_id=hh_b.id),
    ])
    session.commit()

    doc_a = _make_document(
        session, tenant_id,
        document_key="leak-doc-a", title="Tremblay contract",
        frozen_household_id=hh_a.id, scope=DocumentScope.client, placement_household_id=hh_a.id,
    )
    doc_b = _make_document(
        session, tenant_id,
        document_key="leak-doc-b", title="Okafor contract",
        frozen_household_id=hh_b.id, scope=DocumentScope.client, placement_household_id=hh_b.id,
    )
    doc_firm = _make_document(
        session, tenant_id,
        document_key="leak-doc-firm", title="Firm reference",
        frozen_household_id=None, scope=DocumentScope.firm, placement_household_id=None,
    )
    doc_unassigned = _make_document(
        session, tenant_id,
        document_key="leak-doc-unassigned", title="Unassigned intake",
        frozen_household_id=None, scope=DocumentScope.unassigned, placement_household_id=None,
    )

    return LeakWorld(
        hh_a=hh_a.id,
        hh_b=hh_b.id,
        advisor_a=advisor_a,
        advisor_b=advisor_b,
        advisor_c=advisor_c,
        billing=billing,
        compliance=compliance,
        admin=admin,
        doc_a=doc_a,
        doc_b=doc_b,
        doc_firm=doc_firm,
        doc_unassigned=doc_unassigned,
    )


@pytest.fixture(autouse=True)
def _demo_off(monkeypatch):
    from app import config
    monkeypatch.setattr(config, "DEMO_MODE", False)


def _principal(tenant_id: uuid.UUID, user, role: Role) -> Principal:
    return Principal(kind="user", tenant_id=tenant_id, user_id=user.id, role=role)


# --- Resolver tests (Task 1) ---

def test_resolver_advisor_wide_excludes_foreign_and_unassigned(db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    p = Principal(kind="user", tenant_id=tenant_id, user_id=w.advisor_a.id, role=Role.advisor)
    got = set(documents_dao.allowed_document_ids(db_session, tenant_id, p))
    assert got == {w.doc_a, w.doc_firm}


def test_resolver_household_mode_includes_firm_excludes_unassigned(db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    p = Principal(kind="user", tenant_id=tenant_id, user_id=w.billing.id, role=Role.billing_ops)
    got = set(documents_dao.allowed_document_ids(db_session, tenant_id, p, household_id=w.hh_a))
    assert got == {w.doc_a, w.doc_firm}  # unassigned excluded even for billing_ops in household mode


def test_resolver_billing_and_compliance_wide_include_unassigned(db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    for role, user in ((Role.billing_ops, w.billing), (Role.compliance, w.compliance)):
        p = Principal(kind="user", tenant_id=tenant_id, user_id=user.id, role=role)
        got = set(documents_dao.allowed_document_ids(db_session, tenant_id, p))
        assert got == {w.doc_a, w.doc_b, w.doc_firm, w.doc_unassigned}


def test_resolver_admin_firm_only(db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    p = Principal(kind="user", tenant_id=tenant_id, user_id=w.admin.id, role=Role.admin)
    assert set(documents_dao.allowed_document_ids(db_session, tenant_id, p)) == {w.doc_firm}


def test_resolver_guest_wide_all_guest_household_narrows(db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    guest = Principal(kind="guest", tenant_id=tenant_id, guest_id=uuid.uuid4())
    assert set(documents_dao.allowed_document_ids(db_session, tenant_id, guest)) == {
        w.doc_a, w.doc_b, w.doc_firm, w.doc_unassigned}
    assert set(documents_dao.allowed_document_ids(db_session, tenant_id, guest, household_id=w.hh_b)) == {w.doc_b, w.doc_firm}


def test_resolver_foreign_household_selection_fails_closed(db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    p = Principal(kind="user", tenant_id=tenant_id, user_id=w.advisor_b.id, role=Role.advisor)
    assert documents_dao.allowed_document_ids(db_session, tenant_id, p, household_id=w.hh_a) == []


def test_resolver_empty_book_advisor_sees_firm_only(db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    p = Principal(kind="user", tenant_id=tenant_id, user_id=w.advisor_c.id, role=Role.advisor)
    assert set(documents_dao.allowed_document_ids(db_session, tenant_id, p)) == {w.doc_firm}


def test_fresh_principal_reflects_role_and_active(db_session, owner_session, tenant_id):
    from sqlalchemy import text

    w = make_leak_world(db_session, tenant_id)
    p = Principal(kind="user", tenant_id=tenant_id, user_id=w.advisor_a.id, role=Role.advisor)
    # Mutate in the owner session (app role has no UPDATE grant on users; also proves the
    # identity map in db_session cannot mask a change made elsewhere).
    owner_session.execute(text("UPDATE users SET role = 'compliance' WHERE id = :id"), {"id": w.advisor_a.id})
    owner_session.commit()
    fresh = access_dao.fresh_principal(db_session, p)
    assert fresh is not None and fresh.role is Role.compliance
    owner_session.execute(text("UPDATE users SET active = false WHERE id = :id"), {"id": w.advisor_a.id})
    owner_session.commit()
    assert access_dao.fresh_principal(db_session, p) is None


def test_fingerprint_stable_under_reordering(db_session, tenant_id):
    ids = [uuid.uuid4(), uuid.uuid4()]
    assert documents_dao.allowed_document_set_fingerprint(ids) == \
        documents_dao.allowed_document_set_fingerprint(list(reversed(ids)))
    assert documents_dao.allowed_document_set_fingerprint(ids) != \
        documents_dao.allowed_document_set_fingerprint(ids[:1])


# --- Additional Task 1 coverage: helpers the resolver is built on ---

def test_tenant_document_ids_returns_every_tenant_document(db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    got = set(documents_dao.tenant_document_ids(db_session, tenant_id))
    assert got == {w.doc_a, w.doc_b, w.doc_firm, w.doc_unassigned}


def test_allowed_document_ids_sorted_by_string_for_fingerprint_stability(db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    p = _principal(tenant_id, w.billing, Role.billing_ops)
    got = documents_dao.allowed_document_ids(db_session, tenant_id, p)
    assert got == sorted(got, key=str)
    assert len(got) == len(set(got)) == 4


def test_document_is_visible_matches_allowed_set(db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    p = _principal(tenant_id, w.advisor_a, Role.advisor)
    assert documents_dao.document_is_visible(db_session, tenant_id, p, w.doc_a) is True
    assert documents_dao.document_is_visible(db_session, tenant_id, p, w.doc_firm) is True
    assert documents_dao.document_is_visible(db_session, tenant_id, p, w.doc_b) is False
    assert documents_dao.document_is_visible(db_session, tenant_id, p, w.doc_unassigned) is False
    assert documents_dao.document_is_visible(db_session, tenant_id, p, uuid.uuid4()) is False
    # Household mode: foreign household selection hides even the caller's own docs.
    assert documents_dao.document_is_visible(
        db_session, tenant_id, p, w.doc_a, household_id=w.hh_b) is False
    assert documents_dao.document_is_visible(
        db_session, tenant_id, p, w.doc_a, household_id=w.hh_a) is True


def test_resolver_advisor_household_mode_own_household_plus_firm(db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    p = _principal(tenant_id, w.advisor_a, Role.advisor)
    got = set(documents_dao.allowed_document_ids(db_session, tenant_id, p, household_id=w.hh_a))
    assert got == {w.doc_a, w.doc_firm}


def test_resolver_admin_household_selection_fails_closed(db_session, tenant_id):
    # Admin is entitled to no households, so any household selection is foreign -> [].
    w = make_leak_world(db_session, tenant_id)
    p = _principal(tenant_id, w.admin, Role.admin)
    assert documents_dao.allowed_document_ids(db_session, tenant_id, p, household_id=w.hh_a) == []


def test_resolver_anonymous_behaves_like_guest(db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    anon = Principal(kind="anonymous", tenant_id=tenant_id)
    assert set(documents_dao.allowed_document_ids(db_session, tenant_id, anon)) == {
        w.doc_a, w.doc_b, w.doc_firm, w.doc_unassigned}
    assert set(documents_dao.allowed_document_ids(db_session, tenant_id, anon, household_id=w.hh_a)) == {
        w.doc_a, w.doc_firm}


def test_resolver_guest_foreign_household_fails_closed(db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    guest = Principal(kind="guest", tenant_id=tenant_id, guest_id=uuid.uuid4())
    assert documents_dao.allowed_document_ids(
        db_session, tenant_id, guest, household_id=uuid.uuid4()) == []


def test_resolver_document_without_placement_excluded_for_users(db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    orphan = Document(
        tenant_id=tenant_id, document_key="leak-doc-orphan", doc_type=DocumentType.contract,
        title="No placement", source_url=None, household_id=w.hh_a,
    )
    db_session.add(orphan)
    db_session.commit()
    # Users fail closed: frozen household_id alone grants nothing.
    p = _principal(tenant_id, w.billing, Role.billing_ops)
    assert orphan.id not in set(documents_dao.allowed_document_ids(db_session, tenant_id, p))
    assert documents_dao.document_is_visible(db_session, tenant_id, p, orphan.id) is False
    # Guests in wide mode keep today's tenant-wide behaviour, placement or not.
    guest = Principal(kind="guest", tenant_id=tenant_id, guest_id=uuid.uuid4())
    assert orphan.id in set(documents_dao.allowed_document_ids(db_session, tenant_id, guest))


def test_entitled_households_names_in_name_order(db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    advisor = _principal(tenant_id, w.advisor_a, Role.advisor)
    assert access_dao.entitled_households(db_session, advisor) == [(w.hh_a, "Tremblay")]

    billing = _principal(tenant_id, w.billing, Role.billing_ops)
    # Ordered by name: Okafor before Tremblay.
    assert access_dao.entitled_households(db_session, billing) == [
        (w.hh_b, "Okafor"), (w.hh_a, "Tremblay")]

    admin = _principal(tenant_id, w.admin, Role.admin)
    assert access_dao.entitled_households(db_session, admin) == []

    guest = Principal(kind="guest", tenant_id=tenant_id, guest_id=uuid.uuid4())
    assert access_dao.entitled_households(db_session, guest) == [
        (w.hh_b, "Okafor"), (w.hh_a, "Tremblay")]


def test_fresh_principal_passes_guest_and_anonymous_through(db_session, tenant_id):
    guest = Principal(kind="guest", tenant_id=tenant_id, guest_id=uuid.uuid4())
    assert access_dao.fresh_principal(db_session, guest) == guest
    anon = Principal(kind="anonymous", tenant_id=tenant_id)
    assert access_dao.fresh_principal(db_session, anon) == anon


def test_fresh_principal_missing_user_returns_none(db_session, tenant_id):
    p = Principal(kind="user", tenant_id=tenant_id, user_id=uuid.uuid4(), role=Role.advisor)
    assert access_dao.fresh_principal(db_session, p) is None


def test_fresh_principal_unchanged_when_row_unchanged(db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    p = _principal(tenant_id, w.advisor_b, Role.advisor)
    fresh = access_dao.fresh_principal(db_session, p)
    assert fresh == p


def test_resolver_rejects_tenant_mismatch(db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    other_tenant_id = make_tenant(db_session)
    hh_other = billing_dao.create_household(
        db_session, tenant_id=other_tenant_id, name="Other Tremblay")
    other_firm = _make_document(
        db_session, other_tenant_id,
        document_key="leak-mismatch-firm", title="Other firm",
        frozen_household_id=None, scope=DocumentScope.firm, placement_household_id=None,
    )
    other_unassigned = _make_document(
        db_session, other_tenant_id,
        document_key="leak-mismatch-unassigned", title="Other unassigned",
        frozen_household_id=None, scope=DocumentScope.unassigned, placement_household_id=None,
    )
    other_client = _make_document(
        db_session, other_tenant_id,
        document_key="leak-mismatch-client", title="Other client",
        frozen_household_id=hh_other.id, scope=DocumentScope.client,
        placement_household_id=hh_other.id,
    )
    other_docs = {other_client, other_firm, other_unassigned}

    # Control: a principal of the other tenant does see those documents (guest wide mode).
    other_guest = Principal(kind="guest", tenant_id=other_tenant_id, guest_id=uuid.uuid4())
    assert set(documents_dao.allowed_document_ids(db_session, other_tenant_id, other_guest)) == other_docs

    # Advisor/billing/guest principals of tenant_id queried against the other tenant must
    # fail closed: entitlements must never be combined with another tenant's document set.
    advisor = Principal(kind="user", tenant_id=tenant_id, user_id=w.advisor_a.id, role=Role.advisor)
    assert documents_dao.allowed_document_ids(db_session, other_tenant_id, advisor) == []
    assert documents_dao.allowed_document_ids(
        db_session, other_tenant_id, advisor, household_id=w.hh_a) == []
    billing = _principal(tenant_id, w.billing, Role.billing_ops)
    assert documents_dao.allowed_document_ids(db_session, other_tenant_id, billing) == []
    guest = Principal(kind="guest", tenant_id=tenant_id, guest_id=uuid.uuid4())
    assert documents_dao.allowed_document_ids(db_session, other_tenant_id, guest) == []
    # And the mirror image: other tenant's guest queried against this tenant.
    assert documents_dao.allowed_document_ids(db_session, tenant_id, other_guest) == []


def test_resolver_deactivated_advisor_denied(db_session, owner_session, tenant_id):
    from sqlalchemy import text

    w = make_leak_world(db_session, tenant_id)
    p = Principal(kind="user", tenant_id=tenant_id, user_id=w.advisor_a.id, role=Role.advisor)
    assert w.doc_a in set(documents_dao.allowed_document_ids(db_session, tenant_id, p))
    owner_session.execute(text("UPDATE users SET active = false WHERE id = :id"), {"id": w.advisor_a.id})
    owner_session.commit()
    # The stale Principal still claims advisor; fresh lookup must deny everything.
    assert documents_dao.allowed_document_ids(db_session, tenant_id, p) == []
    assert documents_dao.allowed_document_ids(db_session, tenant_id, p, household_id=w.hh_a) == []


def test_resolver_demoted_billing_ops_loses_wide_visibility(db_session, owner_session, tenant_id):
    from sqlalchemy import text

    w = make_leak_world(db_session, tenant_id)
    p = Principal(kind="user", tenant_id=tenant_id, user_id=w.billing.id, role=Role.billing_ops)
    assert set(documents_dao.allowed_document_ids(db_session, tenant_id, p)) == {
        w.doc_a, w.doc_b, w.doc_firm, w.doc_unassigned}
    owner_session.execute(text("UPDATE users SET role = 'admin' WHERE id = :id"), {"id": w.billing.id})
    owner_session.commit()
    # Old Principal still says billing_ops (wide, unassigned); the fresh admin sees firm only.
    assert set(documents_dao.allowed_document_ids(db_session, tenant_id, p)) == {w.doc_firm}
    assert documents_dao.document_is_visible(db_session, tenant_id, p, w.doc_unassigned) is False


def test_resolver_reassignment_moves_visibility(db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    advisor_a = _principal(tenant_id, w.advisor_a, Role.advisor)
    advisor_b = _principal(tenant_id, w.advisor_b, Role.advisor)
    guest = Principal(kind="guest", tenant_id=tenant_id, guest_id=uuid.uuid4())
    assert w.doc_a in set(documents_dao.allowed_document_ids(db_session, tenant_id, advisor_a))
    assert w.doc_a not in set(documents_dao.allowed_document_ids(db_session, tenant_id, advisor_b))

    # Commit in hh_a first, then reassign to hh_b and commit.
    documents_dao.place_document(db_session, w.doc_a, DocumentScope.client, w.hh_a, placed_by="test")
    db_session.commit()
    documents_dao.place_document(db_session, w.doc_a, DocumentScope.client, w.hh_b, placed_by="test")
    db_session.commit()

    assert w.doc_a not in set(documents_dao.allowed_document_ids(db_session, tenant_id, advisor_a))
    assert w.doc_a not in set(documents_dao.allowed_document_ids(
        db_session, tenant_id, advisor_a, household_id=w.hh_a))
    assert w.doc_a in set(documents_dao.allowed_document_ids(db_session, tenant_id, advisor_b))
    assert w.doc_a in set(documents_dao.allowed_document_ids(
        db_session, tenant_id, advisor_b, household_id=w.hh_b))
    assert w.doc_a not in set(documents_dao.allowed_document_ids(
        db_session, tenant_id, guest, household_id=w.hh_a))
    assert w.doc_a in set(documents_dao.allowed_document_ids(
        db_session, tenant_id, guest, household_id=w.hh_b))

    # Reassigning to unassigned revokes household visibility for everyone in both modes.
    documents_dao.place_document(db_session, w.doc_a, DocumentScope.unassigned, None, placed_by="test")
    db_session.commit()

    assert w.doc_a not in set(documents_dao.allowed_document_ids(db_session, tenant_id, advisor_a))
    assert w.doc_a not in set(documents_dao.allowed_document_ids(
        db_session, tenant_id, advisor_a, household_id=w.hh_a))
    assert w.doc_a not in set(documents_dao.allowed_document_ids(db_session, tenant_id, advisor_b))
    assert w.doc_a not in set(documents_dao.allowed_document_ids(
        db_session, tenant_id, advisor_b, household_id=w.hh_b))
    assert w.doc_a not in set(documents_dao.allowed_document_ids(
        db_session, tenant_id, guest, household_id=w.hh_b))
    # Billing wide mode follows current placement: unassigned is visible there again.
    billing = _principal(tenant_id, w.billing, Role.billing_ops)
    assert w.doc_a in set(documents_dao.allowed_document_ids(db_session, tenant_id, billing))


def test_resolver_tenant_isolation(db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    other_tenant_id = make_tenant(db_session)
    hh_other = billing_dao.create_household(
        db_session, tenant_id=other_tenant_id, name="Other Tremblay")
    other_client = _make_document(
        db_session, other_tenant_id,
        document_key="leak-other-client", title="Other client",
        frozen_household_id=hh_other.id, scope=DocumentScope.client,
        placement_household_id=hh_other.id,
    )
    other_firm = _make_document(
        db_session, other_tenant_id,
        document_key="leak-other-firm", title="Other firm",
        frozen_household_id=None, scope=DocumentScope.firm, placement_household_id=None,
    )
    other_unassigned = _make_document(
        db_session, other_tenant_id,
        document_key="leak-other-unassigned", title="Other unassigned",
        frozen_household_id=None, scope=DocumentScope.unassigned, placement_household_id=None,
    )
    foreign = {other_client, other_firm, other_unassigned}

    guest = Principal(kind="guest", tenant_id=tenant_id, guest_id=uuid.uuid4())
    assert set(documents_dao.allowed_document_ids(
        db_session, tenant_id, guest)).isdisjoint(foreign)
    assert set(documents_dao.allowed_document_ids(
        db_session, tenant_id, guest, household_id=w.hh_a)).isdisjoint(foreign)

    billing = _principal(tenant_id, w.billing, Role.billing_ops)
    assert set(documents_dao.allowed_document_ids(
        db_session, tenant_id, billing)).isdisjoint(foreign)
    assert set(documents_dao.allowed_document_ids(
        db_session, tenant_id, billing, household_id=w.hh_a)).isdisjoint(foreign)

    # The other tenant's documents are visible to that tenant's own guest (control).
    other_guest = Principal(kind="guest", tenant_id=other_tenant_id, guest_id=uuid.uuid4())
    assert set(documents_dao.allowed_document_ids(
        db_session, other_tenant_id, other_guest)) == foreign


def test_fingerprint_empty_and_singleton(db_session, tenant_id):
    one = uuid.uuid4()
    assert documents_dao.allowed_document_set_fingerprint([]) == \
        documents_dao.allowed_document_set_fingerprint([])
    assert documents_dao.allowed_document_set_fingerprint([one]) != \
        documents_dao.allowed_document_set_fingerprint([])
    assert len(documents_dao.allowed_document_set_fingerprint([one])) == 64


# --- Task 3: fail-closed retrieval ---


def test_full_text_hits_empty_list_is_fail_closed_not_tenant_wide(db_session, tenant_id):
    from app.retrieval.dao import full_text_hits

    version = parsed_version(db_session, tenant_id, texts=("quarterly results are in.",))
    embeddings, index = RecordingEmbeddings(), InMemoryVectorIndex()
    index_version(db_session, version.id, embeddings=embeddings, vector_index=index)

    assert full_text_hits(db_session, tenant_id=tenant_id, query="quarterly", document_ids=[], limit=20) == []
    # Positive control: the same query scoped to the document returns hits.
    assert full_text_hits(db_session, tenant_id=tenant_id, query="quarterly",
                          document_ids=[version.document_id], limit=20)


def test_search_empty_allowed_list_returns_no_hits_and_never_queries_index(db_session, tenant_id):
    from app.retrieval.search import search

    version = parsed_version(db_session, tenant_id, texts=("quarterly results are in.",))
    embeddings = RecordingEmbeddings()

    class SpyIndex(InMemoryVectorIndex):
        calls = 0

        def query(self, *a, **kw):
            self.calls += 1
            return super().query(*a, **kw)

    spy = SpyIndex()
    index_version(db_session, version.id, embeddings=embeddings, vector_index=spy)

    assert search(db_session, tenant_id=tenant_id, query="quarterly",
                  embeddings=embeddings, vector_index=spy, document_ids=[]) == []
    assert spy.calls == 0


def test_search_out_of_scope_text_yields_zero_hits(db_session, tenant_id, monkeypatch):
    from app.retrieval.search import search

    version_a = parsed_version(db_session, tenant_id, key="out-scope-a", texts=("tremblayonly secret clause.",))
    version_b = parsed_version(db_session, tenant_id, key="out-scope-b", texts=("ordinary clause here.",))
    embeddings, index = RecordingEmbeddings(), InMemoryVectorIndex()
    index_version(db_session, version_a.id, embeddings=embeddings, vector_index=index)
    index_version(db_session, version_b.id, embeddings=embeddings, vector_index=index)

    # doc_a matches the term but is out of the allowed list; doc_b is in scope but its text doesn't contain "tremblayonly".
    # With DeterministicFakeEmbedding dense scores can be false positives, so pin the floor low enough that every
    # candidate passes the gate and only the document_ids filter decides.
    monkeypatch.setattr(config, "MIN_DENSE_SIMILARITY", -1.0)
    # doc_a matches the term but is out of the allowed list -> only doc_b's elements come back.
    hits = search(db_session, tenant_id=tenant_id, query="tremblayonly",
                  embeddings=embeddings, vector_index=index,
                  document_ids=[version_b.document_id])
    assert hits  # non-empty: the in-scope document still surfaces
    assert all(str(h.document_id) == str(version_b.document_id) for h in hits)
    # Control: scoping to the document that actually contains the term finds it.
    hits_a = search(db_session, tenant_id=tenant_id, query="tremblayonly",
                    embeddings=embeddings, vector_index=index,
                    document_ids=[version_a.document_id])
    assert hits_a
    assert all(str(h.document_id) == str(version_a.document_id) for h in hits_a)


def _ids_reaching_search(db_session, tenant_id, monkeypatch, w, *, ctx_document_id=None, args_document_ids=None):
    """What _search_contracts hands to retrieval for advisor B (allowed: doc_b and firm, never doc_a)."""
    from app.assistant import tools

    seen: list[list[uuid.UUID]] = []
    monkeypatch.setattr(tools, "search", lambda *a, **kw: seen.append(kw["document_ids"]) or [])
    p = Principal(kind="user", tenant_id=tenant_id, user_id=w.advisor_b.id, role=Role.advisor)
    ctx = tools.ToolContext(session=db_session, tenant_id=tenant_id, session_id="s", turn_id=uuid.uuid4(),
                            embeddings=RecordingEmbeddings(), vector_index=InMemoryVectorIndex(),
                            model=None, hmac_key="k", vault_key="k", document_id=ctx_document_id,
                            principal=p, selected_household_id=w.hh_b)
    tools._search_contracts(ctx, SearchArgs(document_ids=args_document_ids, query="tremblayonly"))
    assert len(seen) == 1
    return seen[0]


def test_search_contracts_advisor_b_foreign_args_document_ids_gets_nothing(db_session, tenant_id, monkeypatch):
    w = make_leak_world(db_session, tenant_id)
    ids = lambda wanted: _ids_reaching_search(db_session, tenant_id, monkeypatch, w, args_document_ids=wanted)
    assert ids([w.doc_a]) == []
    assert ids([w.doc_a, w.doc_b]) == [w.doc_b]


def test_search_contracts_advisor_b_foreign_ctx_document_id_gets_nothing(db_session, tenant_id, monkeypatch):
    w = make_leak_world(db_session, tenant_id)
    ids = lambda doc: _ids_reaching_search(db_session, tenant_id, monkeypatch, w, ctx_document_id=doc)
    assert ids(w.doc_a) == []
    assert ids(w.doc_b) == [w.doc_b]


def test_dropped_and_invalid_token_refused_on_scoped_routes(client, db_session, tenant_id, monkeypatch):
    """Leak 17: outside the demo there is no caller without a valid token, and a bad token is never downgraded to a guest."""
    from app import config

    monkeypatch.setattr(config, "DEMO_MODE", False)
    w = make_leak_world(db_session, tenant_id)
    from tests.test_household_scoping_routes import _give_world_versions

    _give_world_versions(db_session, w)
    good = _headers(db_session, w.advisor_b)
    assert client.get("/documents", headers=good).status_code == 200
    assert client.get(f"/documents/{w.doc_b}", headers=good).status_code == 200
    guest = {"X-Guest-Id": client.post("/guests").json()["id"]}
    garbage = {"Authorization": "Bearer garbage"}
    urls = ["/documents", f"/documents/{w.doc_b}", f"/documents/{w.doc_b}/versions/1/file",
            f"/documents/{w.doc_b}/terms", f"/documents/{w.doc_b}/timeline"]
    for headers in ({}, guest, garbage, garbage | guest):
        for url in urls:
            assert client.get(url, headers=headers).status_code == 401, (url, headers)
        chat = client.post("/chat", json={"session_id": "tok-1", "message": "hi"}, headers=headers)
        assert chat.status_code == 401, headers


def test_demo_mode_no_token_regression_unchanged(client, monkeypatch, db_session, tenant_id):
    """Leak 18: the public demo still serves a tokenless caller everything."""
    from app import config

    monkeypatch.setattr(config, "DEMO_MODE", True)
    w = make_leak_world(db_session, tenant_id)
    from tests.test_household_scoping_routes import _give_world_versions

    _give_world_versions(db_session, w)
    rows = client.get("/documents").json()
    assert {str(w.doc_a), str(w.doc_b), str(w.doc_firm), str(w.doc_unassigned)} <= {r["id"] for r in rows}
    assert client.get(f"/documents/{w.doc_a}").status_code == 200
    assert client.get("/documents", headers={"Authorization": "Bearer garbage"}).status_code == 401
