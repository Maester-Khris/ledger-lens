"""N29: manual postings and reversals over SECOND_APPROVER_ABOVE_MINOR need a second, different billing_ops user.
Written first: red until migration 0024, the governance DAO and the routes land. Over the threshold the route returns 202 and
writes nothing to the ledger; a different billing_ops user approves through /posting-proposals/{id}/decision."""
import threading
import uuid
from types import SimpleNamespace

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import DBAPIError

from app import config
from app.access.types import Role
from app.governance.dao import SECOND_APPROVER_ABOVE_MINOR
from app.ledger.dao import EntryInput, PostingRequest, create_account, create_posting
from app.ledger.models import Posting
from app.ledger.types import Direction, NormalBalance
from tests.support import make_user
from tests.test_household_scoping_leaks import _headers

pytestmark = pytest.mark.usefixtures("as_billing_ops")

OVER = SECOND_APPROVER_ABOVE_MINOR + 1


@pytest.fixture(autouse=True)
def _demo_off(monkeypatch):
    monkeypatch.setattr(config, "DEMO_MODE", False)


@pytest.fixture()
def w(db_session, tenant_id):
    cash = create_account(db_session, tenant_id=tenant_id, name="Cash", currency="CAD", normal_balance=NormalBalance.debit)
    revenue = create_account(db_session, tenant_id=tenant_id, name="Revenue", currency="CAD", normal_balance=NormalBalance.credit)
    return SimpleNamespace(
        cash=cash, revenue=revenue,
        other=make_user(db_session, tenant_id, Role.billing_ops, "other-billing"),
        advisor=make_user(db_session, tenant_id, Role.advisor, "an-advisor"),
    )


def _body(w, amount):
    return {"description": "Manual", "entries": [
        {"account_id": str(w.cash.id), "direction": "debit", "amount": amount},
        {"account_id": str(w.revenue.id), "direction": "credit", "amount": amount},
    ]}


def _existing(db_session, tenant_id, w, amount, key=None) -> uuid.UUID:
    result = create_posting(db_session, PostingRequest(
        tenant_id=tenant_id, idempotency_key=key or f"orig-{uuid.uuid4().hex[:8]}", description="Original",
        entries=(EntryInput(w.cash.id, Direction.debit, amount), EntryInput(w.revenue.id, Direction.credit, amount))))
    db_session.commit()
    return result.posting.id


def _count(db_session, tenant_id) -> int:
    db_session.rollback()
    return db_session.scalar(select(func.count()).select_from(Posting).where(Posting.tenant_id == tenant_id))


def _propose(client, w, amount=OVER, key=None):
    return client.post("/postings", json=_body(w, amount), headers={"Idempotency-Key": key or str(uuid.uuid4())})


def _decide(client, proposal_id, decision="approved", headers=None):
    return client.post(f"/posting-proposals/{proposal_id}/decision", json={"decision": decision}, headers=headers or {})


# ---- the threshold --------------------------------------------------------------------------------------------------

def test_at_the_threshold_a_posting_is_written_at_once(client, db_session, tenant_id, w):
    assert _propose(client, w, SECOND_APPROVER_ABOVE_MINOR).status_code == 201


def test_over_the_threshold_returns_202_and_writes_nothing(client, db_session, tenant_id, w):
    before = _count(db_session, tenant_id)
    r = _propose(client, w)
    assert r.status_code == 202, r.text
    assert uuid.UUID(r.json()["proposal_id"])
    assert _count(db_session, tenant_id) == before


def test_replaying_the_proposing_request_returns_the_same_proposal(client, w):
    key = str(uuid.uuid4())
    first, second = _propose(client, w, key=key), _propose(client, w, key=key)
    assert first.status_code == second.status_code == 202
    assert first.json()["proposal_id"] == second.json()["proposal_id"]


# ---- approval -------------------------------------------------------------------------------------------------------

def test_the_proposer_cannot_approve_their_own_proposal(client, db_session, tenant_id, w):
    pid = _propose(client, w).json()["proposal_id"]
    before = _count(db_session, tenant_id)
    assert _decide(client, pid).status_code == 403
    assert _count(db_session, tenant_id) == before


