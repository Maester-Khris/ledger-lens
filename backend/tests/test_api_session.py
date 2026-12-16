import pytest
from datetime import datetime, timedelta, timezone
import uuid
from typing import Annotated

from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import text

from app import config
from app.access import dao as access_dao
from app.access.types import Principal, Role
from app.deps import get_principal, get_session, get_tenant_id
from app.main import include_routes
from app.problem import install_problem_handlers
from tests.support import make_tenant, make_user


def _make_signin_client(session_factory, tenant_id: uuid.UUID) -> TestClient:
    app = FastAPI()
    install_problem_handlers(app)
    include_routes(app, demo_mode=False)

    @app.get("/_test/principal")
    def read_principal(principal: Annotated[Principal, Depends(get_principal)]) -> dict[str, object]:
        return {
            "kind": principal.kind,
            "tenant_id": str(principal.tenant_id),
            "user_id": str(principal.user_id) if principal.user_id is not None else None,
            "role": principal.role.value if principal.role is not None else None,
            "guest_id": str(principal.guest_id) if principal.guest_id is not None else None,
        }

    def test_session():
        session = session_factory()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_session] = test_session
    app.dependency_overrides[get_tenant_id] = lambda: tenant_id
    return TestClient(app)


def test_session_route_absent_when_flag_off(client):
    assert config.SESSION_SIGNIN_ENABLED is False
    response = client.post("/session", json={"handle": "advisor_a"})
    assert response.status_code == 404


def test_sign_in_returns_a_token_for_a_seeded_user(session_factory, db_session, tenant_id, monkeypatch):
    monkeypatch.setattr(config, "SESSION_SIGNIN_ENABLED", True)
    user = make_user(db_session, tenant_id, Role.advisor, "advisor_a", display_name="Advisor A")

    with _make_signin_client(session_factory, tenant_id) as signin_client:
        response = signin_client.post("/session", json={"handle": "advisor_a"})

    assert response.status_code == 201
    body = response.json()
    assert isinstance(body["token"], str) and len(body["token"]) > 20
    assert body["role"] == "advisor"
    assert body["display_name"] == "Advisor A"
    expires_at = datetime.fromisoformat(body["expires_at"])
    assert expires_at > datetime.now(timezone.utc) + timedelta(days=config.SESSION_TTL_DAYS - 1)

    principal = access_dao.resolve_token(db_session, body["token"], datetime.now(timezone.utc))
    assert principal == Principal(kind="user", tenant_id=tenant_id, user_id=user.id, role=Role.advisor)


def test_unknown_handle_is_unauthorized(session_factory, db_session, tenant_id, monkeypatch):
    monkeypatch.setattr(config, "SESSION_SIGNIN_ENABLED", True)
    make_user(db_session, tenant_id, Role.advisor, "inactive_user", active=False)

    with _make_signin_client(session_factory, tenant_id) as signin_client:
        unknown = signin_client.post("/session", json={"handle": "nobody"})
        inactive = signin_client.post("/session", json={"handle": "inactive_user"})

    assert unknown.status_code == 401
    assert inactive.status_code == 401
    assert unknown.json() == inactive.json()


def test_bearer_token_resolves_to_the_user(session_factory, db_session, tenant_id, monkeypatch):
    monkeypatch.setattr(config, "SESSION_SIGNIN_ENABLED", True)
    user = make_user(db_session, tenant_id, Role.billing_ops, "billing")

    with _make_signin_client(session_factory, tenant_id) as signin_client:
        token = signin_client.post("/session", json={"handle": "billing"}).json()["token"]
        response = signin_client.get("/_test/principal", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 200
    assert response.json() == {
        "kind": "user",
        "tenant_id": str(tenant_id),
        "user_id": str(user.id),
        "role": "billing_ops",
        "guest_id": None,
    }


@pytest.mark.usefixtures("no_token_allowed")
def test_no_token_still_works_as_anonymous_or_guest(client, session_factory, tenant_id, monkeypatch):
    assert client.get("/documents").status_code == 200

    monkeypatch.setattr(config, "SESSION_SIGNIN_ENABLED", True)
    with _make_signin_client(session_factory, tenant_id) as signin_client:
        anon = signin_client.get("/_test/principal")
        guest_id = signin_client.post("/guests").json()["id"]
        guest = signin_client.get("/_test/principal", headers={"X-Guest-Id": guest_id})

    assert anon.status_code == 200
    assert anon.json()["kind"] == "anonymous"
    assert guest.status_code == 200
    assert guest.json()["kind"] == "guest"
    assert guest.json()["guest_id"] == guest_id


def test_expired_token_is_401(session_factory, db_session, tenant_id, monkeypatch):
    monkeypatch.setattr(config, "SESSION_SIGNIN_ENABLED", True)
    user = make_user(db_session, tenant_id, Role.advisor, "alice")
    past = datetime.now(timezone.utc) - timedelta(hours=2)
    token = access_dao.issue_session(db_session, user.id, past, timedelta(hours=1))

    with _make_signin_client(session_factory, tenant_id) as signin_client:
        response = signin_client.get("/_test/principal", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 401


def test_malformed_authorization_header_is_401(session_factory, tenant_id, monkeypatch):
    monkeypatch.setattr(config, "SESSION_SIGNIN_ENABLED", True)
    with _make_signin_client(session_factory, tenant_id) as signin_client:
        for header in ("Basic abc", "Bearer ", "Bearer", ""):
            response = signin_client.get("/_test/principal", headers={"Authorization": header})
            assert response.status_code == 401, f"expected 401 for {header!r}"


def test_deactivated_user_token_is_401(session_factory, db_session, owner_session, tenant_id, monkeypatch):
    monkeypatch.setattr(config, "SESSION_SIGNIN_ENABLED", True)
    user = make_user(db_session, tenant_id, Role.advisor, "alice")
    token = access_dao.issue_session(db_session, user.id, datetime.now(timezone.utc), timedelta(days=1))

    owner_session.execute(text("UPDATE users SET active = false WHERE id = :id"), {"id": user.id})
    owner_session.commit()

    with _make_signin_client(session_factory, tenant_id) as signin_client:
        response = signin_client.get("/_test/principal", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 401


def test_token_from_another_tenant_is_401(session_factory, db_session, tenant_id, monkeypatch):
    monkeypatch.setattr(config, "SESSION_SIGNIN_ENABLED", True)
    other_tenant = make_tenant(db_session)
    user_a = make_user(db_session, tenant_id, Role.advisor, "alice")
    token_a = access_dao.issue_session(db_session, user_a.id, datetime.now(timezone.utc), timedelta(days=1))

    with _make_signin_client(session_factory, other_tenant) as client_b:
        response = client_b.get("/_test/principal", headers={"Authorization": f"Bearer {token_a}"})

    assert response.status_code == 401
