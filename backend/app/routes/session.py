from datetime import datetime, timedelta, timezone
from typing import Annotated
import uuid

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict
from sqlalchemy.orm import Session

from app import config
from app.access import dao as access_dao
from app.access import rls
from app.access.types import Principal
from app.deps import get_session, get_tenant_id
from app.errors import Unauthorized

router = APIRouter(prefix="/session", tags=["access"])


class SessionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    handle: str


class HouseholdRef(BaseModel):
    id: uuid.UUID
    name: str


class SessionOut(BaseModel):
    token: str
    expires_at: datetime
    role: str
    display_name: str
    households: list[HouseholdRef]


@router.post("", status_code=201, response_model=SessionOut)
def create_session(
    body: SessionIn,
    session: Annotated[Session, Depends(get_session)],
    tenant_id: Annotated[uuid.UUID, Depends(get_tenant_id)],
) -> SessionOut:
    """Issue a bearer session token for an active user handle within the tenant."""
    user = access_dao.get_user_by_handle(session, tenant_id, body.handle)
    if user is None or not user.active:
        raise Unauthorized("Sign-in required or invalid.")
    now = datetime.now(timezone.utc)
    ttl = timedelta(days=config.SESSION_TTL_DAYS)
    token = access_dao.issue_session(session, user.id, now, ttl)
    # This route has no principal dependency; without binding RLS, an unbound session reads no households.
    principal = Principal(kind="user", tenant_id=tenant_id, user_id=user.id, role=user.role)
    rls.bind(session, rls.context_for(session, principal))
    return SessionOut(
        token=token,
        expires_at=now + ttl,
        role=user.role.value,
        display_name=user.display_name,
        households=[HouseholdRef(id=i, name=n) for i, n in access_dao.entitled_households(session, principal)],
    )
