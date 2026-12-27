"""Task 5: a chat thread is bound to who asked and in which household scope; nothing crosses that boundary."""
import uuid

import pytest
from langchain_core.messages import AIMessage
from sqlalchemy import select

from app import config
from app.access.models import UserHousehold
from app.assistant import service
from app.assistant.graph import Answer
from app.assistant.models import ChatFeedback, ChatTurn, ChatTurnTiming
from app.contracts import dao as contracts_dao
from app.documents import dao as documents_dao
from app.documents.types import DocumentScope
from app.retrieval.index import index_version
from app.retrieval.search import search
from app.retrieval.vector_index import InMemoryVectorIndex
from tests.fakes import RecordingEmbeddings, ScriptedChatModel
from tests.test_api_chat import _events, _override, _runtime
from tests.test_api_session import _make_signin_client
from tests.test_household_scoping_leaks import _headers, make_leak_world
from tests.test_retrieval_index import parsed_version


@pytest.fixture(autouse=True)
def _demo_off(monkeypatch):
    monkeypatch.setattr(config, "DEMO_MODE", False)


@pytest.fixture()
def world(db_session, tenant_id):
    return make_leak_world(db_session, tenant_id)


def _refusing() -> ScriptedChatModel:
    return ScriptedChatModel(replies=[
        AIMessage(content="", tool_calls=[{"name": "search_contracts", "args": {"query": "anything"}, "id": "c1"}]),
        AIMessage(content="done"),
        Answer(text="no", citations=[], refused=True),
    ])


def _ask(client, session_factory, db_session, user, session_id, message="What are the fees?", *, household_id=None,
         document_id=None, model=None):
    model = model or _refusing()
    _override(client, _runtime(model, RecordingEmbeddings(), InMemoryVectorIndex()), session_factory)
    body = {"session_id": session_id, "message": message}
    if household_id is not None:
        body["household_id"] = str(household_id)
    if document_id is not None:
        body["document_id"] = str(document_id)
    headers = _headers(db_session, user) if user is not None else {}
    return client.post("/chat", json=body, headers=headers), model


def test_a_foreign_household_is_indistinguishable_from_a_missing_one(client, session_factory, db_session, world):
    foreign, model = _ask(client, session_factory, db_session, world.advisor_b, "s1", household_id=world.hh_a)
    missing, _ = _ask(client, session_factory, db_session, world.advisor_b, "s2", household_id=uuid.uuid4())
    assert foreign.status_code == missing.status_code == 404
    assert foreign.json() == missing.json()
    assert str(world.hh_a) not in foreign.text and "Tremblay" not in foreign.text
    assert model.prompts == []


def test_admin_cannot_chat(client, session_factory, db_session, world):
    response, model = _ask(client, session_factory, db_session, world.admin, "s-admin")
    assert response.status_code == 403
    assert "chat-forbidden" in response.text
    assert model.prompts == []


def test_pinning_a_foreign_document_is_404_and_its_title_never_reaches_the_model(client, session_factory, db_session, world):
    response, model = _ask(client, session_factory, db_session, world.advisor_b, "s-pin", document_id=world.doc_a)
    assert response.status_code == 404
    assert "Tremblay" not in response.text
    assert model.prompts == []


def test_pinning_an_own_document_names_it_to_the_model(client, session_factory, db_session, world):
    response, model = _ask(client, session_factory, db_session, world.advisor_b, "s-own", document_id=world.doc_b)
    assert response.status_code == 200
    assert "Okafor contract" in model.prompts[0]


def test_run_turn_does_not_resolve_the_title_of_a_foreign_document(db_session, session_factory, tenant_id, world):
    """Defence in depth below the route: the title goes into the system prompt before any tool runs."""
    import asyncio

    from app.access.types import Principal

    model = _refusing()
    user = world.advisor_b

    async def run() -> None:
        async for _ in service.run_turn(
                session_factory=session_factory, runtime=_runtime(model, RecordingEmbeddings(), InMemoryVectorIndex()),
                tenant_id=tenant_id, session_id="s-direct", message="fees?", hmac_key=config.PII_HMAC_KEY,
                vault_key=config.PII_VAULT_KEY, document_id=world.doc_a,
                principal=Principal(kind="user", tenant_id=tenant_id, user_id=user.id, role=user.role)):
            pass

    asyncio.run(run())
    assert "Tremblay contract" not in "\n".join(model.prompts)


