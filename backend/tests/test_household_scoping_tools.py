"""Task 4: every tool call is checked against the caller's role and allowed documents, fresh on each call."""
import json
import uuid

import pytest
from sqlalchemy import select

from app import config
from app.access.models import User
from app.access.types import Principal
from app.assistant import tools as tools_module
from app.assistant.contract_tools import contract_tools
from app.assistant.tools import NoArgs, ToolContext, ToolOutcome, ToolSpec, default_tools, execute
from app.governance.dao import ModelConfig
from app.governance.models import ToolInvocation
from app.retrieval.vector_index import InMemoryVectorIndex
from tests.fakes import RecordingEmbeddings
from tests.test_household_scoping_leaks import make_leak_world

SPECS = {s.name: s for s in [*default_tools(), *contract_tools()]}


@pytest.fixture(autouse=True)
def _demo_off(monkeypatch):
    monkeypatch.setattr(config, "DEMO_MODE", False)


@pytest.fixture()
def world(db_session, tenant_id):
    return make_leak_world(db_session, tenant_id)


def _ctx(db_session, tenant_id, user, **kwargs):
    principal = Principal(kind="user", tenant_id=tenant_id, user_id=user.id, role=user.role)
    return ToolContext(session=db_session, tenant_id=tenant_id, session_id="s", turn_id=uuid.uuid4(),
                       embeddings=RecordingEmbeddings(), vector_index=InMemoryVectorIndex(),
                       model=ModelConfig("fake", "scripted", "p", 0), hmac_key=config.PII_HMAC_KEY,
                       vault_key=config.PII_VAULT_KEY, principal=principal, **kwargs)


def _not_found() -> str:
    return tools_module.NOT_FOUND_CONTENT


def _probe(name: str) -> tuple[ToolSpec, list]:
    """A copy of a registered tool whose body only records that it ran, and with what."""
    calls: list = []
    spec = SPECS[name]

    def run(ctx, args):
        calls.append(args)
        return ToolOutcome("{}")

    return ToolSpec(spec.name, spec.description, spec.args_model, run, operation=spec.operation), calls


def test_every_registered_tool_declares_its_operation():
    expected = {"list_documents": "chat_read_client_docs", "find_documents": "chat_read_client_docs",
                "search_contracts": "chat_read_client_docs", "get_contract_fields": "chat_read_client_docs",
                "compare_contract_to_billing": "propose_fee"}
    assert {name: spec.operation.value for name, spec in SPECS.items()} == expected


def test_a_tool_cannot_be_declared_without_an_operation():
    with pytest.raises(TypeError):
        ToolSpec("x", "x", NoArgs, lambda ctx, args: ToolOutcome("{}"))


def test_a_context_cannot_be_built_without_a_principal(db_session, tenant_id):
    with pytest.raises(TypeError):
        ToolContext(session=db_session, tenant_id=tenant_id, session_id="s", turn_id=uuid.uuid4(),
                    embeddings=RecordingEmbeddings(), vector_index=InMemoryVectorIndex(),
                    model=ModelConfig("fake", "scripted", "p", 0), hmac_key="k", vault_key="k")


def test_foreign_document_is_indistinguishable_from_a_missing_one(db_session, tenant_id, world):
    ctx = _ctx(db_session, tenant_id, world.advisor_b)
    spec = SPECS["get_contract_fields"]
    foreign = execute(spec, ctx, {"document_id": str(world.doc_a)})
    missing = execute(spec, ctx, {"document_id": str(uuid.uuid4())})
    assert foreign.content == missing.content == _not_found()
    assert not foreign.citations and not foreign.sources


def test_own_document_reaches_the_tool_body(db_session, tenant_id, world):
    spec, calls = _probe("get_contract_fields")
    execute(spec, _ctx(db_session, tenant_id, world.advisor_b), {"document_id": str(world.doc_b)})
    assert [c.document_id for c in calls] == [world.doc_b]


@pytest.mark.parametrize("supplied, expected", [(["a", "b"], ["b"]), (["a"], []), ([], [])])
def test_model_supplied_document_ids_are_intersected(db_session, tenant_id, world, supplied, expected):
    ids = {"a": world.doc_a, "b": world.doc_b}
    spec, calls = _probe("search_contracts")
    execute(spec, _ctx(db_session, tenant_id, world.advisor_b), {"query": "fees", "document_ids": [str(ids[x]) for x in supplied]})
    assert [c.document_ids for c in calls] == [[ids[x] for x in expected]]


