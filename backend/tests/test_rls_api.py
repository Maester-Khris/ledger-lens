"""Spec section 8, tests 7, 10, 13 and prerequisite N24: the real routes, with migration 0023 applied and request
sessions that start with no context, so a passing test proves the app bound the context itself."""
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage

from app import config
from app.assistant.graph import Answer
from app.deps import get_session, get_tenant_id
from app.main import app
from app.reporting.dashboard import invalidate_dashboard_stats
from app.retrieval.vector_index import InMemoryVectorIndex
from tests.fakes import RecordingEmbeddings, ScriptedChatModel
from tests.rls_support import firm_session, make_turn, make_world, raw_factory
from tests.support import make_tenant
from tests.test_api_chat import _override, _runtime
from tests.test_api_session import _make_signin_client
from tests.test_household_scoping_leaks import _headers
from tests.test_household_scoping_routes import _give_world_versions

PDF = Path(__file__).parent / "fixtures" / "documents" / "client_agreement.pdf"


@pytest.fixture(autouse=True)
def _demo_off(monkeypatch):
    monkeypatch.setattr(config, "DEMO_MODE", False)


@pytest.fixture()
def world(migrated_test_database):
    with firm_session() as session:
        world = make_world(session, make_tenant(session))
        _give_world_versions(session, world.k.w)
        return world


@pytest.fixture()
def api(world):
    def unbound_session():
        with raw_factory() as session:
            yield session

    app.dependency_overrides[get_session] = unbound_session
    app.dependency_overrides[get_tenant_id] = lambda: world.tenant_id
    with TestClient(app) as client:
        yield client
    app.dependency_overrides.clear()


def _as(user) -> dict[str, str]:
    with firm_session() as session:
        return _headers(session, user)


# --- 7. session binding ---

def _ask(client, user, session_id: str):
    model = ScriptedChatModel(replies=[
        AIMessage(content="", tool_calls=[{"name": "search_contracts", "args": {"query": "anything"}, "id": "c1"}]),
        AIMessage(content="done"),
        Answer(text="no", citations=[], refused=True),
    ])
    _override(client, _runtime(model, RecordingEmbeddings(), InMemoryVectorIndex()), raw_factory)
    return client.post("/chat", json={"session_id": session_id, "message": "What are the fees?"}, headers=_as(user)), model


def test_another_advisor_cannot_continue_a_bound_session(api, world):
    session_id = f"rls-{uuid.uuid4().hex}"
    with firm_session() as session:
        session.add(make_turn(world.tenant_id, world.k.w.advisor_a.id, None, session_id))
        session.commit()
    response, model = _ask(api, world.k.w.advisor_b, session_id)
    assert response.status_code == 409 and "session-binding-mismatch" in response.text
    assert model.prompts == []


def test_an_advisor_can_still_chat(api, world):
    response, model = _ask(api, world.k.w.advisor_b, f"rls-{uuid.uuid4().hex}")
    assert response.status_code == 200
    assert model.prompts


# --- 10. the shared stats cache ---

def _stats(api, user) -> dict:
    response = api.get("/stats", headers=_as(user))
    assert response.status_code == 200, response.text
    body = response.json()
    body.pop("generated_at")
    return body


def test_firm_stats_do_not_depend_on_who_filled_the_cache(api, world):
    w = world.k.w
    invalidate_dashboard_stats(world.tenant_id)
    _stats(api, w.advisor_a)
    after_advisor = _stats(api, w.billing)
    invalidate_dashboard_stats(world.tenant_id)
    firm_first = _stats(api, w.billing)
    assert after_advisor == firm_first
    assert firm_first["documents"]["total"] == 4 and firm_first["chat"]["turns_7d"] == 4


def test_admin_filling_the_cache_does_not_change_firm_stats(api, world):
    w = world.k.w
    invalidate_dashboard_stats(world.tenant_id)
    api.get("/stats", headers=_as(w.admin))
    assert _stats(api, w.billing)["documents"]["total"] == 4


# --- 13. sign-in ---

@pytest.mark.parametrize("persona, names", [("advisor_a", ["Tremblay"]), ("advisor_b", ["Okafor"]), ("advisor_c", [])])
def test_sign_in_returns_the_advisors_households(world, monkeypatch, persona, names):
    monkeypatch.setattr(config, "SESSION_SIGNIN_ENABLED", True)
    user = getattr(world.k.w, persona)
    with _make_signin_client(raw_factory, world.tenant_id) as client:
        response = client.post("/session", json={"handle": user.handle})
    assert response.status_code == 201
    assert [h["name"] for h in response.json()["households"]] == names


# --- N24: uploads need a principal ---

def _upload(api, headers: dict[str, str]):
    return api.post("/documents", headers=headers, data={"document_key": f"rls-{uuid.uuid4().hex[:8]}", "title": "Upload"},
                    files={"file": ("a.pdf", PDF.read_bytes(), "application/pdf")})


def test_upload_without_a_token_is_401(api):
    assert _upload(api, {}).status_code == 401


def test_upload_without_a_token_is_401_even_in_demo_mode(api, monkeypatch):
    monkeypatch.setattr(config, "DEMO_MODE", True)
    assert _upload(api, {}).status_code == 401


@pytest.mark.parametrize("persona", ["advisor_a", "compliance", "admin"])
def test_upload_is_refused_for_roles_other_than_billing_ops(api, world, persona):
    assert _upload(api, _as(getattr(world.k.w, persona))).status_code == 403


def test_upload_works_for_billing_ops(api, world):
    assert _upload(api, _as(world.k.w.billing)).status_code == 202
