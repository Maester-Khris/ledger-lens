"""Seed ledger_dev with demo users and advisor household books: run `scripts/seed_demo.py` first, then
`$PYDEV/bin/python scripts/seed_users.py` from backend/. Safe to run twice."""
from collections.abc import Mapping, Sequence
from pathlib import Path
import sys
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.access.models import User, UserHousehold  # noqa: E402
from app.access.types import Role  # noqa: E402
from app.access.rls import FIRM_CONTEXT, bound_factory  # noqa: E402
from app.ledger.db import SessionLocal  # noqa: E402
from app.ledger.types import DEMO_TENANT_ID  # noqa: E402
from scripts.seed_demo import ID as DEMO_ID  # noqa: E402

USER_SPECS: tuple[tuple[str, str, Role], ...] = (
    ("advisor_a", "Claire Moreau", Role.advisor),
    ("advisor_b", "David Chen", Role.advisor),
    ("advisor_c", "Priya Nair", Role.advisor),
    ("billing", "Marc Bouchard", Role.billing_ops),
    ("billing_2", "Sophie Gagnon", Role.billing_ops),  # the second approver for over-threshold proposals
    ("compliance", "Nadia Haddad", Role.compliance),
    ("admin", "Samir Patel", Role.admin),
)

# Task G adds the remaining demo households and fills advisor_c's book.
BOOKS: dict[str, tuple[uuid.UUID, ...]] = {
    "advisor_a": (DEMO_ID["hh_tremblay"],),
    "advisor_b": (DEMO_ID["hh_okafor"],),
    "advisor_c": (),
}


def _user_id(tenant_id: uuid.UUID, handle: str) -> uuid.UUID:
    return uuid.uuid5(uuid.NAMESPACE_URL, f"ledger-lens-demo/{tenant_id}/users/{handle}")


def seed_users(session: Session, tenant_id: uuid.UUID, books: Mapping[str, Sequence[uuid.UUID]]) -> None:
    """Idempotently seed the standard demo users for `tenant_id` and link their advisor books."""
    existing_users = {
        user.handle: user
        for user in session.scalars(select(User).where(User.tenant_id == tenant_id))
    }
    users_by_handle: dict[str, User] = {}
    for handle, display_name, role in USER_SPECS:
        user = existing_users.get(handle)
        if user is None:
            user = User(
                id=_user_id(tenant_id, handle),
                tenant_id=tenant_id,
                handle=handle,
                display_name=display_name,
                role=role,
            )
            session.add(user)
        users_by_handle[handle] = user
    session.flush()

    user_ids = [user.id for user in users_by_handle.values()]
    existing_links = set(
        session.execute(
            select(UserHousehold.user_id, UserHousehold.household_id)
            .where(UserHousehold.user_id.in_(user_ids))
        ).all()
    )
    for handle, household_ids in books.items():
        user = users_by_handle[handle]
        for household_id in household_ids:
            if (user.id, household_id) not in existing_links:
                session.add(UserHousehold(user_id=user.id, household_id=household_id))
                existing_links.add((user.id, household_id))
    session.commit()


def main() -> None:
    with bound_factory(SessionLocal, FIRM_CONTEXT)() as session:
        seed_users(session, DEMO_TENANT_ID, BOOKS)
        print("Seeded demo users and advisor books.")


if __name__ == "__main__":
    main()
