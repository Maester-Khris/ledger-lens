"""Migration 0022: the RLS helper functions, including that ledger_app cannot redirect the SECURITY DEFINER ones.
These need no policies and no app code, so they are green from wave 0 on."""
import uuid

import pytest
from sqlalchemy import text

from app.access.models import UserHousehold
from app.access.types import Role
from app.billing import dao as billing_dao
from app.documents import dao as documents_dao
from app.documents.types import DocumentScope
from tests.rls_support import make_turn, raw_factory
from tests.support import make_tenant, make_user
from tests.test_household_scoping_leaks import make_leak_world

FUNCTIONS = ["app_role", "app_household_ids", "app_user_id", "app_document_visible", "app_user_household_ids", "app_session_binding"]
DEFINER = {"app_document_visible", "app_user_household_ids", "app_session_binding"}


@pytest.fixture()
def world(db_session, tenant_id):
    return make_leak_world(db_session, tenant_id)


def _set(session, role="", households=(), user=""):
    session.execute(
        text("SELECT set_config('app.role', :r, true), set_config('app.household_ids', :h, true), set_config('app.user_id', :u, true)"),
        {"r": role, "h": ",".join(str(h) for h in households), "u": str(user)},
    )


def _visible(session, document_id) -> bool:
    return session.scalar(text("SELECT app_document_visible(:d)"), {"d": document_id})


def test_unset_and_empty_settings_read_as_nothing(migrated_test_database):
    with raw_factory() as session:
        assert session.execute(text("SELECT app_role(), app_household_ids(), app_user_id()")).one() == (None, [], None)
        _set(session)
        assert session.execute(text("SELECT app_role(), app_household_ids(), app_user_id()")).one() == (None, [], None)


def test_settings_are_parsed(migrated_test_database):
    a, b, u = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    with raw_factory() as session:
        _set(session, "advisor", (a, b), u)
        assert session.execute(text("SELECT app_role(), app_household_ids(), app_user_id()")).one() == ("advisor", [a, b], u)


@pytest.mark.parametrize("role", ["firm", "advisor", "none"])
def test_a_firm_document_is_visible_to_any_role_that_is_set(world, role):
    with raw_factory() as session:
        _set(session, role)
        assert _visible(session, world.doc_firm)


def test_nothing_is_visible_without_a_role(world):
    with raw_factory() as session:
        _set(session, "", (world.hh_a,))
        assert not any(_visible(session, d) for d in (world.doc_a, world.doc_b, world.doc_firm, world.doc_unassigned))


def test_a_client_document_is_visible_only_inside_the_book(world):
    with raw_factory() as session:
        _set(session, "advisor", (world.hh_a,))
        assert _visible(session, world.doc_a)
        assert not _visible(session, world.doc_b)
        assert not _visible(session, world.doc_unassigned)
        _set(session, "none", (world.hh_a,))
        assert not _visible(session, world.doc_a)


def test_the_current_placement_decides_not_the_frozen_household(world, db_session):
    documents_dao.place_document(db_session, world.doc_a, DocumentScope.client, world.hh_b, placed_by="test")
    db_session.commit()
    with raw_factory() as session:
        _set(session, "advisor", (world.hh_a,))
        assert not _visible(session, world.doc_a)
        _set(session, "advisor", (world.hh_b,))
        assert _visible(session, world.doc_a)


def test_an_unknown_document_is_not_visible(migrated_test_database):
    with raw_factory() as session:
        _set(session, "advisor")
        assert _visible(session, uuid.uuid4()) is False


def test_user_household_ids_are_limited_to_the_tenant(db_session, tenant_id):
    user = make_user(db_session, tenant_id, Role.advisor)
    mine = billing_dao.create_household(db_session, tenant_id=tenant_id, name="mine")
    elsewhere = billing_dao.create_household(db_session, tenant_id=make_tenant(db_session), name="elsewhere")
    db_session.add_all([UserHousehold(user_id=user.id, household_id=mine.id), UserHousehold(user_id=user.id, household_id=elsewhere.id)])
    db_session.commit()
    ids = db_session.scalar(text("SELECT app_user_household_ids(:u, :t)"), {"u": user.id, "t": tenant_id})
    assert ids == [mine.id]


def test_session_binding_returns_the_latest_bound_turn(world, db_session, tenant_id):
    sid = f"bind-{uuid.uuid4().hex}"
    query = text("SELECT user_id, guest_id, scope_mode, household_id FROM app_session_binding(:t, :s)")
    params = {"t": tenant_id, "s": sid}
    assert db_session.execute(query, params).one_or_none() is None
    db_session.add(make_turn(tenant_id, world.advisor_a.id, None, sid))
    db_session.commit()
    db_session.add(make_turn(tenant_id, world.advisor_a.id, world.hh_a, sid))
    db_session.commit()
    unbound = make_turn(tenant_id, world.advisor_b.id, None, sid)
    unbound.scope_mode = None
    db_session.add(unbound)
    db_session.commit()
    assert db_session.execute(query, params).one() == (world.advisor_a.id, None, "household", world.hh_a)


def test_a_temp_table_cannot_stand_in_for_placements(world):
    with raw_factory() as session:
        _set(session, "advisor", (world.hh_a,))
        session.execute(text("CREATE TEMP TABLE document_placements (LIKE public.document_placements INCLUDING DEFAULTS) ON COMMIT DROP"))
        session.execute(text("INSERT INTO pg_temp.document_placements (id, document_id, scope, placed_by) VALUES (1, :d, 'firm', 'attacker')"), {"d": world.doc_b})
        session.execute(text("GRANT SELECT ON pg_temp.document_placements TO PUBLIC"))
        assert not _visible(session, world.doc_b)


def test_a_temp_table_cannot_hide_a_session_binding(world, db_session, tenant_id):
    sid = f"bind-{uuid.uuid4().hex}"
    db_session.add(make_turn(tenant_id, world.advisor_a.id, None, sid))
    db_session.commit()
    with raw_factory() as session:
        session.execute(text("CREATE TEMP TABLE chat_turns (LIKE public.chat_turns) ON COMMIT DROP"))
        session.execute(text("GRANT SELECT ON pg_temp.chat_turns TO PUBLIC"))
        owner = session.scalar(text("SELECT user_id FROM app_session_binding(:t, :s)"), {"t": tenant_id, "s": sid})
        assert owner == world.advisor_a.id


@pytest.mark.parametrize("name", FUNCTIONS)
def test_ownership_search_path_and_grants(owner_session, name):
    owner, definer, settings, public_may, app_may, demo_may = owner_session.execute(text(
        "SELECT pg_get_userbyid(p.proowner), p.prosecdef, p.proconfig,"
        "       EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE'),"
        "       has_function_privilege('ledger_app', p.oid, 'EXECUTE'), has_function_privilege('ledger_demo', p.oid, 'EXECUTE')"
        " FROM pg_proc p WHERE p.proname = :n AND p.pronamespace = 'public'::regnamespace"), {"n": name}).one()
    assert owner == "ledger_owner"
    assert definer is (name in DEFINER)
    assert settings == ["search_path=pg_catalog, public, pg_temp"]
    assert (public_may, app_may, demo_may) == (False, True, True)
