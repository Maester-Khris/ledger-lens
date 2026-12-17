import json
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from app.ledger.dao import EntryInput

from langchain_core.embeddings import Embeddings
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy.orm import Session

from app import config
from app.access import dao as access_dao
from app.access.matrix import level
from app.access.types import Level, Operation, Principal
from app.documents import dao as documents_dao
from app.governance.dao import InvocationRecord, ModelConfig, record_invocation
from app.retrieval.search import Evidence, search
from app.retrieval.vector_index import VectorIndex


RESULT_KEY = "@result"  # placeholder a tool uses for its own result; execute() swaps in the invocation id
NOT_FOUND_CONTENT = json.dumps({"error": "Document not found."})


@dataclass
class ToolContext:
    session: Session | None  # set per tool call by the graph (graph.run_tools); a test may pass one shared session
    tenant_id: uuid.UUID
    session_id: str
    turn_id: uuid.UUID
    embeddings: Embeddings
    vector_index: VectorIndex
    model: ModelConfig
    hmac_key: str
    vault_key: str
    principal: Principal
    document_id: uuid.UUID | None = None  # set = the chat is scoped to this document
    document_title: str | None = None  # the scoped document's title, named to the model in a scoped chat (spec T3)
    overlay_guest: uuid.UUID | None = None  # public demo: this guest's own decisions apply (spec P2+P9)
    question: str | None = None  # the guest's tokenised question for this turn; search scores passages against it too
    selected_household_id: uuid.UUID | None = None  # the household the chat is scoped to
    household_name: str | None = None


@dataclass(frozen=True)
class ToolOutcome:
    content: str  # JSON the model reads
    sources: dict[str, str] = field(default_factory=dict)  # citable id -> text the verifier checks numbers against
    citations: dict[str, dict] = field(default_factory=dict)  # citable id -> payload the client renders
    unvalidated_document_id: uuid.UUID | None = None  # this document has fields the agent may not use
    system_notice: str | None = None  # a fixed, non-generated reason (e.g. not comparable with billing)
    result_amount_minor: int | None = None
    result_currency: str | None = None
    proposed_entries: tuple[EntryInput, ...] | None = None  # present = critical: a human must approve (governance)
    # Text the model sees beyond `sources`: not citable and not used to verify numbers, but its PII may be revealed.
    visible: tuple[str, ...] = ()


@dataclass(frozen=True)
class ToolSpec:
    name: str
    description: str
    args_model: type[BaseModel]
    run: Callable[[ToolContext, BaseModel], ToolOutcome]
    operation: Operation
    version: str = "v1"

    def schema(self) -> dict:
        return {"type": "function", "function": {
            "name": self.name, "description": self.description, "parameters": self.args_model.model_json_schema(),
        }}


def evidence_citation(evidence: Evidence) -> dict:
    return {
        "kind": "element", "document_id": str(evidence.document_id), "document_title": evidence.document_title,
        "version": evidence.version, "page": evidence.page_start, "page_end": evidence.page_end,
        "section": " › ".join(evidence.section_path), "quote": evidence.text,
        "file_url": f"/documents/{evidence.document_id}/versions/{evidence.version}/file#page={evidence.page_start}",
    }


class NoArgs(BaseModel):
    pass


class FindArgs(BaseModel):
    name: str = Field(min_length=1, max_length=200, description="The contract's name as the user wrote it (fund, client or adviser name)")


class SearchArgs(BaseModel):
    query: str = Field(min_length=1, max_length=500, description="What to look for in the contracts")
    document_ids: list[uuid.UUID] | None = Field(default=None, description="Limit to these documents")


def _list_documents(ctx: ToolContext, _args: BaseModel) -> ToolOutcome:
    allowed = documents_dao.allowed_document_ids(
        ctx.session, ctx.tenant_id, ctx.principal, household_id=ctx.selected_household_id,
    )
    rows = documents_dao.document_titles(ctx.session, ctx.tenant_id, ctx.document_id, allowed_ids=allowed)
    return ToolOutcome(json.dumps([
        # The key stays: some contracts are named only there, not in their title (gate 1, batch-a-r1).
        {"document_id": str(r.id), "document_key": r.document_key, "title": r.title} for r in rows
    ]))


