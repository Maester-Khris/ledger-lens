from typing import Annotated
import uuid

from fastapi import Depends, Header
from fastapi.testclient import TestClient

import pytest
from alembic import command
from sqlalchemy.orm import Session, sessionmaker

from app import config
from app.access import rls
from app.access.rls import FIRM_CONTEXT, bound_factory
from app.access.types import Principal
from app.ledger.db import make_session_factory
from tests.support import alembic_config, make_tenant, reset_schema


@pytest.fixture(scope="session")
def migrated_test_database() -> None:
    # Rebuilt once per session. Tests never clean up (the app role can't DELETE);
    # they isolate themselves with unique ids and a per-test tenant instead.
    reset_schema(config.TEST_OWNER_DATABASE_URL)
    command.upgrade(alembic_config(config.TEST_OWNER_DATABASE_URL), "head")


@pytest.fixture(scope="session")
def raw_session_factory(migrated_test_database) -> sessionmaker:
    return make_session_factory(config.TEST_DATABASE_URL)


@pytest.fixture(scope="session")
def session_factory(raw_session_factory) -> sessionmaker:
    return bound_factory(raw_session_factory, FIRM_CONTEXT)


@pytest.fixture(scope="session")
def owner_session_factory(migrated_test_database):
    return make_session_factory(config.TEST_OWNER_DATABASE_URL)


@pytest.fixture()
def db_session(session_factory):
    session = session_factory()
    try:
        yield session
    finally:
        session.rollback()
        session.close()


@pytest.fixture()
def owner_session(owner_session_factory):
    session = owner_session_factory()
    try:
        yield session
    finally:
        session.rollback()
        session.close()


@pytest.fixture()
def tenant_id(db_session):
    """A fresh tenant per test, so assertions never see other tests' rows."""
    return make_tenant(db_session)

@pytest.fixture()
def client(raw_session_factory, tenant_id):
    from app.deps import get_session, get_tenant_id
    from app.main import app

    def test_session():
        session = raw_session_factory()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_session] = test_session
    app.dependency_overrides[get_tenant_id] = lambda: tenant_id
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture
def no_token_allowed(monkeypatch):
    """For tests written before the scoped routes required sign-in, which test something else: those routes resolve a
    tokenless caller as `get_principal` does. Nothing else changes (no demo mode, so uploads and rate limits are as usual)."""
    from app import deps
    from app.main import app

    def _allow_no_token(
        session: Annotated[Session, Depends(deps.get_session)],
        tenant_id: Annotated[uuid.UUID, Depends(deps.get_tenant_id)],
        authorization: Annotated[str | None, Header()] = None,
        guest_id: Annotated[uuid.UUID | None, Depends(deps.get_guest_id)] = None,
    ) -> Principal:
        principal = deps.get_principal(session, tenant_id, authorization, guest_id)
        if authorization is None:
            rls.bind(session, rls.FIRM_CONTEXT)
        return principal

    monkeypatch.setitem(app.dependency_overrides, deps.get_principal, _allow_no_token)
    monkeypatch.setitem(app.dependency_overrides, deps.get_scoped_principal, _allow_no_token)


from cryptography.fernet import Fernet  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def document_settings(tmp_path_factory):
    """Per-run secrets and store dir: tests never touch real keys or backend/var."""
    config.PII_HMAC_KEY = "test-hmac-key-" + "0" * 32
    config.PII_VAULT_KEY = Fernet.generate_key().decode()
    config.DOCUMENT_STORE_DIR = tmp_path_factory.mktemp("document-store")
    return config.DOCUMENT_STORE_DIR


@pytest.fixture(autouse=True)
def disable_tracing(monkeypatch, request):
    if "enable_tracing" in request.keywords:
        return
    monkeypatch.setattr("app.tracing.get_tracing_handler", lambda: None)
    monkeypatch.setattr("app.tracing.flush_tracing", lambda: None)
    monkeypatch.setattr("app.assistant.service.get_tracing_handler", lambda: None, raising=False)
    monkeypatch.setattr("app.contracts.extract.get_tracing_handler", lambda: None, raising=False)


@pytest.fixture(autouse=True)
def dense_floor_off(monkeypatch, request):
    """Unit tests use 8-dimension fake embeddings whose cosine scores mean nothing, so the dense floor is off, except in
    the gate tests (which set it) and in the eval (real embeddings, real threshold)."""
    if "eval" in request.keywords:
        return
    monkeypatch.setattr(config, "MIN_DENSE_SIMILARITY", -1.0)


@pytest.fixture()
def as_billing_ops(client, db_session, tenant_id):
    """Sign `client` in as a billing_ops user for every request that sets no Authorization of its own.

    The household-scoped routes answer 401 to an unauthenticated caller when DEMO_MODE is off, so route tests that are
    about something other than scoping run as the widest role (all households, approves fees, reverses postings).
    """
    from datetime import datetime, timedelta, timezone

    from app.access import dao as access_dao
    from app.access.types import Role
    from tests.support import make_user

    user = make_user(db_session, tenant_id, Role.billing_ops, "default-billing-ops")
    token = access_dao.issue_session(db_session, user.id, datetime.now(timezone.utc), timedelta(hours=1))
    client.headers["Authorization"] = f"Bearer {token}"
    return user