def test_household_mode_names_the_selected_household_to_the_model(client, session_factory, db_session, world):
    response, model = _ask(client, session_factory, db_session, world.advisor_b, "s-name", household_id=world.hh_b)
    assert response.status_code == 200
    assert "Okafor" in model.prompts[0] and "Tremblay" not in model.prompts[0]


def test_the_turn_row_records_who_asked_and_in_which_scope(client, session_factory, db_session, world):
    _ask(client, session_factory, db_session, world.advisor_b, "s-row", household_id=world.hh_b)
    turn = db_session.scalars(select(ChatTurn).where(ChatTurn.session_id == "s-row")).one()
    assert (turn.user_id, turn.guest_id, turn.scope_mode, turn.household_id) == (world.advisor_b.id, None, "household", world.hh_b)
    assert turn.allowed_fingerprint


def test_same_user_same_scope_replays_history(client, session_factory, db_session, world):
    _ask(client, session_factory, db_session, world.advisor_b, "s-hist", "first-question-marker")
    response, model = _ask(client, session_factory, db_session, world.advisor_b, "s-hist", "second")
    assert response.status_code == 200
    assert "first-question-marker" in model.prompts[0]


def test_switching_household_in_the_same_session_is_refused(client, session_factory, db_session, world):
    db_session.add(UserHousehold(user_id=world.advisor_a.id, household_id=world.hh_b))
    db_session.commit()
    first, _ = _ask(client, session_factory, db_session, world.advisor_a, "s-switch", "first-question-marker", household_id=world.hh_a)
    assert first.status_code == 200
    switched, model = _ask(client, session_factory, db_session, world.advisor_a, "s-switch", household_id=world.hh_b)
    assert switched.status_code == 409 and "session-binding-mismatch" in switched.text
    assert model.prompts == []
    for secret in (str(world.hh_a), str(world.hh_b), "Tremblay", "Okafor"):
        assert secret not in switched.text
    fresh, model = _ask(client, session_factory, db_session, world.advisor_a, "s-switch-new", household_id=world.hh_b)
    assert fresh.status_code == 200
    assert "first-question-marker" not in "\n".join(model.prompts)


@pytest.mark.usefixtures("no_token_allowed")
@pytest.mark.parametrize("intruder", ["advisor_b", None])
def test_nobody_else_can_continue_a_signed_in_users_session(client, session_factory, db_session, world, intruder):
    """Including an anonymous caller: a user turn has a null guest_id, as an anonymous turn does."""
    first, _ = _ask(client, session_factory, db_session, world.advisor_a, "s-shared", "first-question-marker")
    assert first.status_code == 200
    user = getattr(world, intruder) if intruder else None
    reused, model = _ask(client, session_factory, db_session, user, "s-shared")
    assert reused.status_code == 409 and "session-binding-mismatch" in reused.text
    assert model.prompts == []


def test_history_is_dropped_once_the_allowed_documents_change(client, session_factory, db_session, world):
    _ask(client, session_factory, db_session, world.advisor_a, "s-fp", "first-question-marker", household_id=world.hh_a)
    documents_dao.place_document(db_session, world.doc_a, DocumentScope.client, world.hh_b, placed_by="test")
    db_session.commit()
    response, model = _ask(client, session_factory, db_session, world.advisor_a, "s-fp", "second", household_id=world.hh_a)
    assert response.status_code == 200
    assert "first-question-marker" not in "\n".join(model.prompts)


@pytest.mark.parametrize("household", [True, False])
def test_a_refusal_reports_its_scope_and_no_searched_documents(client, session_factory, db_session, world, household):
    response, _ = _ask(client, session_factory, db_session, world.advisor_b, f"s-scope-{household}",
                       household_id=world.hh_b if household else None)
    kind, data = _events(response)[-1]
    assert kind == "refused"
    assert data["scope"] == {
        "mode": "household" if household else "wide",
        "household_id": str(world.hh_b) if household else None,
        "household_name": "Okafor" if household else None,
        "searched": [],
    }


