"""K (N21 + N26): every household-bearing route against every persona. Written first; each route job turns its block green.

Personas come from the N20 leak world: advisor_a (book hh_a), advisor_b (hh_b), advisor_c (empty book), billing_ops,
compliance, admin, plus the public demo's anonymous caller. Rules under test: no token with demo off = 401; a role the
matrix denies = 403; a record outside the book = 404 or an empty list (never 403); the demo caller still sees everything.
Reviews and /stats have their own blocks in the jobs that implement them.
"""
import uuid
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

import pytest

from app import config
from app.billing import dao as billing_dao
from app.billing.fee_math import Tier
from app.billing.types import FeeMethod
from app.governance.dao import InvocationRecord, record_invocation
from app.ledger.dao import EntryInput
from app.ledger.types import Direction, NormalBalance
from tests.support import insert_raw_posting, make_account
from tests.test_governance import MODEL
from tests.test_household_scoping_leaks import LeakWorld, _headers, make_leak_world


@dataclass
class KWorld:
    w: LeakWorld
    calc_a: uuid.UUID
    calc_b: uuid.UUID
    post_a: uuid.UUID        # fee posting of hh_a
    post_b: uuid.UUID        # fee posting of hh_b
    post_firm: uuid.UUID     # between two firm accounts: tied to no household
    inv_a: uuid.UUID         # pending proposal on doc_a (hh_a)
    inv_b: uuid.UUID         # pending proposal on doc_b (hh_b)
    inv_firm: uuid.UUID      # pending proposal on a firm document: tied to no household


def _bill(session, tenant_id, household_id, revenue_id, name):
    account = make_account(session, tenant_id, normal_balance=NormalBalance.credit, gl_code="2100", name=f"{name}-acct")
    client = billing_dao.create_client(session, tenant_id=tenant_id, household_id=household_id, name=name)
    billing_dao.link_account(session, client_id=client.id, account_id=account.id, linked_on=date(2026, 1, 1))
    billing_dao.record_valuation(session, account_id=account.id, as_of=date(2026, 9, 30), market_value_minor=120_000_000, source="test")
    schedule = billing_dao.create_fee_schedule(session, tenant_id=tenant_id, name=f"{name}-schedule", revenue_account_id=revenue_id)
    billing_dao.add_schedule_version(
        session, schedule_id=schedule.id, version=1, method=FeeMethod.graduated,
        valid_from=date(2026, 1, 1), valid_until=None, tiers=(Tier(None, Decimal("100")),),
    )
    billing_dao.assign_schedule(session, household_id=household_id, schedule_id=schedule.id, valid_from=date(2026, 1, 1), valid_until=None)
    result = billing_dao.run_household_fee(
        session, tenant_id=tenant_id, household_id=household_id, period_start=date(2026, 7, 1), period_end=date(2026, 9, 30),
    )
    session.commit()
    return account.id, result.calculation


def _proposal(session, tenant_id, document_id, debit, credit) -> uuid.UUID:
    invocation = record_invocation(session, InvocationRecord(
        tenant_id=tenant_id, session_id=f"s-{uuid.uuid4().hex[:6]}", tool_name="compare_contract_to_billing", tool_version="1",
        model=MODEL, input={"document_id": str(document_id)}, result_amount_minor=100, result_currency="CAD",
        proposed_entries=(EntryInput(debit, Direction.debit, 100), EntryInput(credit, Direction.credit, 100)),
    ))
    session.commit()
    return invocation.id


def make_k_world(session, tenant_id) -> KWorld:
    w = make_leak_world(session, tenant_id)
    revenue = make_account(session, tenant_id, normal_balance=NormalBalance.credit, gl_code="4000", name="Advisory Fee Revenue")
    ops = make_account(session, tenant_id, normal_balance=NormalBalance.credit, gl_code="4100", name="Firm ops")
    acct_a, calc_a = _bill(session, tenant_id, w.hh_a, revenue.id, "a")
    acct_b, calc_b = _bill(session, tenant_id, w.hh_b, revenue.id, "b")
    post_firm = insert_raw_posting(session, tenant_id, [(revenue.id, Direction.debit, 100), (ops.id, Direction.credit, 100)])
    session.commit()
    return KWorld(
        w=w, calc_a=calc_a.id, calc_b=calc_b.id, post_a=calc_a.posting_id, post_b=calc_b.posting_id, post_firm=post_firm,
        inv_a=_proposal(session, tenant_id, w.doc_a, acct_a, revenue.id),
        inv_b=_proposal(session, tenant_id, w.doc_b, acct_b, revenue.id),
        inv_firm=_proposal(session, tenant_id, w.doc_firm, revenue.id, ops.id),
    )


