import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import BigInteger, Boolean, ForeignKey, Numeric, Text, TIMESTAMP, func
from sqlalchemy import Enum as SAEnum
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.demo import GUEST_DECIDED_BY
from app.governance.types import ToolDecision
from app.ledger.models import Base


class ToolInvocation(Base):
    __tablename__ = "tool_invocations"
    __mapper_args__ = {"eager_defaults": True}

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=func.gen_random_uuid())
    tenant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("tenants.id"), nullable=False)
    session_id: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), nullable=False, server_default=func.now())
    tool_name: Mapped[str] = mapped_column(Text, nullable=False)
    tool_version: Mapped[str] = mapped_column(Text, nullable=False)
    model_provider: Mapped[str] = mapped_column(Text, nullable=False)
    model_id: Mapped[str] = mapped_column(Text, nullable=False)
    prompt_version: Mapped[str] = mapped_column(Text, nullable=False)
    temperature: Mapped[Decimal] = mapped_column(Numeric(3, 2), nullable=False)
    input: Mapped[dict] = mapped_column(JSONB, nullable=False)
    input_hash: Mapped[str] = mapped_column(Text, nullable=False)
    result_amount_minor: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    result_currency: Mapped[str | None] = mapped_column(Text, ForeignKey("currencies.code"), nullable=True)
    citation: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True), nullable=True)
    proposed_entries: Mapped[list | None] = mapped_column(JSONB(none_as_null=True), nullable=True)
    approval_required: Mapped[bool] = mapped_column(Boolean, nullable=False)


class ToolInvocationDecision(Base):
    __tablename__ = "tool_invocation_decisions"
    __mapper_args__ = {"eager_defaults": True}

    invocation_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    approval_required: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    decision: Mapped[ToolDecision] = mapped_column(SAEnum(ToolDecision, name="tool_decision", native_enum=True), nullable=False)
    decided_by: Mapped[str] = mapped_column(Text, nullable=False)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    decided_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), nullable=False, server_default=func.now())
    posting_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("postings.id"), nullable=True)

    @property
    def recorded(self) -> bool:
        """A real decision: an approval wrote a posting."""
        return True


class ToolFirstApproval(Base):
    """The first of the two approvals an over-threshold proposal needs. Nothing is posted until the decision row."""

    __tablename__ = "tool_invocation_first_approvals"
    __mapper_args__ = {"eager_defaults": True}

    invocation_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    approval_required: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    approved_by: Mapped[str] = mapped_column(Text, nullable=False)
    approved_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), nullable=False, server_default=func.now())


class GuestToolDecision(Base):
    """A demo guest's decision on a proposal (spec P2+P9): checked by the ledger, never posted, private to that guest."""

    __tablename__ = "guest_tool_decisions"
    __mapper_args__ = {"eager_defaults": True}

    guest_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    invocation_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    approval_required: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    decision: Mapped[ToolDecision] = mapped_column(SAEnum(ToolDecision, name="tool_decision", native_enum=True), nullable=False)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    decided_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), nullable=False, server_default=func.now())

    @property
    def decided_by(self) -> str:
        return GUEST_DECIDED_BY

    @property
    def posting_id(self) -> None:
        """Nothing is ever posted for a demo guest."""
        return None

    @property
    def recorded(self) -> bool:
        return False

class PostingProposal(Base):
    """A manual posting or reversal over the threshold, held until a different billing_ops user approves it (N29)."""

    __tablename__ = "posting_proposals"
    __mapper_args__ = {"eager_defaults": True}

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=func.gen_random_uuid())
    tenant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("tenants.id"), nullable=False)
    kind: Mapped[str] = mapped_column(Text, nullable=False)
    idempotency_key: Mapped[str] = mapped_column(Text, nullable=False)
    payload: Mapped[dict] = mapped_column(JSONB, nullable=False)
    amount_minor: Mapped[int] = mapped_column(BigInteger, nullable=False)
    proposed_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), nullable=False, server_default=func.now())


class PostingProposalDecision(Base):
    __tablename__ = "posting_proposal_decisions"
    __mapper_args__ = {"eager_defaults": True}

    proposal_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("posting_proposals.id"), primary_key=True)
    decision: Mapped[str] = mapped_column(Text, nullable=False)
    decided_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    decided_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), nullable=False, server_default=func.now())
    posting_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("postings.id"), nullable=True)
