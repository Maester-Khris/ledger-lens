"""L (N22): maker-checker. The proposer of a tool invocation can never approve it, and a proposal whose debits exceed
SECOND_APPROVER_ABOVE_MINOR needs a second, different approver. Signed-in users only; the public demo is unchanged."""
import threading
import uuid
from types import SimpleNamespace

import pytest
from sqlalchemy import func, select, text

from app import config
from app.access.types import Role
from app.assistant.tools import NoArgs, ToolOutcome, ToolSpec, execute
from app.access.types import Operation
from app.governance.dao import SECOND_APPROVER_ABOVE_MINOR, InvocationRecord, decide, record_invocation
from app.governance.errors import MakerCheckerViolation
from app.governance.models import ToolFirstApproval, ToolInvocation, ToolInvocationDecision
from app.governance.types import ToolDecision
from app.ledger.dao import EntryInput
from app.ledger.models import Posting
from app.ledger.types import Direction, NormalBalance
from tests.support import make_account, make_user
from tests.test_governance import MODEL
from tests.test_household_scoping_leaks import _headers, make_leak_world
from tests.test_household_scoping_tools import _ctx

OVER = SECOND_APPROVER_ABOVE_MINOR + 1


@pytest.fixture(autouse=True)
def _demo_off(monkeypatch):
    monkeypatch.setattr(config, "DEMO_MODE", False)


