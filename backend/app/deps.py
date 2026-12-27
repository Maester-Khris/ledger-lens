from datetime import datetime, timezone
import logging
import math
import uuid
from collections.abc import AsyncIterator, Iterator
from typing import Annotated

from fastapi import Depends, Header, Request
from sqlalchemy.orm import Session

from app import config
from app.access import dao as access_dao
from app.access import rls
from app.access.types import Principal
from app.assistant import admission
from app.assistant import dao as assistant_dao
from app.assistant.admission import Slot
from app.errors import AssistantBusy, GuestRequired, RateLimited, Unauthorized
from app.ledger.db import SessionLocal
from app.ledger.types import DEMO_TENANT_ID
from app.rate_limit import RedisWindowLimiter, SlidingWindowLimiter, admit

logger = logging.getLogger(__name__)

# ponytail: no authentication yet; the acting user is fixed. Replace with the authenticated principal.
DECIDED_BY = "demo_user"


def get_session() -> Iterator[Session]:
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


def get_tenant_id() -> uuid.UUID:
    # ponytail: single fixed demo tenant until authentication exists; resolve it from the principal then.
    return DEMO_TENANT_ID

def parse_guest_header(value: str | None) -> uuid.UUID | None:
    try:
        return uuid.UUID(value) if value else None
    except ValueError:
        return None


def get_guest_id(
    session: Annotated[Session, Depends(get_session)],
    tenant_id: Annotated[uuid.UUID, Depends(get_tenant_id)],
    x_guest_id: Annotated[str | None, Header()] = None,
) -> uuid.UUID | None:
    """Attribution only: a missing, malformed or unknown id resolves to None, never an error."""
    guest_id = parse_guest_header(x_guest_id)
    return None if guest_id is None else assistant_dao.touch_guest(session, tenant_id, guest_id)


def _bearer_token(authorization: str) -> str:
    scheme, _, token = authorization.strip().partition(" ")
    token = token.strip()
    if scheme.lower() != "bearer" or not token:
        raise Unauthorized("Authorization header must be a Bearer token.")
    return token


def get_principal(
    session: Annotated[Session, Depends(get_session)],
    tenant_id: Annotated[uuid.UUID, Depends(get_tenant_id)],
    authorization: Annotated[str | None, Header()] = None,
    guest_id: Annotated[uuid.UUID | None, Depends(get_guest_id)] = None,
) -> Principal:
    """Resolve Authorization Bearer token, guest header, or anonymous fallback into a Principal."""
    if authorization is None:
        if guest_id is not None:
            principal = Principal(kind="guest", tenant_id=tenant_id, guest_id=guest_id)
        else:
            principal = Principal(kind="anonymous", tenant_id=tenant_id)
    else:
        token = _bearer_token(authorization)
        resolved = access_dao.resolve_token(session, token, datetime.now(timezone.utc))
        if resolved is None or resolved.tenant_id != tenant_id:
            raise Unauthorized("Sign-in required or invalid.")
        principal = resolved
    rls.bind(session, rls.context_for(session, principal))
    return principal


def get_scoped_principal(
    session: Annotated[Session, Depends(get_session)],
    tenant_id: Annotated[uuid.UUID, Depends(get_tenant_id)],
    authorization: Annotated[str | None, Header()] = None,
    guest_id: Annotated[uuid.UUID | None, Depends(get_guest_id)] = None,
) -> Principal:
    """`get_principal` for the household-scoped routes (chat, document reads): without a token there is a caller only in
    the public demo. A presented token must resolve; it is never downgraded to a guest."""
    if authorization is None and not config.DEMO_MODE:
        raise Unauthorized("Sign-in required or invalid.")
    return get_principal(session, tenant_id, authorization, guest_id)


def decided_by(guest_id: uuid.UUID | None) -> str:
    return f"guest:{str(guest_id)[:8]}" if guest_id is not None else DECIDED_BY



