import json
import uuid
from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy.orm import Session, sessionmaker
from starlette.types import Receive, Scope, Send

from app import config
from app.access import rls
from app.access.types import Principal
from app.assistant.admission import Slot
from app.assistant.feedback import MAX_COMMENT_LENGTH, FeedbackInput, record_feedback
from app.assistant.models import FeedbackRating
from app.assistant.service import AssistantRuntime, authorize_turn, run_turn
from app.assistant.timing import TimingInput, record_timing
from app.deps import get_guest_id, get_overlay_guest, get_principal, get_scoped_principal, get_session, get_tenant_id, limit_chat, take_turn_slot
from app.errors import GuestRequired
from app.ledger.db import SessionLocal

router = APIRouter(prefix="/chat", tags=["assistant"])


def get_assistant_runtime() -> AssistantRuntime:
    from app.assistant.runtime import get_runtime  # imported lazily: tests never build real clients
    return get_runtime()


def get_session_factory() -> sessionmaker:
    return SessionLocal


class ChatIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    session_id: str = Field(min_length=1, max_length=100)
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]
    document_id: uuid.UUID | None = None
    household_id: uuid.UUID | None = None


class _TurnStream(StreamingResponse):
    """Holds the turn slot until the streamed turn ends however it ends (finished, failed, client gone). A finally in
    the generator is not enough: on the ASGI 2.4 path, which newer Starlette takes under uvicorn, a disconnect makes
    send raise, the generator is left unclosed, and a background task never runs."""

    def __init__(self, content: AsyncIterator[str], slot: Slot, **kwargs: object) -> None:
        super().__init__(content, **kwargs)  # type: ignore[arg-type]
        self.slot = slot
        slot.handed_off = True

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        try:
            await super().__call__(scope, receive, send)
        finally:
            self.slot.release()


@router.post("", dependencies=[Depends(take_turn_slot), Depends(limit_chat)])
async def chat(
    body: ChatIn,
    slot: Annotated[Slot, Depends(take_turn_slot)],
    session: Annotated[Session, Depends(get_session)],
    tenant_id: Annotated[uuid.UUID, Depends(get_tenant_id)],
    guest_id: Annotated[uuid.UUID | None, Depends(get_guest_id)],
    overlay_guest: Annotated[uuid.UUID | None, Depends(get_overlay_guest)],
    runtime: Annotated[AssistantRuntime, Depends(get_assistant_runtime)],
    session_factory: Annotated[sessionmaker, Depends(get_session_factory)],
    principal: Annotated[Principal, Depends(get_scoped_principal)],
) -> StreamingResponse:
    ctx = rls.current_context(session)
    turn_factory = rls.bound_factory(session_factory, ctx)
    with turn_factory() as auth_session:
        authorize_turn(auth_session, tenant_id, principal, guest_id, body.session_id, body.household_id, body.document_id)

    async def stream() -> AsyncIterator[str]:
        async for event in run_turn(session_factory=turn_factory, runtime=runtime, tenant_id=tenant_id,
                                    session_id=body.session_id, message=body.message,
                                    hmac_key=config.require("PII_HMAC_KEY"), vault_key=config.require("PII_VAULT_KEY"),
                                    principal=principal, household_id=body.household_id,
                                    guest_id=guest_id, document_id=body.document_id, overlay_guest=overlay_guest):
            yield f"event: {event.type}\ndata: {json.dumps(event.data)}\n\n"

    return _TurnStream(stream(), slot=slot, media_type="text/event-stream", headers={"Cache-Control": "no-cache"})


class FeedbackIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    rating: FeedbackRating
    comment: Annotated[str, StringConstraints(max_length=MAX_COMMENT_LENGTH)] | None = None


class FeedbackOut(BaseModel):
    id: uuid.UUID


@router.post("/turns/{turn_id}/feedback", status_code=201, response_model=FeedbackOut)
def give_feedback(
    turn_id: uuid.UUID,
    body: FeedbackIn,
    session: Annotated[Session, Depends(get_session)],
    tenant_id: Annotated[uuid.UUID, Depends(get_tenant_id)],
    guest_id: Annotated[uuid.UUID | None, Depends(get_guest_id)],
    principal: Annotated[Principal, Depends(get_principal)],
) -> FeedbackOut:
    if principal.kind == "user":
        guest_id = None
    elif guest_id is None:
        raise GuestRequired("Send the X-Guest-Id of a known guest (POST /guests) to give feedback.")
    feedback = FeedbackInput(tenant_id=tenant_id, guest_id=guest_id, user_id=principal.user_id, turn_id=turn_id,
                             rating=body.rating, comment=body.comment)
    return FeedbackOut(id=record_feedback(session, feedback, config.require("PII_HMAC_KEY"), config.require("PII_VAULT_KEY")))


class TimingIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ttfb_ms: Annotated[int, Field(ge=0, le=60000)]


class TimingOut(BaseModel):
    recorded: bool


@router.post("/turns/{turn_id}/timing", response_model=TimingOut)
def give_timing(
    turn_id: uuid.UUID,
    body: TimingIn,
    session: Annotated[Session, Depends(get_session)],
    tenant_id: Annotated[uuid.UUID, Depends(get_tenant_id)],
    guest_id: Annotated[uuid.UUID | None, Depends(get_guest_id)],
    principal: Annotated[Principal, Depends(get_principal)],
) -> TimingOut:
    if principal.kind == "user":
        guest_id = None
    elif guest_id is None:
        raise GuestRequired("Send the X-Guest-Id of a known guest (POST /guests) to report timing.")
    recorded = record_timing(session, TimingInput(tenant_id=tenant_id, guest_id=guest_id, user_id=principal.user_id,
                                                  turn_id=turn_id, ttfb_ms=body.ttfb_ms))
    return TimingOut(recorded=recorded)