@pytest.mark.parametrize("supplied", [[], ["a"]])
def test_search_never_widens_when_nothing_supplied_is_allowed(db_session, tenant_id, world, monkeypatch, supplied):
    seen: list = []
    monkeypatch.setattr(tools_module, "search", lambda *a, **kw: seen.append(kw["document_ids"]) or [])
    execute(SPECS["search_contracts"], _ctx(db_session, tenant_id, world.advisor_b),
            {"query": "fees", "document_ids": [str(world.doc_a) for _ in supplied]})
    assert seen == [[]]


def test_search_without_ids_gets_exactly_the_allowed_set(db_session, tenant_id, world, monkeypatch):
    seen: list = []
    monkeypatch.setattr(tools_module, "search", lambda *a, **kw: seen.append(kw["document_ids"]) or [])
    execute(SPECS["search_contracts"], _ctx(db_session, tenant_id, world.advisor_b), {"query": "fees"})
    assert [set(ids) for ids in seen] == [{world.doc_b, world.doc_firm}]


@pytest.mark.parametrize("who, name, args", [
    ("compliance", "compare_contract_to_billing", "own"),
    ("admin", "list_documents", "none"),
    ("advisor_b", "compare_contract_to_billing", "foreign"),
])
def test_role_or_scope_denial_never_runs_the_tool(db_session, tenant_id, world, who, name, args):
    spec, calls = _probe(name)
    payload = {"own": {"document_id": str(world.doc_b)}, "foreign": {"document_id": str(world.doc_a)}, "none": {}}[args]
    outcome = execute(spec, _ctx(db_session, tenant_id, getattr(world, who)), payload)
    assert outcome.content == _not_found()
    assert calls == []


def test_a_chat_scoped_to_a_foreign_document_is_denied(db_session, tenant_id, world):
    spec, calls = _probe("list_documents")
    outcome = execute(spec, _ctx(db_session, tenant_id, world.advisor_b, document_id=world.doc_a), {})
    assert outcome.content == _not_found() and calls == []


def test_deactivated_user_is_denied_on_the_next_call(db_session, owner_session, tenant_id, world):
    ctx = _ctx(db_session, tenant_id, world.advisor_b)
    spec, calls = _probe("list_documents")
    execute(spec, ctx, {})
    assert len(calls) == 1
    owner_session.get(User, world.advisor_b.id).active = False
    owner_session.commit()
    db_session.rollback()
    db_session.expire_all()
    assert execute(spec, ctx, {}).content == _not_found()
    assert len(calls) == 1


def test_denied_call_is_recorded_without_its_arguments(db_session, tenant_id, world):
    ctx = _ctx(db_session, tenant_id, world.admin)
    execute(SPECS["search_contracts"], ctx, {"query": "secret-probe-text", "document_ids": [str(world.doc_a)]})
    invocation = db_session.scalars(select(ToolInvocation).where(ToolInvocation.tenant_id == tenant_id)).one()
    assert invocation.input == {"turn_id": str(ctx.turn_id), "operation": "chat_read_client_docs", "outcome": "denied"}
    assert not invocation.approval_required


def test_allowed_call_records_its_operation(db_session, tenant_id, world):
    execute(SPECS["list_documents"], _ctx(db_session, tenant_id, world.advisor_b), {})
    invocation = db_session.scalars(select(ToolInvocation).where(ToolInvocation.tenant_id == tenant_id)).one()
    assert invocation.input["operation"] == "chat_read_client_docs"
    assert "outcome" not in invocation.input


def test_list_returns_only_the_allowed_set(db_session, tenant_id, world):
    rows = json.loads(execute(SPECS["list_documents"], _ctx(db_session, tenant_id, world.advisor_b), {}).content)
    assert {r["document_id"] for r in rows} == {str(world.doc_b), str(world.doc_firm)}


def test_list_is_empty_when_the_selected_household_is_foreign(db_session, tenant_id, world):
    ctx = _ctx(db_session, tenant_id, world.advisor_b, selected_household_id=world.hh_a)
    assert json.loads(execute(SPECS["list_documents"], ctx, {}).content) == []


def test_find_never_returns_a_foreign_document(db_session, tenant_id, world):
    ctx = _ctx(db_session, tenant_id, world.advisor_b)
    foreign = json.loads(execute(SPECS["find_documents"], ctx, {"name": "Tremblay contract"}).content)
    own = json.loads(execute(SPECS["find_documents"], ctx, {"name": "Okafor contract"}).content)
    assert str(world.doc_a) not in {m["document_id"] for m in foreign["matches"]}
    assert str(world.doc_b) in {m["document_id"] for m in own["matches"]}
