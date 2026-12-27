from datetime import datetime, timedelta
import secrets
import uuid

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.access.models import User, UserHousehold, UserSession
from app.access.types import Principal, Role
from app.billing.models import Household
from app.ledger.fingerprint import sha256_hex


def get_user_by_handle(session: Session, tenant_id: uuid.UUID, handle: str) -> User | None:
    """Look up a user by `(tenant_id, handle)`, refreshing any cached ORM attributes."""
    return session.scalars(
        select(User)
        .where(User.tenant_id == tenant_id, User.handle == handle)
        .execution_options(populate_existing=True)
    ).one_or_none()


def issue_session(session: Session, user_id: uuid.UUID, now: datetime, ttl: timedelta) -> str:
    """Create an insert-only session storing only the SHA-256 hash and return the raw token."""
    token = secrets.token_urlsafe(32)
    session.add(
        UserSession(
            user_id=user_id,
            token_hash=sha256_hex(token),
            expires_at=now + ttl,
        )
    )
    session.commit()
    return token


def resolve_token(session: Session, token: str, now: datetime) -> Principal | None:
    """Resolve a bearer token to a live Principal, or None if unknown, expired, or inactive."""
    if not token:
        return None
    # Select scalar columns rather than an ORM User so role/active updates from another
    # session are never masked by SQLAlchemy's identity map.
    row = session.execute(
        select(User.id, User.tenant_id, User.role)
        .join(UserSession, UserSession.user_id == User.id)
        .where(
            UserSession.token_hash == sha256_hex(token),
            UserSession.expires_at > now,
            User.active.is_(True),
        )
    ).one_or_none()
    if row is None:
        return None
    return Principal(
        kind="user",
        tenant_id=row.tenant_id,
        user_id=row.id,
        role=row.role,
    )


def fresh_principal(session: Session, principal: Principal) -> Principal | None:
    """Re-read a user principal's role/active state from the DB; guests pass through unchanged.

    Returns None when the user row is missing or inactive, so a user deactivated (or
    role-changed) mid-session is denied/promoted on the next check, not the stale Principal.
    Scalar columns avoid the identity map masking a change made in another session.
    """
    if principal.kind != "user":
        return principal
    row = session.execute(
        select(User.id, User.tenant_id, User.role)
        .where(User.id == principal.user_id, User.active.is_(True))
    ).one_or_none()
    if row is None:
        return None
    return Principal(kind="user", tenant_id=row.tenant_id, user_id=row.id, role=row.role)


def entitled_households(session: Session, principal: Principal) -> list[tuple[uuid.UUID, str]]:
    """Entitled households as (id, name) pairs ordered by name, for display/selection."""
    ids = allowed_households(session, principal)
    if not ids:
        return []
    rows = session.execute(
        select(Household.id, Household.name)
        .where(Household.tenant_id == principal.tenant_id, Household.id.in_(ids))
        .order_by(Household.name)
    ).all()
    return [tuple(row) for row in rows]


def _tenant_households(session: Session, tenant_id: uuid.UUID) -> list[uuid.UUID]:
    return list(session.scalars(select(Household.id).where(Household.tenant_id == tenant_id)))


def allowed_households(session: Session, principal: Principal) -> list[uuid.UUID]:
    """Return the household IDs `principal` may see based on live database entitlements."""
    if principal.kind in ("guest", "anonymous"):
        return _tenant_households(session, principal.tenant_id)
    if principal.role == Role.advisor:
        if principal.user_id is None:
            return []
        return list(
            session.scalars(
                select(UserHousehold.household_id)
                .join(Household, Household.id == UserHousehold.household_id)
                .where(
                    UserHousehold.user_id == principal.user_id,
                    Household.tenant_id == principal.tenant_id,
                )
            )
        )
    if principal.role in (Role.billing_ops, Role.compliance):
        return _tenant_households(session, principal.tenant_id)
    if principal.role == Role.admin:
        return []
    raise ValueError(f"Unsupported principal: kind={principal.kind!r}, role={principal.role!r}")


def display_name(session: Session, user_id: uuid.UUID) -> str:
    """The name recorded on a decision this user takes. The caller has already resolved the user."""
    return session.execute(select(User.display_name).where(User.id == user_id)).scalar_one()


def advisor_household_ids(session: Session, user_id: uuid.UUID, tenant_id: uuid.UUID) -> tuple[uuid.UUID, ...]:
    """Return an advisor's household IDs via the SECURITY DEFINER `app_user_household_ids` helper.

    Used during RLS context resolution before any session settings are bound, when direct reads
    of `households` would be hidden by row-level security.
    """
    rows = session.execute(
        text("SELECT app_user_household_ids(:user_id, :tenant_id)"),
        {"user_id": user_id, "tenant_id": tenant_id},
    ).scalar_one()
    return tuple(rows or ())
