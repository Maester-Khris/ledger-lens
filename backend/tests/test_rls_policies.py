"""Spec section 8, tests 1, 2, 5, 6, 8: what each context can read and write once migration 0023 is applied.
No query here filters by household on behalf of the caller; the id lists only limit the query to this test's rows."""
import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app import config
from app.billing import dao as billing_dao
from app.documents import dao as documents_dao
from app.documents.types import DocumentScope
from app.ledger.db import make_session_factory
from tests.rls_support import as_context, firm_session, ids, make_turn, make_world, raw_factory
from tests.support import make_tenant


@pytest.fixture()
def world(migrated_test_database):
    with firm_session() as session:
        return make_world(session, make_tenant(session))


def _context(world, persona: str):
    w = world.k.w
    if persona == "firm":
        return as_context("firm", (), w.billing.id)
    if persona == "admin":
        return as_context("none", (), w.admin.id)
    if persona == "advisor_c":
        return as_context("advisor", (), w.advisor_c.id)
    letter = persona[-1]
    return as_context("advisor", (getattr(w, f"hh_{letter}"),), getattr(w, persona).id)


def _visible(world, session) -> dict[str, set[uuid.UUID]]:
    w = world.k.w
    hh = [w.hh_a, w.hh_b]
    docs = [w.doc_a, w.doc_b, w.doc_firm, w.doc_unassigned]
    turns = [world.turn_a, world.turn_b, world.turn_wide_a, world.turn_wide_b]
    return {
        "households": ids(session, "SELECT id FROM households WHERE id = ANY(:i)", i=hh),
        "clients": ids(session, "SELECT household_id FROM clients WHERE tenant_id = :t", t=world.tenant_id),
        "household_fee_assignments": ids(session, "SELECT household_id FROM household_fee_assignments WHERE schedule_id IN"
                                                  " (SELECT id FROM fee_schedules WHERE tenant_id = :t)", t=world.tenant_id),
        "fee_calculations": ids(session, "SELECT id FROM fee_calculations WHERE tenant_id = :t", t=world.tenant_id),
        "documents": ids(session, "SELECT id FROM documents WHERE id = ANY(:i)", i=docs),
        "document_placements": ids(session, "SELECT document_id FROM document_placements WHERE document_id = ANY(:i)", i=docs),
        "chat_turns": ids(session, "SELECT id FROM chat_turns WHERE id = ANY(:i)", i=turns),
    }


def _expected(world, persona: str) -> dict[str, set[uuid.UUID]]:
    k, w = world.k, world.k.w
    if persona == "firm":
        docs = {w.doc_a, w.doc_b, w.doc_firm, w.doc_unassigned}
        both = {w.hh_a, w.hh_b}
        return {"households": both, "clients": both, "household_fee_assignments": both, "fee_calculations": {k.calc_a, k.calc_b},
                "documents": docs, "document_placements": docs,
                "chat_turns": {world.turn_a, world.turn_b, world.turn_wide_a, world.turn_wide_b}}
    empty = {"households": set(), "clients": set(), "household_fee_assignments": set(), "fee_calculations": set(),
             "documents": {w.doc_firm}, "document_placements": {w.doc_firm}, "chat_turns": set()}
    if persona in ("admin", "advisor_c"):
        return empty
    letter = persona[-1]
    hh = {getattr(w, f"hh_{letter}")}
    docs = {getattr(w, f"doc_{letter}"), w.doc_firm}
    return {"households": hh, "clients": hh, "household_fee_assignments": hh, "fee_calculations": {getattr(k, f"calc_{letter}")},
            "documents": docs, "document_placements": docs,
            "chat_turns": {getattr(world, f"turn_{letter}"), getattr(world, f"turn_wide_{letter}")}}


# --- 1. reads ---

@pytest.mark.parametrize("persona", ["firm", "advisor_a", "advisor_b", "advisor_c", "admin"])
def test_reads_per_caller(world, persona):
    with _context(world, persona) as session:
        assert _visible(world, session) == _expected(world, persona)


def test_no_context_reads_nothing(world):
    with raw_factory() as session:
        assert all(rows == set() for rows in _visible(world, session).values())


