"""K batch 0: the route guard's role check and household scope, without any route."""
import uuid

import pytest
from sqlalchemy import text

from app import config
from app.access import guard
from app.access.types import Level, Operation, Principal, Role
from app.errors import OperationForbidden, Unauthorized
from tests.test_household_scoping_leaks import make_leak_world


def _user(tenant_id: uuid.UUID, user, role: Role) -> Principal:
    return Principal(kind="user", tenant_id=tenant_id, user_id=user.id, role=role)


def test_require_returns_the_matrix_level(db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    assert guard.require(db_session, _user(tenant_id, w.advisor_a, Role.advisor), Operation.view_ledger) is Level.own
    assert guard.require(db_session, _user(tenant_id, w.billing, Role.billing_ops), Operation.view_ledger) is Level.all
    assert guard.require(db_session, _user(tenant_id, w.compliance, Role.compliance), Operation.view_ledger) is Level.read_all


@pytest.mark.parametrize("role_attr, role, operation", [
    ("admin", Role.admin, Operation.view_ledger),
    ("advisor_a", Role.advisor, Operation.gl_export),
    ("compliance", Role.compliance, Operation.approve_fee),
])
def test_require_refuses_a_role_the_matrix_denies(db_session, tenant_id, role_attr, role, operation):
    w = make_leak_world(db_session, tenant_id)
    with pytest.raises(OperationForbidden):
        guard.require(db_session, _user(tenant_id, getattr(w, role_attr), role), operation)


def test_require_uses_the_live_role_not_the_stale_principal(db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    stale = _user(tenant_id, w.admin, Role.billing_ops)  # the token says billing_ops, the database says admin
    with pytest.raises(OperationForbidden):
        guard.require(db_session, stale, Operation.view_ledger)


def test_require_refuses_an_inactive_user(db_session, owner_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    owner_session.execute(text("UPDATE users SET active = false WHERE id = :id"), {"id": w.billing.id})
    owner_session.commit()
    with pytest.raises(Unauthorized):
        guard.require(db_session, _user(tenant_id, w.billing, Role.billing_ops), Operation.view_ledger)


@pytest.mark.parametrize("kind", ["guest", "anonymous"])
def test_demo_callers_pass_as_everything_only_in_demo_mode(db_session, tenant_id, monkeypatch, kind):
    caller = Principal(kind=kind, tenant_id=tenant_id, guest_id=uuid.uuid4() if kind == "guest" else None)
    monkeypatch.setattr(config, "DEMO_MODE", False)
    with pytest.raises(Unauthorized):
        guard.require(db_session, caller, Operation.view_ledger)
    monkeypatch.setattr(config, "DEMO_MODE", True)
    granted = guard.require(db_session, caller, Operation.view_ledger)
    assert granted is Level.all
    assert guard.scope(db_session, caller, granted).everything


def test_scope_own_is_the_book_and_wide_levels_are_everything(db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    advisor = _user(tenant_id, w.advisor_a, Role.advisor)
    own = guard.scope(db_session, advisor, Level.own)
    assert own.household_ids == {w.hh_a} and not own.everything
    assert own.allows(w.hh_a) and not own.allows(w.hh_b) and not own.allows(None)
    empty = guard.scope(db_session, _user(tenant_id, w.advisor_c, Role.advisor), Level.own)
    assert not empty.allows(w.hh_a) and not empty.allows(None)
    for wide in (Level.all, Level.read_all):
        scope = guard.scope(db_session, _user(tenant_id, w.billing, Role.billing_ops), wide)
        assert scope.everything and scope.allows(w.hh_b) and scope.allows(None)