@pytest.fixture()
def world(db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    return SimpleNamespace(
        **vars(w), billing_2=make_user(db_session, tenant_id, Role.billing_ops, "billing-2"),
        debit=make_account(db_session, tenant_id, normal_balance=NormalBalance.debit, name="Receivable").id,
        credit=make_account(db_session, tenant_id, normal_balance=NormalBalance.credit, name="Revenue").id,
    )


def _propose(db_session, tenant_id, world, proposer, amount: int, **record) -> uuid.UUID:
    invocation = record_invocation(db_session, InvocationRecord(
        tenant_id=tenant_id, session_id="s", tool_name="other_tool", tool_version="1", model=MODEL,
        input={"user_id": str(proposer.id)}, **record,
        proposed_entries=(EntryInput(world.debit, Direction.debit, amount), EntryInput(world.credit, Direction.credit, amount)),
    ))
    return invocation.id


def _decide(client, db_session, user, invocation_id, decision="approved"):
    return client.post(f"/tool-invocations/{invocation_id}/decision", headers=_headers(db_session, user),
                       json={"decision": decision})


def _postings(db_session, tenant_id) -> int:
    db_session.rollback()
    return db_session.scalar(select(func.count()).select_from(Posting).where(Posting.tenant_id == tenant_id))


def test_the_threshold_is_five_thousand():
    assert SECOND_APPROVER_ABOVE_MINOR == 500_000


@pytest.mark.parametrize("amount", [100, OVER])
def test_the_proposer_cannot_approve_at_any_amount(client, db_session, tenant_id, world, amount):
    invocation_id = _propose(db_session, tenant_id, world, world.billing, amount)
    r = _decide(client, db_session, world.billing, invocation_id)
    assert r.status_code == 403 and "maker-checker" in r.text
    assert _postings(db_session, tenant_id) == 0
    assert db_session.get(ToolFirstApproval, invocation_id) is None


@pytest.mark.parametrize("amount", [100, SECOND_APPROVER_ABOVE_MINOR])
def test_up_to_and_including_the_threshold_one_other_approver_posts(client, db_session, tenant_id, world, amount):
    invocation_id = _propose(db_session, tenant_id, world, world.advisor_a, amount)
    r = _decide(client, db_session, world.billing, invocation_id)
    assert r.status_code == 201, r.text
    assert r.json()["posting_id"] is not None and r.json()["decided_by"] == world.billing.display_name


def test_the_amount_that_counts_is_the_debits_not_the_reported_result(client, db_session, tenant_id, world):
    invocation_id = _propose(db_session, tenant_id, world, world.advisor_a, OVER, result_amount_minor=1, result_currency="CAD")
    assert _decide(client, db_session, world.billing, invocation_id).status_code == 202


def test_over_the_threshold_the_first_approval_posts_nothing(client, db_session, tenant_id, world):
    invocation_id = _propose(db_session, tenant_id, world, world.advisor_a, OVER)
    r = _decide(client, db_session, world.billing, invocation_id)
    assert r.status_code == 202, r.text
    assert r.json() == {"invocation_id": str(invocation_id), "awaiting_second_approval": True,
                        "first_approved_by": world.billing.display_name}
    assert _postings(db_session, tenant_id) == 0
    assert db_session.get(ToolInvocationDecision, invocation_id) is None
    listed = client.get("/tool-invocations", params={"pending": True}, headers=_headers(db_session, world.billing_2)).json()
    assert [(i["id"], i["first_approved_by"], i["decision"]) for i in listed] == [(str(invocation_id), world.billing.display_name, None)]


def test_the_first_approver_cannot_be_the_second(client, db_session, tenant_id, world):
    invocation_id = _propose(db_session, tenant_id, world, world.advisor_a, OVER)
    assert _decide(client, db_session, world.billing, invocation_id).status_code == 202
    r = _decide(client, db_session, world.billing, invocation_id)
    assert r.status_code == 403 and "maker-checker" in r.text
    assert _postings(db_session, tenant_id) == 0


def test_the_proposer_cannot_be_the_second_approver(client, db_session, tenant_id, world):
    invocation_id = _propose(db_session, tenant_id, world, world.billing_2, OVER)
    assert _decide(client, db_session, world.billing, invocation_id).status_code == 202
    assert _decide(client, db_session, world.billing_2, invocation_id).status_code == 403
    assert _postings(db_session, tenant_id) == 0


def test_a_second_different_approver_posts_once(client, db_session, tenant_id, world):
    invocation_id = _propose(db_session, tenant_id, world, world.advisor_a, OVER)
    assert _decide(client, db_session, world.billing, invocation_id).status_code == 202
    r = _decide(client, db_session, world.billing_2, invocation_id)
    assert r.status_code == 201, r.text
    assert r.json()["decided_by"] == world.billing_2.display_name
    assert _postings(db_session, tenant_id) == 1


def test_a_rejection_after_a_first_approval_closes_the_proposal(client, db_session, tenant_id, world):
    invocation_id = _propose(db_session, tenant_id, world, world.advisor_a, OVER)
    assert _decide(client, db_session, world.billing, invocation_id).status_code == 202
    assert _decide(client, db_session, world.billing, invocation_id, "rejected").status_code == 201
    assert _decide(client, db_session, world.billing_2, invocation_id).status_code == 409
    assert _postings(db_session, tenant_id) == 0


def test_the_proposer_may_reject_their_own_proposal(client, db_session, tenant_id, world):
    invocation_id = _propose(db_session, tenant_id, world, world.billing, OVER)
    assert _decide(client, db_session, world.billing, invocation_id, "rejected").status_code == 201


def test_a_real_approval_without_an_approver_is_refused(db_session, tenant_id, world):
    invocation_id = _propose(db_session, tenant_id, world, world.advisor_a, 100)
    with pytest.raises(MakerCheckerViolation):
        decide(db_session, tenant_id=tenant_id, invocation_id=invocation_id, decision=ToolDecision.approved,
               decided_by="nobody", approver=None, reason=None)
    assert _postings(db_session, tenant_id) == 0


def test_the_same_user_racing_themselves_never_posts(session_factory, db_session, tenant_id, world):
    invocation_id = _propose(db_session, tenant_id, world, world.advisor_a, OVER)
    approver, barrier = world.billing.id, threading.Barrier(4)

    def attempt() -> None:
        with session_factory() as session:
            barrier.wait()
            try:
                decide(session, tenant_id=tenant_id, invocation_id=invocation_id, decision=ToolDecision.approved,
                       decided_by="racer", approver=approver, reason=None)
            except Exception:  # noqa: BLE001 - which refusal each loser gets is timing; the invariant is below
                pass

    threads = [threading.Thread(target=attempt) for _ in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert _postings(db_session, tenant_id) == 0
    assert db_session.get(ToolFirstApproval, invocation_id).user_id == approver
    assert db_session.get(ToolInvocationDecision, invocation_id) is None


def test_a_first_approval_cannot_be_rewritten(client, db_session, owner_session, tenant_id, world):
    invocation_id = _propose(db_session, tenant_id, world, world.advisor_a, OVER)
    assert _decide(client, db_session, world.billing, invocation_id).status_code == 202
    for statement in ("UPDATE tool_invocation_first_approvals SET user_id = :u WHERE invocation_id = :i",
                      "DELETE FROM tool_invocation_first_approvals WHERE invocation_id = :i"):
        with pytest.raises(Exception, match="(?i)append-only|not allowed|forbid"):
            owner_session.execute(text(statement), {"u": world.billing_2.id, "i": invocation_id})
        owner_session.rollback()


@pytest.mark.parametrize("args_user", [None, "spoofed"])
def test_the_tool_runner_stamps_the_signed_in_proposer(db_session, tenant_id, world, args_user):
    spec = ToolSpec("probe", "probe", NoArgs, lambda ctx, args: ToolOutcome("{}"), operation=Operation.chat_read_client_docs)
    execute(spec, _ctx(db_session, tenant_id, world.advisor_b), {} if args_user is None else {"user_id": args_user})
    recorded = db_session.scalars(select(ToolInvocation).where(ToolInvocation.tenant_id == tenant_id)).one()
    assert recorded.input["user_id"] == str(world.advisor_b.id)


@pytest.mark.parametrize("persona, expected", [("advisor_a", 403), ("compliance", 403), ("admin", 403), ("billing", 404)])
def test_fee_runs_are_for_billing_ops_only(client, db_session, world, persona, expected):
    """A fee run posts straight to the ledger, so it takes the approver's role. billing_ops gets past the gate (and 404s
    on a household that does not exist); an advisor is refused even for their own household."""
    household = uuid.uuid4() if persona == "billing" else world.hh_a
    r = client.post("/fee-runs", headers=_headers(db_session, getattr(world, persona)),
                    json={"household_id": str(household), "period_start": "2026-10-01", "period_end": "2026-12-31"})
    assert r.status_code == expected, r.text
