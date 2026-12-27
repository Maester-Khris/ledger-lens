from datetime import datetime, timedelta, timezone
import hashlib
import uuid

from sqlalchemy import select, text

from app.access import dao as access_dao
from app.access.models import UserHousehold, UserSession
from app.access.types import Principal, Role
from app.billing import dao as billing_dao
from tests.support import make_tenant, make_user


def test_get_user_by_handle_is_tenant_scoped(db_session, tenant_id):
    other_tenant = make_tenant(db_session)
    user = make_user(db_session, tenant_id, Role.advisor, "alice", display_name="Alice Advisor")
    make_user(db_session, other_tenant, Role.billing_ops, "alice", display_name="Alice Other")

    found = access_dao.get_user_by_handle(db_session, tenant_id, "alice")
    assert found is not None
    assert found.id == user.id
    assert found.display_name == "Alice Advisor"
    assert access_dao.get_user_by_handle(db_session, tenant_id, "missing") is None


def test_token_roundtrip_returns_the_user_principal(db_session, tenant_id):
    user = make_user(db_session, tenant_id, Role.advisor, "alice")
    now = datetime(2026, 11, 23, 12, 0, tzinfo=timezone.utc)

    token = access_dao.issue_session(db_session, user.id, now, timedelta(days=7))
    principal = access_dao.resolve_token(db_session, token, now + timedelta(hours=1))

    assert principal == Principal(
        kind="user",
        tenant_id=tenant_id,
        user_id=user.id,
        role=Role.advisor,
    )


def test_stored_token_is_hashed(db_session, tenant_id):
    user = make_user(db_session, tenant_id, Role.advisor)
    now = datetime(2026, 11, 23, 12, 0, tzinfo=timezone.utc)

    token = access_dao.issue_session(db_session, user.id, now, timedelta(days=7))
    stored = db_session.scalars(select(UserSession).where(UserSession.user_id == user.id)).one()

    assert stored.token_hash != token
    assert token not in stored.token_hash
    assert stored.token_hash == hashlib.sha256(token.encode("utf-8")).hexdigest()


def test_expired_token_resolves_to_none(db_session, tenant_id):
    user = make_user(db_session, tenant_id, Role.advisor)
    now = datetime(2026, 11, 23, 12, 0, tzinfo=timezone.utc)

    token = access_dao.issue_session(db_session, user.id, now, timedelta(minutes=5))

    assert access_dao.resolve_token(db_session, token, now + timedelta(minutes=5)) is None
    assert access_dao.resolve_token(db_session, token, now + timedelta(minutes=6)) is None


def test_unknown_token_resolves_to_none(db_session):
    now = datetime(2026, 11, 23, 12, 0, tzinfo=timezone.utc)

    assert access_dao.resolve_token(db_session, "unknown-token", now) is None
    assert access_dao.resolve_token(db_session, "", now) is None


def test_inactive_user_token_resolves_to_none(db_session, owner_session, tenant_id):
    user = make_user(db_session, tenant_id, Role.advisor)
    now = datetime(2026, 11, 23, 12, 0, tzinfo=timezone.utc)
    token = access_dao.issue_session(db_session, user.id, now, timedelta(days=7))
    assert access_dao.resolve_token(db_session, token, now) is not None

    owner_session.execute(text("UPDATE users SET active = false WHERE id = :id"), {"id": user.id})
    owner_session.commit()

    assert access_dao.resolve_token(db_session, token, now + timedelta(seconds=1)) is None


def test_role_change_applies_on_the_next_resolve(db_session, owner_session, tenant_id):
    user = make_user(db_session, tenant_id, Role.advisor)
    now = datetime(2026, 11, 23, 12, 0, tzinfo=timezone.utc)
    token = access_dao.issue_session(db_session, user.id, now, timedelta(days=7))

    owner_session.execute(text("UPDATE users SET role = 'billing_ops' WHERE id = :id"), {"id": user.id})
    owner_session.commit()

    principal = access_dao.resolve_token(db_session, token, now + timedelta(seconds=1))
    assert principal is not None
    assert principal.role == Role.billing_ops