def test_a_different_billing_ops_user_approves_and_the_posting_is_written_once(client, db_session, tenant_id, w):
    pid = _propose(client, w).json()["proposal_id"]
    before = _count(db_session, tenant_id)
    r = _decide(client, pid, headers=_headers(db_session, w.other))
    assert r.status_code == 201, r.text
    assert r.json()["decision"] == "approved" and r.json()["posting_id"]
    assert _count(db_session, tenant_id) == before + 1
    assert _decide(client, pid, headers=_headers(db_session, w.other)).status_code == 409
    assert _count(db_session, tenant_id) == before + 1


def test_concurrent_approvals_post_once(client, db_session, tenant_id, w):
    pid = _propose(client, w).json()["proposal_id"]
    headers = _headers(db_session, w.other)
    before = _count(db_session, tenant_id)
    codes: list[int] = []
    threads = [threading.Thread(target=lambda: codes.append(_decide(client, pid, headers=headers).status_code)) for _ in range(4)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert codes.count(201) == 1 and set(codes) <= {201, 409}, codes
    assert _count(db_session, tenant_id) == before + 1


def test_a_rejection_records_the_decision_and_posts_nothing(client, db_session, tenant_id, w):
    pid = _propose(client, w).json()["proposal_id"]
    before = _count(db_session, tenant_id)
    r = _decide(client, pid, "rejected", headers=_headers(db_session, w.other))
    assert r.status_code == 201 and r.json()["decision"] == "rejected" and r.json()["posting_id"] is None
    assert _count(db_session, tenant_id) == before
    assert _decide(client, pid, "approved", headers=_headers(db_session, w.other)).status_code == 409


def test_deciding_an_unknown_proposal_is_404(client, w):
    assert _decide(client, uuid.uuid4(), headers={}).status_code == 404


# ---- reversals ------------------------------------------------------------------------------------------------------

def test_a_reversal_over_the_threshold_needs_a_second_user(client, db_session, tenant_id, w):
    original = _existing(db_session, tenant_id, w, OVER)
    before = _count(db_session, tenant_id)
    r = client.post(f"/postings/{original}/reversal")
    assert r.status_code == 202, r.text
    pid = r.json()["proposal_id"]
    assert _count(db_session, tenant_id) == before
    assert _decide(client, pid).status_code == 403
    done = _decide(client, pid, headers=_headers(db_session, w.other))
    assert done.status_code == 201
    assert _count(db_session, tenant_id) == before + 1
    assert client.get("/postings").json()["items"][0]["reverses_posting_id"] == str(original)


def test_a_reversal_at_the_threshold_is_written_at_once(client, db_session, tenant_id, w):
    original = _existing(db_session, tenant_id, w, SECOND_APPROVER_ABOVE_MINOR)
    assert client.post(f"/postings/{original}/reversal").status_code == 201


# ---- roles, listing, append-only ------------------------------------------------------------------------------------

def test_only_billing_ops_decides(client, db_session, tenant_id, w):
    pid = _propose(client, w).json()["proposal_id"]
    assert _decide(client, pid, headers=_headers(db_session, w.advisor)).status_code == 403
    assert client.post(f"/posting-proposals/{pid}/decision", json={"decision": "approved"}, headers={"Authorization": "Bearer nope"}).status_code == 401


def test_the_list_shows_pending_then_decided(client, db_session, tenant_id, w):
    pid = _propose(client, w).json()["proposal_id"]
    pending = next(p for p in client.get("/posting-proposals").json() if p["id"] == pid)
    assert pending["status"] == "pending" and pending["kind"] == "posting" and pending["amount_minor"] == OVER
    _decide(client, pid, headers=_headers(db_session, w.other))
    decided = next(p for p in client.get("/posting-proposals").json() if p["id"] == pid)
    assert decided["status"] == "approved" and decided["posting_id"]


def test_the_advisor_cannot_list_proposals(client, db_session, w):
    assert client.get("/posting-proposals", headers=_headers(db_session, w.advisor)).status_code == 403


@pytest.mark.parametrize("table", ["posting_proposals", "posting_proposal_decisions"])
def test_the_new_tables_are_append_only(client, db_session, tenant_id, w, table):
    pid = _propose(client, w).json()["proposal_id"]
    _decide(client, pid, "rejected", headers=_headers(db_session, w.other))
    db_session.rollback()
    with pytest.raises(DBAPIError):
        db_session.execute(text(f"DELETE FROM {table}"))
        db_session.commit()
    db_session.rollback()
