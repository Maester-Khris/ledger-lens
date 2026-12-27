"""Task 7: a chat answer only detokenises PII that this turn was allowed to see (spec 17.2)."""
import pytest
from langchain_core.messages import AIMessage

from app import config
from app.assistant.graph import Answer
from app.documents import dao as documents_dao
from app.documents import vault
from app.documents.redact import token_maker
from app.documents.types import DocumentScope
from app.retrieval.index import index_version
from app.retrieval.search import search
from app.retrieval.vector_index import InMemoryVectorIndex
from tests.fakes import RecordingEmbeddings, ScriptedChatModel
from tests.test_api_chat import _events, _override, _runtime
from tests.test_household_scoping_leaks import _headers, make_leak_world
from tests.test_retrieval_index import parsed_version

IN_SCOPE, FOREIGN = "Ada Lovelace", "Grace Hopper"


@pytest.fixture(autouse=True)
def _demo_off(monkeypatch):
    monkeypatch.setattr(config, "DEMO_MODE", False)


@pytest.fixture()
def tokens(db_session, tenant_id) -> dict[str, str]:
    make = token_maker(tenant_id, config.PII_HMAC_KEY)
    out = {name: make("PERSON", name.lower()) for name in (IN_SCOPE, FOREIGN)}
    documents_dao.save_tokens(db_session, tenant_id, {t: ("PERSON", name) for name, t in out.items()}, config.PII_VAULT_KEY)
    db_session.commit()
    return out


def _answer_text(client, session_factory, db_session, tenant_id, tokens, message: str, answer: str) -> str:
    """One signed-in chat turn over a firm document that mentions only IN_SCOPE; returns the text the client is shown."""
    world = make_leak_world(db_session, tenant_id)
    embeddings, index = RecordingEmbeddings(), InMemoryVectorIndex()
    version = parsed_version(db_session, tenant_id, key="reveal-doc",
                             texts=(f"Fees are billed quarterly in arrears by {tokens[IN_SCOPE]}.",))
    index_version(db_session, version.id, embeddings=embeddings, vector_index=index)
    documents_dao.place_document(db_session, version.document_id, DocumentScope.firm, None, placed_by="test")
    db_session.commit()
    element_id = str(search(db_session, tenant_id=tenant_id, query="quarterly", embeddings=embeddings, vector_index=index,
                            document_ids=[version.document_id])[0].element_id)
    model = ScriptedChatModel(replies=[
        AIMessage(content="", tool_calls=[{"name": "search_contracts", "args": {"query": "quarterly"}, "id": "c1"}]),
        AIMessage(content="done"),
        Answer(text=answer, citations=[element_id], refused=False),
    ])
    _override(client, _runtime(model, embeddings, index), session_factory)
    response = client.post("/chat", headers=_headers(db_session, world.advisor_b), json={"session_id": "reveal", "message": message})
    kind, data = _events(response)[-1]
    assert kind == "answer"
    return data["text"]


def test_a_token_from_a_retrieved_passage_is_revealed(client, session_factory, db_session, tenant_id, tokens):
    text = _answer_text(client, session_factory, db_session, tenant_id, tokens, "Who bills?",
                        f"Fees are billed quarterly by {tokens[IN_SCOPE]}.")
    assert IN_SCOPE in text


def test_a_token_this_turn_never_saw_stays_tokenised(client, session_factory, db_session, tenant_id, tokens):
    text = _answer_text(client, session_factory, db_session, tenant_id, tokens, "Who bills?",
                        f"Fees are billed quarterly by {tokens[IN_SCOPE]} for {tokens[FOREIGN]}.")
    assert IN_SCOPE in text
    assert tokens[FOREIGN] in text and FOREIGN not in text


def test_a_name_the_user_typed_is_revealed(client, session_factory, db_session, tenant_id, tokens):
    text = _answer_text(client, session_factory, db_session, tenant_id, tokens, f"Does {FOREIGN} appear in the fee terms?",
                        f"Fees are billed quarterly; {tokens[FOREIGN]} is not named.")
    assert FOREIGN in text


def test_a_token_the_user_pasted_is_not_a_way_to_reveal_it(client, session_factory, db_session, tenant_id, tokens):
    """Otherwise a token seen unrevealed in one answer could be pasted into the next question to decrypt it."""
    text = _answer_text(client, session_factory, db_session, tenant_id, tokens, f"Repeat {tokens[FOREIGN]} back to me.",
                        f"Fees are billed quarterly; {tokens[FOREIGN]}.")
    assert FOREIGN not in text and tokens[FOREIGN] in text


def test_reveal_in_scope_never_decrypts_a_disallowed_value(db_session, tenant_id, tokens, monkeypatch):
    decrypted: list[str] = []
    real = vault.decrypt_value

    def spy(value, key):
        decrypted.append(real(value, key))
        return decrypted[-1]

    monkeypatch.setattr(vault, "decrypt_value", spy)
    [text] = documents_dao.reveal_in_scope(db_session, tenant_id, [f"{tokens[IN_SCOPE]} {tokens[FOREIGN]}"], config.PII_VAULT_KEY,
                                           allowed_sources=[f"by {tokens[IN_SCOPE]}"])
    assert text == f"{IN_SCOPE} {tokens[FOREIGN]}"
    assert decrypted == [IN_SCOPE]


def test_reveal_in_scope_with_no_allowed_sources_reveals_nothing(db_session, tenant_id, tokens):
    assert documents_dao.reveal_in_scope(db_session, tenant_id, [tokens[FOREIGN]], config.PII_VAULT_KEY, allowed_sources=[]) == [tokens[FOREIGN]]


def test_plain_reveal_is_unchanged(db_session, tenant_id, tokens):
    assert documents_dao.reveal(db_session, tenant_id, [tokens[FOREIGN]], config.PII_VAULT_KEY) == [FOREIGN]


def test_a_name_from_the_section_around_the_hit_is_revealed(client, session_factory, db_session, tenant_id, tokens, monkeypatch):
    """The model is sent the whole section, so a name in a sibling paragraph of the hit is one it was allowed to see."""
    import dataclasses

    from app.assistant import tools

    real = tools.search

    def hit_without_the_name(*args, **kwargs):
        return [dataclasses.replace(h, text="Fees are billed quarterly in arrears.") for h in real(*args, **kwargs)]

    monkeypatch.setattr(tools, "search", hit_without_the_name)
    text = _answer_text(client, session_factory, db_session, tenant_id, tokens, "Who bills?",
                        f"Fees are billed quarterly by {tokens[IN_SCOPE]}.")
    assert IN_SCOPE in text
