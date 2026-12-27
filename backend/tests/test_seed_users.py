from sqlalchemy import select

from app.access import dao as access_dao
from app.access.models import User, UserHousehold
from app.access.types import Principal, Role
from app.billing import dao as billing_dao
from scripts import seed_demo, seed_users


def test_seed_users_is_idempotent_and_books_are_disjoint(db_session, tenant_id):
    h1 = billing_dao.create_household(db_session, tenant_id=tenant_id, name="Tremblay")
    h2 = billing_dao.create_household(db_session, tenant_id=tenant_id, name="Okafor")
    books = {"advisor_a": [h1.id], "advisor_b": [h2.id]}

    seed_users.seed_users(db_session, tenant_id, books)
    seed_users.seed_users(db_session, tenant_id, books)

    users = list(db_session.scalars(select(User).where(User.tenant_id == tenant_id)))
    assert len(users) == 7
    by_handle = {u.handle: u for u in users}
    assert set(by_handle) == {
        "advisor_a", "advisor_b", "advisor_c", "billing", "billing_2", "compliance", "admin",
    }
    assert by_handle["advisor_a"].role == Role.advisor
    assert by_handle["advisor_b"].role == Role.advisor
    assert by_handle["advisor_c"].role == Role.advisor
    assert by_handle["billing"].role == Role.billing_ops
    assert by_handle["compliance"].role == Role.compliance
    assert by_handle["admin"].role == Role.admin

    user_ids = [u.id for u in users]
    links = list(db_session.scalars(select(UserHousehold).where(UserHousehold.user_id.in_(user_ids))))
    assert len(links) == 2

    allowed = {
        handle: set(
            access_dao.allowed_households(
                db_session,
                Principal(kind="user", tenant_id=tenant_id, user_id=by_handle[handle].id, role=Role.advisor),
            )
        )
        for handle in ("advisor_a", "advisor_b", "advisor_c")
    }
    assert allowed["advisor_a"] == {h1.id}
    assert allowed["advisor_b"] == {h2.id}
    assert allowed["advisor_c"] == set()
    assert allowed["advisor_a"].isdisjoint(allowed["advisor_b"])
    assert allowed["advisor_a"].isdisjoint(allowed["advisor_c"])
    assert allowed["advisor_b"].isdisjoint(allowed["advisor_c"])

    assert tuple(seed_users.BOOKS["advisor_a"]) == (seed_demo.ID["hh_tremblay"],)
    assert tuple(seed_users.BOOKS["advisor_b"]) == (seed_demo.ID["hh_okafor"],)
    assert tuple(seed_users.BOOKS.get("advisor_c", ())) == ()