def _find_documents(ctx: ToolContext, args: BaseModel) -> ToolOutcome:
    assert isinstance(args, FindArgs)
    allowed = documents_dao.allowed_document_ids(
        ctx.session, ctx.tenant_id, ctx.principal, household_id=ctx.selected_household_id,
    )
    matches = documents_dao.find_documents(
        ctx.session, ctx.tenant_id, args.name, ctx.document_id, allowed_ids=allowed,
    )
    payload: dict[str, object] = {
        "matches": [{"document_id": str(r.id), "document_key": r.document_key, "title": r.title} for r in matches]
    }
    if not matches:
        payload["hint"] = "No contract matched that name. Try other words from its name, or search the topic with search_contracts."
    return ToolOutcome(json.dumps(payload))


def _search_contracts(ctx: ToolContext, args: BaseModel) -> ToolOutcome:
    assert isinstance(args, SearchArgs)
    # Fail-closed retrieval: the model's args.document_ids and ctx.document_id are
    # intersected with the principal's allowed set; nothing escapes the caller's visibility.
    allowed = documents_dao.allowed_document_ids(
        ctx.session, ctx.tenant_id, ctx.principal, household_id=ctx.selected_household_id,
    )
    wanted = [ctx.document_id] if ctx.document_id is not None else args.document_ids
    effective = allowed if wanted is None else [d for d in wanted if d in set(allowed)]
    hits = search(ctx.session, tenant_id=ctx.tenant_id, query=args.query, embeddings=ctx.embeddings,
                  vector_index=ctx.vector_index, document_ids=effective,
                  question=ctx.question, k=config.SEARCH_TOP_K)
    sections: dict[str, dict[str, str]] = {}
    sec_refs: dict[tuple[uuid.UUID, tuple[str, ...]], str] = {}
    formatted_hits: list[dict[str, object]] = []
    # each section's text once; hits point to it (spec T1)
    for h in hits:
        key = (h.version_id, h.section_path)
        if key not in sec_refs:
            ref = f"S{len(sections) + 1}"
            sec_refs[key] = ref
            sections[ref] = {
                "document": h.document_title,
                "section": " › ".join(h.section_path),
                "text": h.context,
            }
        formatted_hits.append({
            "id": str(h.element_id),
            "section": sec_refs[key],
            "page": h.page_start,
            "text": h.text,
        })
    payload = {"sections": sections, "hits": formatted_hits}
    return ToolOutcome(
        json.dumps(payload),
        sources={str(h.element_id): h.text for h in hits},
        citations={str(h.element_id): evidence_citation(h) for h in hits},
        visible=tuple(section["text"] for section in sections.values()),
    )


def default_tools() -> list[ToolSpec]:
    return [
        ToolSpec("list_documents", "List every indexed contract with its document_id. Use only to show what contracts exist; to find one by name, use find_documents.", NoArgs, _list_documents, Operation.chat_read_client_docs),
        ToolSpec("find_documents", "Find indexed contracts by name (title or document key). Returns up to 5 matches with their document_id.", FindArgs, _find_documents, Operation.chat_read_client_docs),
        ToolSpec("search_contracts", "Search contract text. Returns clauses with ids you can cite.", SearchArgs, _search_contracts, Operation.chat_read_client_docs),
    ]


def _deny_invocation(spec: ToolSpec, ctx: ToolContext) -> ToolOutcome:
    record_invocation(ctx.session, InvocationRecord(
        tenant_id=ctx.tenant_id, session_id=ctx.session_id, tool_name=spec.name, tool_version=spec.version,
        model=ctx.model, input={
            "turn_id": str(ctx.turn_id),
            "operation": spec.operation.value,
            "outcome": "denied",
        },
    ))
    return ToolOutcome(NOT_FOUND_CONTENT)


