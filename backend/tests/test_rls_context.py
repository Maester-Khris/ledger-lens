"""Spec sections 3 and 4: who maps to which settings, and that the settings follow the session across transactions.
Needs app/access/rls.py (task T3) and migration 0022; needs no policies."""
import uuid

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

from app import config
from app.access import rls
from app.access.types import Principal, Role
from tests.rls_support import raw_factory
from tests.support import make_user
from tests.test_household_scoping_leaks import make_leak_world

SETTINGS = text("SELECT coalesce(current_setting('app.role', true), ''), coalesce(current_setting('app.household_ids', true), ''),"
                "       coalesce(current_setting('app.user_id', true), '')")
UNSET = ("", "", "")


@pytest.fixture()
def world(db_session, tenant_id):
    return make_leak_world(db_session, tenant_id)


def _principal(tenant_id, user) -> Principal:
    return Principal(kind="user", tenant_id=tenant_id, user_id=user.id, role=user.role)


def _ctx(user_id: uuid.UUID) -> rls.RlsContext:
    return rls.RlsContext("advisor", (uuid.uuid4(),), user_id)


def _expected(ctx: rls.RlsContext) -> tuple[str, str, str]:
    return (ctx.role, ",".join(map(str, ctx.household_ids)), "" if ctx.user_id is None else str(ctx.user_id))


# --- section 3: the mapping ---

@pytest.mark.parametrize("persona", ["billing", "compliance"])
def test_firm_roles(db_session, tenant_id, world, persona):
    user = getattr(world, persona)
    assert rls.context_for(db_session, _principal(tenant_id, user)) == rls.RlsContext("firm", (), user.id)


@pytest.mark.parametrize("persona, book", [("advisor_a", "hh_a"), ("advisor_b", "hh_b"), ("advisor_c", None)])
def test_advisors_get_their_book(db_session, tenant_id, world, persona, book):
    user = getattr(world, persona)
    expected = () if book is None else (getattr(world, book),)
    assert rls.context_for(db_session, _principal(tenant_id, user)) == rls.RlsContext("advisor", expected, user.id)


def test_admin(db_session, tenant_id, world):
    assert rls.context_for(db_session, _principal(tenant_id, world.admin)) == rls.RlsContext("none", (), world.admin.id)


def test_the_role_is_reread_from_the_database(db_session, tenant_id, world):
    stale = Principal(kind="user", tenant_id=tenant_id, user_id=world.advisor_a.id, role=Role.billing_ops)
    assert rls.context_for(db_session, stale).role == "advisor"


def test_inactive_and_vanished_users_get_no_context(db_session, tenant_id):
    inactive = make_user(db_session, tenant_id, Role.billing_ops, active=False)
    assert rls.context_for(db_session, _principal(tenant_id, inactive)) is None
    ghost = Principal(kind="user", tenant_id=tenant_id, user_id=uuid.uuid4(), role=Role.billing_ops)
    assert rls.context_for(db_session, ghost) is None


@pytest.mark.parametrize("kind", ["guest", "anonymous"])
def test_tokenless_callers_are_firm_only_in_the_demo(db_session, tenant_id, monkeypatch, kind):
    principal = Principal(kind=kind, tenant_id=tenant_id)
    monkeypatch.setattr(config, "DEMO_MODE", True)
    assert rls.context_for(db_session, principal) == rls.FIRM_CONTEXT
    monkeypatch.setattr(config, "DEMO_MODE", False)
    assert rls.context_for(db_session, principal) is None


def test_the_context_is_immutable():
    with pytest.raises(AttributeError):
        rls.FIRM_CONTEXT.role = "advisor"


# --- section 4: how the settings reach the database ---

def test_an_unbound_session_sets_nothing(migrated_test_database):
    with raw_factory() as session:
        assert session.execute(SETTINGS).one() == UNSET


def test_bind_applies_to_a_transaction_that_is_already_open(migrated_test_database):
    ctx = _ctx(uuid.uuid4())
    with raw_factory() as session:
        session.execute(text("SELECT 1"))
        rls.bind(session, ctx)
        assert session.execute(SETTINGS).one() == _expected(ctx)


def test_unbinding_clears_an_open_transaction(migrated_test_database):
    with raw_factory() as session:
        rls.bind(session, _ctx(uuid.uuid4()))
        session.execute(text("SELECT 1"))
        rls.bind(session, None)
        assert session.execute(SETTINGS).one() == UNSET


def test_the_context_survives_commit_and_rollback(migrated_test_database):
    ctx = _ctx(uuid.uuid4())
    with raw_factory() as session:
        rls.bind(session, ctx)
        assert session.execute(SETTINGS).one() == _expected(ctx)
        session.commit()
        assert session.execute(SETTINGS).one() == _expected(ctx)
        session.rollback()
        assert session.execute(SETTINGS).one() == _expected(ctx)


def test_no_leak_on_a_reused_connection(migrated_test_database):
    engine = create_engine(config.TEST_DATABASE_URL, pool_size=1, max_overflow=0)
    factory = sessionmaker(bind=engine)
    a, b = _ctx(uuid.uuid4()), _ctx(uuid.uuid4())
    try:
        with rls.bound_factory(factory, a)() as session:
            assert session.execute(SETTINGS).one() == _expected(a)
            session.commit()
        with rls.bound_factory(factory, b)() as session:
            assert session.execute(SETTINGS).one() == _expected(b)
        with factory() as session:
            assert session.execute(SETTINGS).one() == UNSET
        with pytest.raises(RuntimeError), rls.bound_factory(factory, a)() as session:
            session.execute(SETTINGS)
            raise RuntimeError("request failed")
        with factory() as session:
            assert session.execute(SETTINGS).one() == UNSET
    finally:
        engine.dispose()


def test_bound_factory_is_a_sessionmaker_on_the_same_engine():
    bound = rls.bound_factory(raw_factory, rls.FIRM_CONTEXT)
    assert isinstance(bound, sessionmaker)
    assert bound.kw["bind"] is raw_factory.kw["bind"]  # ingestion_pipeline reads factory.kw["bind"]


def test_bound_factory_does_not_change_the_factory_it_wraps(migrated_test_database):
    rls.bound_factory(raw_factory, rls.FIRM_CONTEXT)
    with raw_factory() as session:
        assert session.execute(SETTINGS).one() == UNSET
