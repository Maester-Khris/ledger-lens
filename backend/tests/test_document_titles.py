import json
import uuid

from app import config
from app.access.types import Principal
from app.assistant.service import _clarifying_question
from app.assistant.tools import NoArgs, ToolContext, default_tools
from app.documents import dao as documents_dao
from app.governance.dao import ModelConfig
from app.retrieval.vector_index import InMemoryVectorIndex
from tests.fakes import RecordingEmbeddings
from tests.support import make_tenant, record_statements
from tests.test_retrieval_index import parsed_version

LIST_TOOL = next(spec for spec in default_tools() if spec.name == "list_documents")


def _ctx(db_session, tenant_id, document_id=None):
    return ToolContext(session=db_session, tenant_id=tenant_id, session_id="titles", turn_id=uuid.uuid4(),
                       embeddings=RecordingEmbeddings(), vector_index=InMemoryVectorIndex(),
                       model=ModelConfig("fake", "scripted", "p", 0), hmac_key=config.PII_HMAC_KEY,
                       vault_key=config.PII_VAULT_KEY,
                       principal=Principal(kind="anonymous", tenant_id=tenant_id), document_id=document_id)


def _three_documents(db_session, tenant_id) -> list[uuid.UUID]:
    return [parsed_version(db_session, tenant_id, key=f"titles-{n}").document_id for n in range(3)]


def test_document_titles_match_the_full_listing_in_order(db_session, tenant_id):
    _three_documents(db_session, tenant_id)
    titles = documents_dao.document_titles(db_session, tenant_id)
    assert len(titles) == 3
    assert [(t.id, t.document_key, t.title) for t in titles] == [
        (r.document.id, r.document.document_key, r.document.title) for r in documents_dao.list_documents(db_session, tenant_id)]


def test_document_titles_filter_to_the_scoped_document_and_the_tenant(db_session, tenant_id):
    ids = _three_documents(db_session, tenant_id)
    assert [t.id for t in documents_dao.document_titles(db_session, tenant_id, ids[1])] == [ids[1]]
    assert documents_dao.document_titles(db_session, tenant_id, uuid.uuid4()) == []
    assert documents_dao.document_titles(db_session, make_tenant(db_session)) == []


def test_list_documents_tool_returns_ids_keys_and_titles(db_session, tenant_id):
    # The key stays: some contracts are named only there (gate 1: "Nomura Tax-Free Colorado" is in a key, not a title).
    ids = _three_documents(db_session, tenant_id)
    rows = json.loads(LIST_TOOL.run(_ctx(db_session, tenant_id), NoArgs()).content)
    assert rows == [{"document_id": str(t.id), "document_key": t.document_key, "title": t.title}
                    for t in documents_dao.document_titles(db_session, tenant_id)]
    assert [r["document_id"] for r in json.loads(LIST_TOOL.run(_ctx(db_session, tenant_id, ids[0]), NoArgs()).content)] == [str(ids[0])]


def test_list_documents_tool_statement_count_does_not_grow_with_documents(db_session, tenant_id):
    """No N+1: the scope check costs a few statements, but the same few for 3 documents as for 6."""
    def count() -> int:
        return len(record_statements(db_session, lambda: LIST_TOOL.run(_ctx(db_session, tenant_id), NoArgs()))[1])

    _three_documents(db_session, tenant_id)
    with_three = count()
    for n in range(3, 6):
        parsed_version(db_session, tenant_id, key=f"titles-{n}")
    assert count() == with_three <= 4


def test_clarifying_question_reads_titles_in_one_statement(db_session, tenant_id):
    ids = _three_documents(db_session, tenant_id)
    _, statements = record_statements(db_session, lambda: _clarifying_question(db_session, tenant_id, None, ids))
    assert len(statements) == 1
    assert _clarifying_question(db_session, tenant_id, ids[0], ids) == "I need a little more to go on. What would you like to know about Tremblay IMA?"