def test_advisor_sees_only_linked_households(db_session, tenant_id):
    advisor = make_user(db_session, tenant_id, Role.advisor)
    h1 = billing_dao.create_household(db_session, tenant_id=tenant_id, name="Tremblay")
    billing_dao.create_household(db_session, tenant_id=tenant_id, name="Gagnon")
    db_session.add(UserHousehold(user_id=advisor.id, household_id=h1.id))
    db_session.commit()

    principal = Principal(kind="user", tenant_id=tenant_id, user_id=advisor.id, role=Role.advisor)
    assert access_dao.allowed_households(db_session, principal) == [h1.id]


def test_two_advisors_have_disjoint_households(db_session, tenant_id):
    alice = make_user(db_session, tenant_id, Role.advisor, "alice")
    bob = make_user(db_session, tenant_id, Role.advisor, "bob")
    h1 = billing_dao.create_household(db_session, tenant_id=tenant_id, name="Tremblay")
    h2 = billing_dao.create_household(db_session, tenant_id=tenant_id, name="Gagnon")
    db_session.add_all([
        UserHousehold(user_id=alice.id, household_id=h1.id),
        UserHousehold(user_id=bob.id, household_id=h2.id),
    ])
    db_session.commit()

    alice_principal = Principal(kind="user", tenant_id=tenant_id, user_id=alice.id, role=Role.advisor)
    bob_principal = Principal(kind="user", tenant_id=tenant_id, user_id=bob.id, role=Role.advisor)
    assert access_dao.allowed_households(db_session, alice_principal) == [h1.id]
    assert access_dao.allowed_households(db_session, bob_principal) == [h2.id]


def test_billing_ops_and_compliance_see_all_tenant_households_not_other_tenants(db_session, tenant_id):
    other_tenant = make_tenant(db_session)
    h1 = billing_dao.create_household(db_session, tenant_id=tenant_id, name="Tremblay")
    h2 = billing_dao.create_household(db_session, tenant_id=tenant_id, name="Gagnon")
    other_h = billing_dao.create_household(db_session, tenant_id=other_tenant, name="Roy")

    for role in (Role.billing_ops, Role.compliance):
        user = make_user(db_session, tenant_id, role)
        principal = Principal(kind="user", tenant_id=tenant_id, user_id=user.id, role=role)
        allowed = set(access_dao.allowed_households(db_session, principal))
        assert allowed == {h1.id, h2.id}
        assert other_h.id not in allowed


def test_admin_sees_no_households(db_session, tenant_id):
    admin = make_user(db_session, tenant_id, Role.admin)
    billing_dao.create_household(db_session, tenant_id=tenant_id, name="Tremblay")

    principal = Principal(kind="user", tenant_id=tenant_id, user_id=admin.id, role=Role.admin)
    assert access_dao.allowed_households(db_session, principal) == []


def test_guest_sees_all_tenant_households(db_session, tenant_id):
    other_tenant = make_tenant(db_session)
    h1 = billing_dao.create_household(db_session, tenant_id=tenant_id, name="Tremblay")
    h2 = billing_dao.create_household(db_session, tenant_id=tenant_id, name="Gagnon")
    other_h = billing_dao.create_household(db_session, tenant_id=other_tenant, name="Roy")

    guest = Principal(kind="guest", tenant_id=tenant_id, guest_id=uuid.uuid4())
    anonymous = Principal(kind="anonymous", tenant_id=tenant_id)

    for principal in (guest, anonymous):
        allowed = set(access_dao.allowed_households(db_session, principal))
        assert allowed == {h1.id, h2.id}
        assert other_h.id not in allowed


def test_entitlement_added_by_owner_is_visible_to_next_call(db_session, owner_session, tenant_id):
    advisor = make_user(db_session, tenant_id, Role.advisor)
    h1 = billing_dao.create_household(db_session, tenant_id=tenant_id, name="Tremblay")
    h2 = billing_dao.create_household(db_session, tenant_id=tenant_id, name="Gagnon")
    db_session.add(UserHousehold(user_id=advisor.id, household_id=h1.id))
    db_session.commit()

    principal = Principal(kind="user", tenant_id=tenant_id, user_id=advisor.id, role=Role.advisor)
    assert access_dao.allowed_households(db_session, principal) == [h1.id]

    owner_session.add(UserHousehold(user_id=advisor.id, household_id=h2.id))
    owner_session.commit()

    assert set(access_dao.allowed_households(db_session, principal)) == {h1.id, h2.id}
