"""Shared setup for the row-level security tests (spec docs/superpowers/specs/2026-12-17-i-rls-design.md).

Data is created as ledger_app in a firm context, never as the owner, so no test can pass by bypassing the policies.
"""
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass

from sqlalchemy import text
from sqlalchemy.orm import Session

from app import config
from app.assistant.models import ChatOutcome, ChatTurn
from app.ledger.db import make_session_factory
from tests.test_k_scoping import KWorld, make_k_world

raw_factory = make_session_factory(config.TEST_DATABASE_URL)  # ledger_app, no context


@contextmanager
def firm_session() -> Iterator[Session]:
    from app.access import rls

    with rls.bound_factory(raw_factory, rls.FIRM_CONTEXT)() as session:
        yield session


@contextmanager
def as_context(role: str, household_ids: tuple[uuid.UUID, ...] = (), user_id: uuid.UUID | None = None) -> Iterator[Session]:
    from app.access import rls

    with rls.bound_factory(raw_factory, rls.RlsContext(role, household_ids, user_id))() as session:
        yield session


def make_turn(tenant_id: uuid.UUID, user_id: uuid.UUID | None, household_id: uuid.UUID | None, session_id: str | None = None) -> ChatTurn:
    return ChatTurn(
        tenant_id=tenant_id, session_id=session_id or f"rls-{uuid.uuid4().hex}", question_redacted="q", answer_redacted="a",
        citations=[], retrieved=[], outcome=ChatOutcome.answered, model_id="m", prompt_version="p", graph_version="v2",
        user_id=user_id, household_id=household_id, scope_mode="wide" if household_id is None else "household",
        input_tokens=0, output_tokens=0, latency_ms=1,
    )


@dataclass
class RlsWorld:
    k: KWorld
    tenant_id: uuid.UUID
    turn_a: uuid.UUID       # advisor_a, household A
    turn_b: uuid.UUID       # advisor_b, household B
    turn_wide_a: uuid.UUID  # advisor_a, no household
    turn_wide_b: uuid.UUID  # advisor_b, no household


def make_world(session: Session, tenant_id: uuid.UUID) -> RlsWorld:
    k = make_k_world(session, tenant_id)
    w = k.w
    turns = [make_turn(tenant_id, w.advisor_a.id, w.hh_a), make_turn(tenant_id, w.advisor_b.id, w.hh_b),
             make_turn(tenant_id, w.advisor_a.id, None), make_turn(tenant_id, w.advisor_b.id, None)]
    session.add_all(turns)
    session.commit()
    return RlsWorld(k, tenant_id, *(t.id for t in turns))


def ids(session: Session, sql: str, **params: object) -> set[uuid.UUID]:
    return set(session.scalars(text(sql), params))