@pytest.fixture(autouse=True)
def _demo_off(monkeypatch):
    monkeypatch.setattr(config, "DEMO_MODE", False)


@pytest.fixture()
def k(db_session, tenant_id) -> KWorld:
    return make_k_world(db_session, tenant_id)


def _as(db_session, user) -> dict[str, str]:
    return _headers(db_session, user)


def _ids(response, key="id") -> set[str]:
    body = response.json()
    items = body["items"] if isinstance(body, dict) else body
    return {item[key] for item in items}


# ---- postings -------------------------------------------------------------------------------------------------------

def test_posting_list_is_scoped_by_book(client, db_session, k):
    w = k.w
    expected = {
        w.advisor_a: {k.post_a}, w.advisor_b: {k.post_b}, w.advisor_c: set(),
        w.billing: {k.post_a, k.post_b, k.post_firm}, w.compliance: {k.post_a, k.post_b, k.post_firm},
    }
    for user, want in expected.items():
        r = client.get("/postings", headers=_as(db_session, user))
        assert r.status_code == 200, r.text
        assert _ids(r) == {str(p) for p in want}


def test_posting_detail_foreign_and_firm_only_are_404_like_missing(client, db_session, k):
    headers = _as(db_session, k.w.advisor_a)
    assert client.get(f"/postings/{k.post_a}", headers=headers).status_code == 200
    foreign = client.get(f"/postings/{k.post_b}", headers=headers)
    firm_only = client.get(f"/postings/{k.post_firm}", headers=headers)
    missing = client.get(f"/postings/{uuid.uuid4()}", headers=headers)
    assert foreign.status_code == firm_only.status_code == missing.status_code == 404
    assert foreign.json()["type"] == missing.json()["type"]
    assert client.get(f"/postings/{k.post_firm}", headers=_as(db_session, k.w.billing)).status_code == 200


def test_posting_routes_refuse_admin_and_unauthenticated(client, db_session, k):
    assert client.get("/postings", headers=_as(db_session, k.w.admin)).status_code == 403
    assert client.get(f"/postings/{k.post_a}", headers=_as(db_session, k.w.admin)).status_code == 403
    assert client.get("/postings").status_code == 401
    assert client.get(f"/postings/{k.post_a}").status_code == 401


@pytest.mark.parametrize("persona", ["advisor_a", "compliance", "admin"])
def test_reversal_is_billing_ops_only(client, db_session, k, persona):
    r = client.post(f"/postings/{k.post_a}/reversal", headers={**_as(db_session, getattr(k.w, persona)), "Idempotency-Key": "k-rev"})
    assert r.status_code == 403


# ---- fee calculations and fee runs ----------------------------------------------------------------------------------

def test_fee_calculation_read_is_scoped(client, db_session, k):
    headers = _as(db_session, k.w.advisor_a)
    assert client.get(f"/fee-calculations/{k.calc_a}", headers=headers).status_code == 200
    assert client.get(f"/fee-calculations/{k.calc_b}", headers=headers).status_code == 404
    assert client.get(f"/fee-calculations/{k.calc_b}", headers=_as(db_session, k.w.billing)).status_code == 200
    for denied in (k.w.compliance, k.w.admin):
        assert client.get(f"/fee-calculations/{k.calc_a}", headers=_as(db_session, denied)).status_code == 403
    assert client.get(f"/fee-calculations/{k.calc_a}").status_code == 401


def _run(client, headers, household_id):
    return client.post(
        "/fee-runs", headers={**headers, "Idempotency-Key": f"k-{uuid.uuid4().hex[:6]}"},
        json={"household_id": str(household_id), "period_start": "2026-10-01", "period_end": "2026-12-31"},
    )


def test_fee_run_is_scoped_and_role_gated(client, db_session, k):
    # a fee run posts directly, so it takes approve_fee (L): an advisor is refused, their own household included
    for denied in (k.w.advisor_a, k.w.compliance, k.w.admin):
        assert _run(client, _as(db_session, denied), k.w.hh_a).status_code == 403
    assert _run(client, {}, k.w.hh_a).status_code == 401


# ---- GL exports -----------------------------------------------------------------------------------------------------