def execute(spec: ToolSpec, ctx: ToolContext, args: dict) -> ToolOutcome:
    """Validate, tokenise every string argument (a model may echo a client's name), enforce role/scope, run, and log the call."""
    try:
        raw = spec.args_model.model_validate(args).model_dump()
    except ValidationError as exc:  # model output is untrusted: hand the error back so it can correct the call
        problems = "; ".join(f"{'.'.join(map(str, e['loc']))}: {e['msg']}" for e in exc.errors())
        return ToolOutcome(json.dumps({"error": f"invalid arguments ({problems})"}))
    tokenised = {
        key: documents_dao.tokenize_known_values(ctx.session, ctx.tenant_id, value, ctx.hmac_key, ctx.vault_key) if isinstance(value, str) else value
        for key, value in raw.items()
    }
    parsed = spec.args_model.model_validate(tokenised)

    fresh = access_dao.fresh_principal(ctx.session, ctx.principal)
    if fresh is None or fresh.tenant_id != ctx.tenant_id:
        return _deny_invocation(spec, ctx)
    if fresh.kind == "user" and (fresh.role is None or level(fresh.role, spec.operation) is Level.none):
        return _deny_invocation(spec, ctx)
    allowed = set(documents_dao.allowed_document_ids(
        ctx.session, ctx.tenant_id, fresh, household_id=ctx.selected_household_id,
    ))
    if ctx.document_id is not None and ctx.document_id not in allowed:
        return _deny_invocation(spec, ctx)
    doc_arg = getattr(parsed, "document_id", None)
    if doc_arg is not None and doc_arg not in allowed:
        return _deny_invocation(spec, ctx)
    if getattr(parsed, "document_ids", None) is not None:
        parsed = parsed.model_copy(update={"document_ids": [d for d in parsed.document_ids if d in allowed]})

    outcome = spec.run(ctx, parsed)
    invocation = record_invocation(ctx.session, InvocationRecord(
        tenant_id=ctx.tenant_id, session_id=ctx.session_id, tool_name=spec.name, tool_version=spec.version,
        model=ctx.model, input={
            "turn_id": str(ctx.turn_id),
            "operation": spec.operation.value,
            # public demo: whose chat produced this proposal (spec P2+P9); absent outside the demo
            **({"guest_id": str(ctx.overlay_guest)} if ctx.overlay_guest is not None else {}),
            **parsed.model_dump(mode="json"),
            # the proposer, for maker-checker; last, so no tool argument can replace it
            **({"user_id": str(fresh.user_id)} if fresh.kind == "user" else {}),
        },
        result_amount_minor=outcome.result_amount_minor, result_currency=outcome.result_currency,
        citation={"ids": sorted(k for k in outcome.citations if k != RESULT_KEY)} if outcome.citations else None,
        proposed_entries=outcome.proposed_entries,
    ))
    invocation_id = str(invocation.id)
    return ToolOutcome(
        outcome.content.replace(RESULT_KEY, invocation_id),
        sources={(invocation_id if k == RESULT_KEY else k): v for k, v in outcome.sources.items()},
        citations={(invocation_id if k == RESULT_KEY else k): v | ({"invocation_id": invocation_id} if k == RESULT_KEY else {})
                   for k, v in outcome.citations.items()},
        unvalidated_document_id=outcome.unvalidated_document_id, visible=outcome.visible,
        system_notice=outcome.system_notice,
        result_amount_minor=outcome.result_amount_minor, result_currency=outcome.result_currency,
        proposed_entries=outcome.proposed_entries,
    )

def scope_violation(ctx: ToolContext, document_id: uuid.UUID) -> ToolOutcome | None:
    """A scoped chat may only touch its own document; the model can't widen the scope."""
    if ctx.document_id is None or document_id == ctx.document_id:
        return None
    scoped = documents_dao.find_document(ctx.session, ctx.tenant_id, ctx.document_id)
    title = scoped.title if scoped is not None else str(ctx.document_id)
    return ToolOutcome(json.dumps({"error": f"This chat is scoped to {title}."}))