def test_admin_does_not_read_a_turn_carrying_its_own_user_id(world):
    w = world.k.w
    with firm_session() as session:
        turn = make_turn(world.tenant_id, w.admin.id, None)
        session.add(turn)
        session.commit()
    with _context(world, "admin") as session:
        assert ids(session, "SELECT id FROM chat_turns WHERE id = :i", i=turn.id) == set()


# --- 2. writes the database must refuse ---

COPY_FEE_CALCULATION = (
    "INSERT INTO fee_calculations (tenant_id, household_id, period, schedule_id, schedule_version, method, inputs,"
    " household_value_minor, period_fee_minor, allocations, rounding_remainder_minor, posting_id)"
    " SELECT tenant_id, household_id, period, schedule_id, schedule_version, method, inputs,"
    " household_value_minor, period_fee_minor, allocations, rounding_remainder_minor, posting_id"
    " FROM fee_calculations WHERE id = :id"
)


def _refused(session, sql: str, **params: object) -> None:
    with pytest.raises(DBAPIError) as caught:
        session.execute(text(sql), params)
    assert caught.value.orig.sqlstate == "42501", caught.value
    session.rollback()


@pytest.mark.parametrize("persona", ["advisor_a", "admin"])
def test_non_firm_callers_cannot_insert_into_firm_tables(world, persona):
    w = world.k.w
    with _context(world, persona) as session:
        _refused(session, "INSERT INTO households (tenant_id, name) VALUES (:t, 'x')", t=world.tenant_id)
        _refused(session, "INSERT INTO clients (tenant_id, household_id, name) VALUES (:t, :h, 'x')", t=world.tenant_id, h=w.hh_a)
        _refused(session, "INSERT INTO household_fee_assignments (household_id, schedule_id, valid_during)"
                          " VALUES (:h, gen_random_uuid(), daterange('2030-01-01', NULL))", h=w.hh_a)
        _refused(session, "INSERT INTO documents (tenant_id, document_key, doc_type, title) VALUES (:t, 'x', 'contract', 'x')", t=world.tenant_id)
        _refused(session, "INSERT INTO document_placements (document_id, scope, household_id, placed_by) VALUES (:d, 'client', :h, 'x')", d=w.doc_firm, h=w.hh_a)


def test_an_advisor_cannot_insert_a_fee_calculation_even_in_their_book(world):
    with _context(world, "advisor_a") as session:
        _refused(session, COPY_FEE_CALCULATION, id=world.k.calc_a)


@pytest.mark.parametrize("author, household", [("advisor_b", "hh_a"), ("advisor_a", "hh_b"), (None, None)],
                         ids=["someone-else", "foreign-household", "no-author"])
def test_an_advisor_cannot_insert_these_chat_turns(world, author, household):
    w = world.k.w
    turn = make_turn(world.tenant_id, None if author is None else getattr(w, author).id, None if household is None else getattr(w, household))
    with _context(world, "advisor_a") as session:
        session.add(turn)
        with pytest.raises(DBAPIError) as caught:
            session.flush()
        assert caught.value.orig.sqlstate == "42501"


@pytest.mark.parametrize("household", ["hh_a", None], ids=["own-household", "wide"])
def test_an_advisor_can_insert_their_own_chat_turn(world, household):
    w = world.k.w
    with _context(world, "advisor_a") as session:
        session.add(make_turn(world.tenant_id, w.advisor_a.id, None if household is None else w.hh_a))
        session.commit()


def test_admin_cannot_insert_a_chat_turn(world):
    with _context(world, "admin") as session:
        session.add(make_turn(world.tenant_id, world.k.w.admin.id, None))
        with pytest.raises(DBAPIError) as caught:
            session.flush()
        assert caught.value.orig.sqlstate == "42501"


def test_no_context_cannot_insert(world):
    with raw_factory() as session:
        _refused(session, "INSERT INTO households (tenant_id, name) VALUES (:t, 'x')", t=world.tenant_id)


def test_firm_can_insert(world):
    with firm_session() as session:
        household = billing_dao.create_household(session, tenant_id=world.tenant_id, name="new")
        billing_dao.create_client(session, tenant_id=world.tenant_id, household_id=household.id, name="new")
        session.commit()


# --- 5. reassignment ---

