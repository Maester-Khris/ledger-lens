"""Per-session PostgreSQL row-level security (RLS) context binding.

All `app.*` settings are applied transaction-locally (`set_config(..., true)`) so a pooled
connection never carries one caller's context to the next when a transaction commits, rolls back,
or returns to the pool. Because application code commits or rolls back mid-request and continues
using the same SQLAlchemy `Session`, the `after_begin` listener re-applies the bound `RlsContext`
at the start of every new transaction on that session.
"""
from dataclasses import dataclass
from typing import Any, Literal
import uuid

from sqlalchemy import event, text
from sqlalchemy.engine import Connection
from sqlalchemy.orm import Session, SessionTransaction, sessionmaker

from app import config
from app.access import dao as access_dao
from app.access.types import Principal, Role

RLS_CONTEXT_KEY: str = "rls_context"
RlsRole = Literal["firm", "advisor", "none"]


@dataclass(frozen=True)
class RlsContext:
    role: RlsRole
    household_ids: tuple[uuid.UUID, ...] = ()
    user_id: uuid.UUID | None = None


FIRM_CONTEXT = RlsContext(role="firm")

# Transaction-local only (`is_local=true`): settings clear automatically at transaction end so a
# connection returned to the pool can never leak a caller's RLS context into the next request.
_SET_CONFIG_SQL = text(
    "SELECT set_config('app.role', :role, true),"
    " set_config('app.household_ids', :household_ids, true),"
    " set_config('app.user_id', :user_id, true)"
)


def _params(ctx: RlsContext | None) -> dict[str, str]:
    if ctx is None:
        return {"role": "", "household_ids": "", "user_id": ""}
    return {
        "role": ctx.role,
        "household_ids": ",".join(str(hid) for hid in ctx.household_ids),
        "user_id": "" if ctx.user_id is None else str(ctx.user_id),
    }


@event.listens_for(Session, "after_begin")
def _apply_on_begin(session: Session, transaction: SessionTransaction, connection: Connection) -> None:
    """Re-apply the session's bound RLS context on every new transaction.

    Needed because settings are transaction-local (to prevent pool leakage) while request handlers
    and services may commit or roll back mid-request and keep executing on the same session.
    """
    ctx = session.info.get(RLS_CONTEXT_KEY)
    if ctx is None:
        return
    connection.execute(_SET_CONFIG_SQL, _params(ctx))


def context_for(session: Session, principal: Principal) -> RlsContext | None:
    """Resolve the database RLS context for `principal` from live database state."""
    fresh = access_dao.fresh_principal(session, principal)
    if fresh is None:
        return None
    if fresh.kind in ("guest", "anonymous"):
        return FIRM_CONTEXT if config.DEMO_MODE else None
    if fresh.role in (Role.billing_ops, Role.compliance):
        return RlsContext(role="firm", household_ids=(), user_id=fresh.user_id)
    if fresh.role == Role.advisor:
        if fresh.user_id is None:
            return None
        households = access_dao.advisor_household_ids(session, fresh.user_id, fresh.tenant_id)
        return RlsContext(role="advisor", household_ids=households, user_id=fresh.user_id)
    if fresh.role == Role.admin:
        return RlsContext(role="none", household_ids=(), user_id=fresh.user_id)
    raise ValueError(f"Unsupported principal: kind={fresh.kind!r}, role={fresh.role!r}")


def current_context(session: Session) -> RlsContext | None:
    """Return the `RlsContext` currently bound to `session`, or `None` if unbound."""
    return session.info.get(RLS_CONTEXT_KEY)


def bind(session: Session, ctx: RlsContext | None) -> None:
    """Bind or clear `ctx` on `session`, applying transaction-local settings if a transaction is open.

    Settings stay transaction-local so pooled connections never retain caller context across
    requests, and `_apply_on_begin` re-applies `ctx` after any mid-request commit or rollback.
    """
    if ctx is None:
        prior = session.info.pop(RLS_CONTEXT_KEY, None)
        if prior is not None and session.in_transaction():
            session.execute(_SET_CONFIG_SQL, _params(None))
        return
    session.info[RLS_CONTEXT_KEY] = ctx
    if session.in_transaction():
        session.execute(_SET_CONFIG_SQL, _params(ctx))


class _BoundSessionmaker(sessionmaker):
    """`sessionmaker` subclass that binds a fixed `RlsContext` onto every session it creates."""

    def __init__(self, factory: sessionmaker, ctx: RlsContext | None) -> None:
        super().__init__(**factory.kw)
        self._rls_context = ctx

    def __call__(self, **local_kw: Any) -> Session:
        session = super().__call__(**local_kw)
        bind(session, self._rls_context)
        return session


def bound_factory(factory: sessionmaker, ctx: RlsContext | None) -> sessionmaker:
    """Return a new `sessionmaker` on the same engine that binds `ctx` to each created session.

    Does not mutate `factory`, preserves `.kw["bind"]`, and replaces any prior binding on `factory`.
    """
    return _BoundSessionmaker(factory, ctx)
