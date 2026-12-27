from datetime import datetime, timedelta, timezone
import uuid

import psycopg
import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, ProgrammingError

from app import config
from app.access.models import UserHousehold, UserSession
from app.access.types import Role
from app.billing import dao as billing_dao
from app.ledger.db import make_session_factory
from tests.support import make_tenant, make_user


def test_duplicate_handle_in_a_tenant_is_rejected(db_session, tenant_id):
    make_user(db_session, tenant_id, Role.advisor, "alice")
    with pytest.raises(IntegrityError) as exc_info:
        make_user(db_session, tenant_id, Role.advisor, "alice")
    assert exc_info.value.orig.sqlstate == "23505"


def test_the_same_handle_is_allowed_in_two_tenants(db_session, tenant_id):
    other_tenant = make_tenant(db_session)
    first = make_user(db_session, tenant_id, Role.advisor, "alice")
    second = make_user(db_session, other_tenant, Role.billing_ops, "alice")
    assert first.id != second.id


def test_user_household_pair_is_unique(db_session, tenant_id):
    user = make_user(db_session, tenant_id, Role.advisor)
    household = billing_dao.create_household(db_session, tenant_id=tenant_id, name="Tremblay")
    db_session.add(UserHousehold(user_id=user.id, household_id=household.id))
    db_session.commit()

    db_session.add(UserHousehold(user_id=user.id, household_id=household.id))
    with pytest.raises(IntegrityError) as exc_info:
        db_session.commit()
    assert exc_info.value.orig.sqlstate == "23505"


def test_app_role_cannot_update_users(db_session, tenant_id):
    user = make_user(db_session, tenant_id, Role.advisor)
    with pytest.raises(ProgrammingError) as exc_info:
        db_session.execute(text("UPDATE users SET role = 'admin' WHERE id = :id"), {"id": user.id})
    assert isinstance(exc_info.value.orig, psycopg.errors.InsufficientPrivilege)


def test_demo_role_can_insert_sessions_but_not_users(db_session, tenant_id):
    user = make_user(db_session, tenant_id, Role.advisor)
    demo_session = make_session_factory(config.TEST_DEMO_DATABASE_URL)()
    try:
        demo_session.add(
            UserSession(
                user_id=user.id,
                token_hash=uuid.uuid4().hex * 2,
                expires_at=datetime.now(timezone.utc) + timedelta(days=1),
            )
        )
        demo_session.commit()

        with pytest.raises(ProgrammingError) as exc_info:
            demo_session.execute(
                text(
                    "INSERT INTO users (tenant_id, handle, display_name, role)"
                    " VALUES (:t, 'demo-bad', 'Demo Bad', 'advisor')"
                ),
                {"t": tenant_id},
            )
        assert isinstance(exc_info.value.orig, psycopg.errors.InsufficientPrivilege)
    finally:
        demo_session.rollback()
        demo_session.close()
