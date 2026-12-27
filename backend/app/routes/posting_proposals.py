import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.access import dao as access_dao
from app.access import guard
from app.access.types import Operation, Principal
from app.deps import get_scoped_principal, get_session, get_tenant_id
from app.governance.dao import decide_proposal, list_proposals
from app.governance.types import ToolDecision
from app.reporting.dashboard import invalidate_dashboard_stats

router = APIRouter(prefix="/posting-proposals", tags=["postings"])  # not mounted in the public demo (DEMO_MODE)

SessionDep = Annotated[Session, Depends(get_session)]
TenantDep = Annotated[uuid.UUID, Depends(get_tenant_id)]


class ProposalOut(BaseModel):
    id: uuid.UUID
    kind: Literal["posting", "reversal"]
    amount_minor: int
    proposed_by: str
    created_at: datetime
    status: Literal["pending", "approved", "rejected"]
    decided_by: str | None
    decided_at: datetime | None
    reason: str | None
    posting_id: uuid.UUID | None


class DecisionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    decision: ToolDecision
    reason: str | None = Field(default=None, max_length=500)


class DecisionOut(BaseModel):
    proposal_id: uuid.UUID
    decision: str
    decided_by: str
    posting_id: uuid.UUID | None


@router.get("", response_model=list[ProposalOut])
def list_posting_proposals(
    session: SessionDep, tenant_id: TenantDep, principal: Annotated[Principal, Depends(get_scoped_principal)]
) -> list[ProposalOut]:
    guard.require(session, principal, Operation.reverse_posting)  # billing_ops only, like the writes they hold
    return [
        ProposalOut(
            id=p.id, kind=p.kind, amount_minor=p.amount_minor, proposed_by=access_dao.display_name(session, p.proposed_by),
            created_at=p.created_at, status=d.decision if d else "pending",
            decided_by=access_dao.display_name(session, d.decided_by) if d else None,
            decided_at=d.decided_at if d else None, reason=d.reason if d else None, posting_id=d.posting_id if d else None,
        )
        for p, d in list_proposals(session, tenant_id=tenant_id)
    ]


@router.post("/{proposal_id}/decision", status_code=201, response_model=DecisionOut)
def decide_posting_proposal(
    proposal_id: uuid.UUID, body: DecisionIn, session: SessionDep, tenant_id: TenantDep,
    principal: Annotated[Principal, Depends(get_scoped_principal)],
) -> DecisionOut:
    guard.require(session, principal, Operation.reverse_posting)
    decision = decide_proposal(session, tenant_id=tenant_id, proposal_id=proposal_id, decision=body.decision,
                               decider=principal.user_id, reason=body.reason)
    invalidate_dashboard_stats(tenant_id)
    return DecisionOut(proposal_id=proposal_id, decision=decision.decision,
                       decided_by=access_dao.display_name(session, decision.decided_by), posting_id=decision.posting_id)
