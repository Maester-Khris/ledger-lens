"""Route guard: one role check and one household scope for every route, so no route depends on its author remembering a filter.

`require` answers "may this caller do this at all" (403). `scope` answers "which households' records may they touch"
(anything outside it is a 404 or an empty list, never a 403, so existence does not leak).
The public demo's guests and anonymous callers pass as today (all tenant households), and only while DEMO_MODE is on.
"""
import uuid
from dataclasses import dataclass

from sqlalchemy.orm import Session

from app import config
from app.access import dao as access_dao
from app.access.matrix import level
from app.access.types import Level, Operation, Principal
from app.errors import OperationForbidden, Unauthorized


@dataclass(frozen=True)
class Scope:
    """`everything`: every tenant household plus records tied to no household (firm-level). Otherwise only `household_ids`."""

    everything: bool
    household_ids: frozenset[uuid.UUID] = frozenset()

    def allows(self, household_id: uuid.UUID | None) -> bool:
        """Firm-level records (household_id None) are only for a wide scope."""
        return self.everything or (household_id is not None and household_id in self.household_ids)


def level_for(session: Session, principal: Principal, operation: Operation) -> Level:
    """Level of access `principal` has for `operation` (Level.none for a role the matrix denies); raises Unauthorized when not signed in."""
    if principal.kind != "user":
        if not config.DEMO_MODE:
            raise Unauthorized("Sign-in required or invalid.")
        return Level.all
    fresh = access_dao.fresh_principal(session, principal)
    if fresh is None or fresh.role is None:
        raise Unauthorized("Sign-in required or invalid.")
    return level(fresh.role, operation)


def require(session: Session, principal: Principal, operation: Operation) -> Level:
    """Like `level_for`, but raises OperationForbidden when the role has no access at all."""
    granted = level_for(session, principal, operation)
    if granted is Level.none:
        raise OperationForbidden("Your role cannot do this.")
    return granted


def scope(session: Session, principal: Principal, granted: Level) -> Scope:
    """Households covered by `granted`: `own` is the principal's book, `all` and `read_all` are the whole tenant."""
    if granted is Level.own:
        return Scope(everything=False, household_ids=frozenset(access_dao.allowed_households(session, principal)))
    return Scope(everything=True)