def test_gl_exports_are_for_billing_ops_and_compliance_only(client, db_session, k):
    body = {"period_start": "2026-07-01", "period_end": "2026-09-30", "currency": "CAD"}
    for denied in (k.w.advisor_a, k.w.admin):
        assert client.post("/gl-exports", headers=_as(db_session, denied), json=body).status_code == 403
        assert client.get(f"/gl-exports/{uuid.uuid4()}.csv", headers=_as(db_session, denied)).status_code == 403
    assert client.post("/gl-exports", json=body).status_code == 401
    for allowed in (k.w.billing, k.w.compliance):
        assert client.get(f"/gl-exports/{uuid.uuid4()}.csv", headers=_as(db_session, allowed)).status_code == 404


# ---- tool invocations (N26) -----------------------------------------------------------------------------------------

def test_invocation_list_is_scoped_by_book(client, db_session, k):
    w = k.w
    expected = {
        w.advisor_a: {k.inv_a}, w.advisor_b: {k.inv_b}, w.advisor_c: set(),
        w.billing: {k.inv_a, k.inv_b, k.inv_firm}, w.compliance: {k.inv_a, k.inv_b, k.inv_firm},
    }
    for user, want in expected.items():
        r = client.get("/tool-invocations", headers=_as(db_session, user))
        assert r.status_code == 200, r.text
        assert _ids(r) == {str(i) for i in want}


def test_invocation_list_cannot_read_another_callers_session(client, db_session, k):
    """N26: ?session_id= is a filter on top of the scope, never a way around it."""
    session_b = client.get("/tool-invocations", headers=_as(db_session, k.w.billing)).json()
    foreign = next(i for i in session_b if i["id"] == str(k.inv_b))["session_id"]
    r = client.get("/tool-invocations", params={"session_id": foreign}, headers=_as(db_session, k.w.advisor_a))
    assert r.status_code == 200 and r.json() == []


def test_invocation_routes_refuse_admin_and_unauthenticated(client, db_session, k):
    assert client.get("/tool-invocations", headers=_as(db_session, k.w.admin)).status_code == 403
    assert client.get("/tool-invocations").status_code == 401
    assert client.post(f"/tool-invocations/{k.inv_a}/decision", json={"decision": "rejected"}).status_code == 401


@pytest.mark.parametrize("persona", ["advisor_a", "advisor_b", "compliance", "admin"])
def test_only_billing_ops_decides_a_proposal(client, db_session, k, persona):
    r = client.post(f"/tool-invocations/{k.inv_a}/decision", headers=_as(db_session, getattr(k.w, persona)), json={"decision": "rejected"})
    assert r.status_code == 403
    assert client.post(f"/tool-invocations/{k.inv_a}/decision", headers=_as(db_session, k.w.billing), json={"decision": "rejected"}).status_code == 201


# ---- the public demo is unchanged -----------------------------------------------------------------------------------

def test_demo_caller_still_sees_everything(client, monkeypatch, k):
    monkeypatch.setattr(config, "DEMO_MODE", True)
    assert _ids(client.get("/postings")) == {str(k.post_a), str(k.post_b), str(k.post_firm)}
    assert _ids(client.get("/tool-invocations")) == {str(k.inv_a), str(k.inv_b), str(k.inv_firm)}
    assert client.get(f"/postings/{k.post_firm}").status_code == 200
    assert client.get(f"/fee-calculations/{k.calc_b}").status_code == 200


# ---- chat feedback and timing belong to the turn's author (users, not only guests) ----------------------------------------

def test_feedback_and_timing_refuse_another_users_turn(client, db_session, tenant_id, k):
    from app.assistant.models import ChatOutcome, ChatTurn

    turn = ChatTurn(tenant_id=tenant_id, session_id="s-own", question_redacted="q", answer_redacted="a", citations=[], retrieved=[],
                    outcome=ChatOutcome.answered, model_id="m", prompt_version="p", graph_version="v2", user_id=k.w.advisor_a.id,
                    input_tokens=0, output_tokens=0, latency_ms=1)
    db_session.add(turn)
    db_session.commit()
    mine, theirs = _as(db_session, k.w.advisor_a), _as(db_session, k.w.advisor_b)
    assert client.post(f"/chat/turns/{turn.id}/feedback", headers=theirs, json={"rating": "up"}).status_code == 404
    assert client.post(f"/chat/turns/{turn.id}/timing", headers=theirs, json={"ttfb_ms": 10}).status_code == 404
    assert client.post(f"/chat/turns/{turn.id}/feedback", headers=mine, json={"rating": "up"}).status_code == 201