def test_a_reassigned_document_moves_with_its_placement(world):
    w = world.k.w
    with firm_session() as session:
        documents_dao.place_document(session, w.doc_a, DocumentScope.client, w.hh_b, placed_by="test")
        session.commit()
    with _context(world, "advisor_a") as session:
        assert _visible(world, session)["documents"] == {w.doc_firm}
        assert _visible(world, session)["document_placements"] == {w.doc_firm}
    with _context(world, "advisor_b") as session:
        assert _visible(world, session)["documents"] == {w.doc_a, w.doc_b, w.doc_firm}
        assert _visible(world, session)["document_placements"] == {w.doc_a, w.doc_b, w.doc_firm}


# --- 6. the two views ---

def test_the_placement_view_is_scoped(world):
    w = world.k.w
    every = [w.doc_a, w.doc_b, w.doc_firm, w.doc_unassigned]
    with _context(world, "advisor_a") as session:
        assert ids(session, "SELECT document_id FROM document_current_placement WHERE document_id = ANY(:i)", i=every) == {w.doc_a, w.doc_firm}
    with raw_factory() as session:
        assert ids(session, "SELECT document_id FROM document_current_placement WHERE document_id = ANY(:i)", i=every) == set()


def test_an_advisor_cannot_insert_a_placement_through_the_view(world):
    """ledger_app holds INSERT on the view by default grant; the view is not updatable, and this keeps it that way."""
    w = world.k.w
    with _context(world, "advisor_a") as session, pytest.raises(DBAPIError):
        session.execute(text( "INSERT INTO document_current_placement (document_id, scope, household_id) VALUES (:d, 'client', :h)"), {"d": w.doc_firm, "h": w.hh_a})


@pytest.mark.parametrize("view", ["document_current_placement", "chat_usage_daily"])
def test_views_run_with_the_callers_rights(owner_session, view):
    options = owner_session.scalar(text("SELECT reloptions FROM pg_class WHERE relname = :v AND relnamespace = 'public'::regnamespace"), {"v": view})
    assert options is not None and "security_invoker=true" in options


def test_the_usage_view_shows_nothing_without_a_context(world):
    with raw_factory() as session:
        assert session.execute(text("SELECT * FROM chat_usage_daily")).all() == []


# --- shape ---

@pytest.mark.parametrize("table", ["households", "clients", "household_fee_assignments", "fee_calculations", "documents", "document_placements", "chat_turns"])
def test_rls_is_enabled_and_not_forced(owner_session, table):
    assert owner_session.execute(text("SELECT relrowsecurity, relforcerowsecurity FROM pg_class WHERE relname = :t AND relnamespace = 'public'::regnamespace"), {"t": table}).one() == (True, False)


@pytest.mark.parametrize("table", ["accounts", "postings", "entries", "account_valuations", "users", "user_households", "user_sessions"])
def test_tables_outside_ia_are_untouched(owner_session, table):
    assert owner_session.scalar(text("SELECT relrowsecurity FROM pg_class WHERE relname = :t AND relnamespace = 'public'::regnamespace"), {"t": table}) is False


# --- 8. the public demo's role ---

@pytest.fixture()
def demo_session():
    factory = make_session_factory(config.TEST_DEMO_DATABASE_URL)
    with factory() as session:
        yield session
    factory.kw["bind"].dispose()


def test_the_demo_role_reads_everything_without_settings(world, demo_session):
    assert _visible(world, demo_session) == _expected(world, "firm")


def test_the_demo_role_records_a_chat_turn(world, demo_session):
    demo_session.add(make_turn(world.tenant_id, None, None))
    demo_session.commit()


def test_the_demo_role_is_refused_every_other_write(world, demo_session):
    w = world.k.w
    _refused(demo_session, "INSERT INTO households (tenant_id, name) VALUES (:t, 'x')", t=world.tenant_id)
    _refused(demo_session, "INSERT INTO clients (tenant_id, household_id, name) VALUES (:t, :h, 'x')", t=world.tenant_id, h=w.hh_a)
    _refused(demo_session, "INSERT INTO documents (tenant_id, document_key, doc_type, title) VALUES (:t, 'x', 'contract', 'x')", t=world.tenant_id)
    _refused(demo_session, "INSERT INTO document_placements (document_id, scope, placed_by) VALUES (:d, 'firm', 'x')", d=w.doc_a)
    _refused(demo_session, COPY_FEE_CALCULATION, id=world.k.calc_a)
