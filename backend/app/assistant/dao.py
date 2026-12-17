import uuid
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import Select, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.assistant.models import ChatFeedback, ChatTurn, Guest, ChatTurnTiming


def save_turn(session: Session, turn: ChatTurn) -> None:
    session.add(turn)
    session.commit()


def trace_ids(session: Session, tenant_id: uuid.UUID, turn_ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, str | None]:
    ids = list(turn_ids)
    if not ids:
        return {}
    rows = session.execute(select(ChatTurn.id, ChatTurn.trace_id).where(ChatTurn.tenant_id == tenant_id, ChatTurn.id.in_(ids)))
    return {turn_id: trace_id for turn_id, trace_id in rows}


def recent_turns(
    session: Session, tenant_id: uuid.UUID, session_id: str, limit: int, guest_id: uuid.UUID | None = None,
    *, user_id: uuid.UUID | None = None, fingerprint: str | None = None,
) -> list[ChatTurn]:
    """The session's latest turns asked by this user or guest (both None: anonymous turns).
    session_id is client-chosen, so another caller's turns under the same id are never history (N8 H1); a signed-in
    user's turns have a null guest_id, so user_id is matched too. With a fingerprint, only turns answered over the
    same set of allowed documents are replayed."""
    query = select(ChatTurn).where(ChatTurn.tenant_id == tenant_id, ChatTurn.session_id == session_id,
                                   ChatTurn.guest_id.is_not_distinct_from(guest_id),
                                   ChatTurn.user_id.is_not_distinct_from(user_id))
    if fingerprint is not None:
        query = query.where(ChatTurn.allowed_fingerprint == fingerprint)
    rows = session.scalars(query.order_by(ChatTurn.created_at.desc()).limit(limit))
    return list(reversed(list(rows)))


def session_binding(
    session: Session, tenant_id: uuid.UUID, session_id: str,
) -> tuple[uuid.UUID | None, uuid.UUID | None, str, uuid.UUID | None] | None:
    """(user_id, guest_id, scope_mode, household_id) of the session's latest bound turn; None if it has none."""
    row = session.execute(
        select(ChatTurn.user_id, ChatTurn.guest_id, ChatTurn.scope_mode, ChatTurn.household_id)
        .where(ChatTurn.tenant_id == tenant_id, ChatTurn.session_id == session_id, ChatTurn.scope_mode.is_not(None))
        .order_by(ChatTurn.created_at.desc()).limit(1)
    ).one_or_none()
    return None if row is None else tuple(row)


@dataclass(frozen=True)
class LatencySummary:
    turns: int
    p50_ms: int | None
    p95_ms: int | None


def latency_summary(session: Session, tenant_id: uuid.UUID, since: datetime) -> LatencySummary:
    turns, p50, p95 = session.execute(
        select(
            func.count(),
            func.percentile_cont(0.5).within_group(ChatTurn.latency_ms),
            func.percentile_cont(0.95).within_group(ChatTurn.latency_ms),
        ).where(ChatTurn.tenant_id == tenant_id, ChatTurn.created_at >= since)
    ).one()
    return LatencySummary(turns, None if p50 is None else round(p50), None if p95 is None else round(p95))

def touch_guest(session: Session, tenant_id: uuid.UUID, guest_id: uuid.UUID) -> uuid.UUID | None:
    """Known guest → bump last_seen_at and return its id; unknown → None. Commits."""
    found = session.execute(
        update(Guest).where(Guest.id == guest_id, Guest.tenant_id == tenant_id)
        .values(last_seen_at=func.now()).returning(Guest.id)
    ).scalar_one_or_none()
    session.commit()
    return found


def register_guest(session: Session, tenant_id: uuid.UUID, known_id: uuid.UUID | None) -> uuid.UUID:
    """Reuse a known guest; otherwise (none, or stale after a DB reset) create a new one."""
    if known_id is not None and (found := touch_guest(session, tenant_id, known_id)) is not None:
        return found
    guest = Guest(tenant_id=tenant_id)
    session.add(guest)
    session.commit()
    return guest.id


def stale_guests(tenant_id: uuid.UUID, *, before: datetime) -> Select:
    """Guests not seen since `before`, as a subquery: the purge deletes by it in one statement, so its cost follows the
    overlay rows, not the number of guests (11,211 stale guests once meant 11,211 bind parameters per DELETE).
    Their overlay decisions are purged; the guest rows stay (chat turns reference them)."""
    return select(Guest.id).where(Guest.tenant_id == tenant_id, Guest.last_seen_at < before)


def find_turn(session: Session, tenant_id: uuid.UUID, turn_id: uuid.UUID) -> ChatTurn | None:
    turn = session.get(ChatTurn, turn_id)
    return turn if turn is not None and turn.tenant_id == tenant_id else None


def turn_ids_in_households(session: Session, tenant_id: uuid.UUID, household_ids: Iterable[uuid.UUID]) -> set[uuid.UUID]:
    """Chat turns that were bound to one of `household_ids` (wide-mode turns carry no household and are not in it)."""
    return set(session.scalars(
        select(ChatTurn.id).where(ChatTurn.tenant_id == tenant_id, ChatTurn.household_id.in_(list(household_ids)))
    ))


def count_feedback(session: Session, guest_id: uuid.UUID | None, turn_id: uuid.UUID, user_id: uuid.UUID | None = None) -> int:
    author = ChatFeedback.user_id == user_id if user_id is not None else ChatFeedback.guest_id == guest_id
    return session.scalar(select(func.count()).select_from(ChatFeedback).where(author, ChatFeedback.turn_id == turn_id))


def add_feedback(session: Session, feedback: ChatFeedback) -> uuid.UUID:
    session.add(feedback)
    session.commit()
    return feedback.id


def add_timing(session: Session, row: ChatTurnTiming) -> bool:
    result = session.execute(
        insert(ChatTurnTiming)
        .values(tenant_id=row.tenant_id, turn_id=row.turn_id, guest_id=row.guest_id, user_id=row.user_id, ttfb_ms=row.ttfb_ms)
        .on_conflict_do_nothing(index_elements=["turn_id"])
        .returning(ChatTurnTiming.id)
    )
    inserted = result.first() is not None
    session.commit()  # the session dependency only closes; every DAO write commits itself, as add_feedback does
    return inserted