def test_an_answer_reports_the_documents_it_cites(client, session_factory, db_session, tenant_id, world):
    embeddings, index = RecordingEmbeddings(), InMemoryVectorIndex()
    version = parsed_version(db_session, tenant_id, key="scope-answer", texts=("Fees are billed quarterly in arrears.",))
    index_version(db_session, version.id, embeddings=embeddings, vector_index=index)
    documents_dao.place_document(db_session, version.document_id, DocumentScope.firm, None, placed_by="test")
    db_session.commit()
    element_id = str(search(db_session, tenant_id=tenant_id, query="quarterly", embeddings=embeddings, vector_index=index,
                            document_ids=[version.document_id])[0].element_id)
    model = ScriptedChatModel(replies=[
        AIMessage(content="", tool_calls=[{"name": "search_contracts", "args": {"query": "quarterly"}, "id": "c1"}]),
        AIMessage(content="done"),
        Answer(text="Fees are billed quarterly in arrears.", citations=[element_id], refused=False),
    ])
    _override(client, _runtime(model, embeddings, index), session_factory)
    response = client.post("/chat", headers=_headers(db_session, world.advisor_b),
                           json={"session_id": "s-answer", "message": "How often?", "household_id": str(world.hh_b)})
    kind, data = _events(response)[-1]
    assert kind == "answer"  # a firm document stays reachable in household mode
    assert data["scope"]["searched"] == [{"document_id": str(version.document_id), "title": "Tremblay IMA"}]


def test_a_clarifying_question_never_names_a_foreign_contract(client, session_factory, db_session, world):
    model = ScriptedChatModel(replies=[
        AIMessage(content="", tool_calls=[{"name": "search_contracts", "args": {"query": "x"}, "id": "c1"}]),
        AIMessage(content="done"),
        Answer(text="", citations=[], refused=False, clarification=True),
    ])
    response, _ = _ask(client, session_factory, db_session, world.advisor_b, "s-clarify", model=model)
    kind, data = _events(response)[-1]
    assert kind == "clarify"
    assert "Okafor contract" in data["text"] and "Tremblay contract" not in data["text"]


def test_unvalidated_notices_skip_documents_outside_the_allowed_set(db_session, tenant_id, world, monkeypatch):
    looked_up: list[uuid.UUID] = []
    monkeypatch.setattr(contracts_dao, "terms_view", lambda session, tenant, document_id, *a, **kw: looked_up.append(document_id))
    service._unvalidated_events(db_session, tenant_id, [str(world.doc_a), str(world.doc_b)], None, [world.doc_b])
    assert looked_up == [world.doc_b]


def test_signed_in_user_can_rate_and_time_their_own_turn(client, session_factory, db_session, world):
    response, _ = _ask(client, session_factory, db_session, world.advisor_a, "s-fb")
    turn_id = _events(response)[-1][1]["turn_id"]
    headers = _headers(db_session, world.advisor_a)
    assert client.post(f"/chat/turns/{turn_id}/feedback", headers=headers, json={"rating": "up"}).status_code == 201
    timing = client.post(f"/chat/turns/{turn_id}/timing", headers=headers, json={"ttfb_ms": 120})
    assert timing.status_code == 200 and timing.json() == {"recorded": True}
    feedback = db_session.scalars(select(ChatFeedback).where(ChatFeedback.turn_id == uuid.UUID(turn_id))).one()
    row = db_session.scalars(select(ChatTurnTiming).where(ChatTurnTiming.turn_id == uuid.UUID(turn_id))).one()
    assert (feedback.user_id, feedback.guest_id) == (row.user_id, row.guest_id) == (world.advisor_a.id, None)


def test_another_users_turn_cannot_be_rated_or_timed(client, session_factory, db_session, world):
    response, _ = _ask(client, session_factory, db_session, world.advisor_a, "s-fb2")
    turn_id = _events(response)[-1][1]["turn_id"]
    headers = _headers(db_session, world.advisor_b)
    assert client.post(f"/chat/turns/{turn_id}/feedback", headers=headers, json={"rating": "up"}).status_code == 404
    assert client.post(f"/chat/turns/{turn_id}/timing", headers=headers, json={"ttfb_ms": 120}).status_code == 404


def test_sign_in_returns_the_users_households(session_factory, db_session, tenant_id, world, monkeypatch):
    monkeypatch.setattr(config, "SESSION_SIGNIN_ENABLED", True)
    with _make_signin_client(session_factory, tenant_id) as signin_client:
        response = signin_client.post("/session", json={"handle": "advisor-b"})
    assert response.status_code == 201
    assert response.json()["households"] == [{"id": str(world.hh_b), "name": "Okafor"}]