def get_overlay_guest(guest_id: Annotated[uuid.UUID | None, Depends(get_guest_id)]) -> uuid.UUID | None:
    """Reads: the guest whose overlay applies in the public demo. None (flag off, or no known guest) = shared view."""
    return guest_id if config.DEMO_MODE else None


def require_overlay_guest(guest_id: Annotated[uuid.UUID | None, Depends(get_guest_id)]) -> uuid.UUID | None:
    """Decision writes: in the public demo a known guest is required. None (flag off) = today's real tables."""
    if not config.DEMO_MODE:
        return None
    if guest_id is None:
        raise GuestRequired("Send the X-Guest-Id of a known guest (POST /guests) to decide in the public demo.")
    return guest_id


def build_chat_limits() -> tuple[RedisWindowLimiter, RedisWindowLimiter] | tuple[SlidingWindowLimiter, SlidingWindowLimiter]:
    """Public demo (P3, N5): one pair of chat windows, per guest and per client IP; in Redis when REDIS_URL is set
    (shared by every worker and replica), else in this process."""
    if config.REDIS_URL:
        # Only a deployment with Redis needs the client.
        import redis

        client = redis.Redis.from_url(
            config.REDIS_URL,
            socket_timeout=config.REDIS_TIMEOUT_SECONDS,
            socket_connect_timeout=config.REDIS_TIMEOUT_SECONDS,
        )
        return (
            RedisWindowLimiter(client, "chat:guest", config.CHAT_LIMIT_PER_GUEST, config.CHAT_LIMIT_WINDOW_SECONDS),
            RedisWindowLimiter(client, "chat:ip", config.CHAT_LIMIT_PER_IP, config.CHAT_LIMIT_WINDOW_SECONDS),
        )
    return (
        SlidingWindowLimiter(config.CHAT_LIMIT_PER_GUEST, config.CHAT_LIMIT_WINDOW_SECONDS),
        SlidingWindowLimiter(config.CHAT_LIMIT_PER_IP, config.CHAT_LIMIT_WINDOW_SECONDS),
    )


chat_limits = build_chat_limits()  # tests replace it


def client_ip(request: Request) -> str:
    """The caller's IP behind Railway's edge proxy: it appends the address it saw as the rightmost X-Forwarded-For
    entry. Entries to its left come from the client and can be forged, so they are never used."""
    forwarded = request.headers.get("x-forwarded-for", "").rsplit(",", 1)[-1].strip()
    return forwarded or (request.client.host if request.client else "unknown")


def limit_chat(request: Request, guest_id: Annotated[uuid.UUID | None, Depends(get_guest_id)]) -> None:
    """Public demo: cap chat turns (each one an LLM call) per guest and per IP. Off outside the demo."""
    if not config.DEMO_MODE:
        return
    by_guest, by_ip = chat_limits
    wait = admit([(by_guest, f"guest:{guest_id}"), (by_ip, f"ip:{client_ip(request)}")])
    if wait > 0:
        raise RateLimited(math.ceil(wait))


async def take_turn_slot() -> AsyncIterator[Slot]:
    """Must be the first dependency of the chat route, because get_guest_id already writes (touch_guest) while
    dependencies resolve, and a refused turn must write nothing and use none of the guest's rate-limit allowance.
    Async on purpose: FastAPI runs a sync generator dependency in its thread pool, so the count would change on a worker
    thread here and on the event loop in _TurnStream, and an unlocked += / -= across threads can lose an update for good.
    Releases on any exit, including the normal one after a 422 (body validation fails without an exception reaching
    this generator), unless a _TurnStream took the slot over (handed_off). The flag matters because the normal exit runs
    before the response is sent on some FastAPI versions and after it on others."""
    limit = config.CHAT_MAX_IN_FLIGHT
    try:
        slot = admission.admit(limit)
    except admission.Busy:
        logger.warning("chat_busy in_flight=%d limit=%d", admission.in_flight(), limit)
        raise AssistantBusy(admission.retry_after_seconds(config.CHAT_BUSY_RETRY_SECONDS))
    try:
        yield slot
    finally:
        if not slot.handed_off:
            slot.release()
