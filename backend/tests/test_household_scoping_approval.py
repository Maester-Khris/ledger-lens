"""Task 11: a fee correction can't be approved once its document has left the household it was computed for."""
import uuid

import pytest
from sqlalchemy import select

from app import config
from app.documents import dao as documents_dao
from app.documents.types import DocumentScope
from app.governance.dao import InvocationRecord, record_invocation
from app.governance.models import GuestToolDecision, ToolInvocation, ToolInvocationDecision
from app.ledger.dao import EntryInput
from app.ledger.types import Direction
from app.reporting import dashboard
from tests.support import build_fee_scenario
from tests.test_contracts_compare import _contract
from tests.test_governance import MODEL
from tests.test_guest_decisions_api import _compare_as, _guest

pytestmark = pytest.mark.usefixtures("as_billing_ops")


@pytest.fixture()
def proposal(db_session, tenant_id):
    """(document_id, invocation_id) of a real comparison proposal made while the document is in household A."""
    scenario = build_fee_scenario(db_session, tenant_id)
    document_id = _contract(db_session, tenant_id, scenario.household_id)
    _compare_as(db_session, tenant_id, document_id, None)
    invocation = db_session.scalars(select(ToolInvocation).where(ToolInvocation.tenant_id == tenant_id)).one()
    assert invocation.approval_required
    return scenario, document_id, invocation.id


def _place(db_session, document_id, scope, household_id=None):
    documents_dao.place_document(db_session, document_id, scope, household_id, "billing:test")
    db_session.commit()


def _decide(client, invocation_id, decision="approved", headers=None):
    return client.post(f"/tool-invocations/{invocation_id}/decision", headers=headers or {}, json={"decision": decision})


def _assert_refused_and_pending(client, db_session, invocation_id):
    response = _decide(client, invocation_id)
    assert response.status_code == 409, response.text
    assert "placement-changed" in response.text
    db_session.rollback()
    assert db_session.get(ToolInvocationDecision, invocation_id) is None
    pending = client.get("/tool-invocations", params={"pending": True}).json()
    assert str(invocation_id) in [i["id"] for i in pending]


def test_approval_posts_when_the_document_did_not_move(client, proposal):
    _, _, invocation_id = proposal
    response = _decide(client, invocation_id)
    assert response.status_code == 201
    assert response.json()["posting_id"] is not None


def test_approval_is_refused_after_a_move_to_another_household(client, db_session, tenant_id, proposal):
    _, document_id, invocation_id = proposal
    other = build_fee_scenario(db_session, tenant_id)
    _place(db_session, document_id, DocumentScope.client, other.household_id)
    _assert_refused_and_pending(client, db_session, invocation_id)


@pytest.mark.parametrize("scope", [DocumentScope.firm, DocumentScope.unassigned])
def test_approval_is_refused_after_the_document_stops_being_a_client_document(client, db_session, proposal, scope):
    _, document_id, invocation_id = proposal
    _place(db_session, document_id, scope)
    _assert_refused_and_pending(client, db_session, invocation_id)


def test_rejection_is_allowed_after_a_move(client, db_session, tenant_id, proposal):
    _, document_id, invocation_id = proposal
    other = build_fee_scenario(db_session, tenant_id)
    _place(db_session, document_id, DocumentScope.client, other.household_id)
    response = _decide(client, invocation_id, "rejected")
    assert response.status_code == 201
    assert response.json()["posting_id"] is None


def test_a_demo_guest_approval_is_refused_after_a_move(client, db_session, tenant_id, monkeypatch):
    monkeypatch.setattr(config, "DEMO_MODE", True)
    dashboard._cache.clear()
    scenario = build_fee_scenario(db_session, tenant_id)
    document_id = _contract(db_session, tenant_id, scenario.household_id)
    headers = _guest(client)
    guest = uuid.UUID(headers["X-Guest-Id"])
    _compare_as(db_session, tenant_id, document_id, guest)
    invocation_id = db_session.scalars(select(ToolInvocation.id).where(ToolInvocation.tenant_id == tenant_id)).one()
    other = build_fee_scenario(db_session, tenant_id)
    _place(db_session, document_id, DocumentScope.client, other.household_id)

    response = _decide(client, invocation_id, headers=headers)
    assert response.status_code == 409, response.text
    assert "placement-changed" in response.text
    db_session.rollback()
    assert db_session.get(GuestToolDecision, (guest, invocation_id)) is None
    dashboard._cache.clear()


def test_approval_posts_after_the_document_moves_away_and_back(client, db_session, tenant_id, proposal):
    scenario, document_id, invocation_id = proposal
    other = build_fee_scenario(db_session, tenant_id)
    _place(db_session, document_id, DocumentScope.client, other.household_id)
    _place(db_session, document_id, DocumentScope.client, scenario.household_id)
    assert _decide(client, invocation_id).status_code == 201


def test_another_tools_proposal_is_unaffected_by_placement(client, db_session, tenant_id):
    scenario = build_fee_scenario(db_session, tenant_id)
    document_id = _contract(db_session, tenant_id, scenario.household_id)
    invocation = record_invocation(db_session, InvocationRecord(
        tenant_id=tenant_id, session_id="s", tool_name="other_tool", tool_version="1.0.0", model=MODEL,
        input={"document_id": str(document_id)}, result_amount_minor=1_000, result_currency="CAD",
        proposed_entries=(EntryInput(scenario.client_account_ids[0], Direction.debit, 1_000),
                          EntryInput(scenario.revenue_account_id, Direction.credit, 1_000)),
    ))
    _place(db_session, document_id, DocumentScope.firm)
    assert _decide(client, invocation.id).status_code == 201


def test_approval_is_refused_when_the_named_document_does_not_exist(client, db_session, tenant_id):
    scenario = build_fee_scenario(db_session, tenant_id)
    invocation = record_invocation(db_session, InvocationRecord(
        tenant_id=tenant_id, session_id="s", tool_name="compare_contract_to_billing", tool_version="1.0.0", model=MODEL,
        input={"document_id": str(uuid.uuid4())}, result_amount_minor=1_000, result_currency="CAD",
        proposed_entries=(EntryInput(scenario.client_account_ids[0], Direction.debit, 1_000),
                          EntryInput(scenario.revenue_account_id, Direction.credit, 1_000)),
    ))
    _assert_refused_and_pending(client, db_session, invocation.id)
