from datetime import date
from decimal import Decimal

import pytest

from app.billing import dao as billing_dao
from app.billing.fee_math import Tier
from app.billing.types import FeeMethod
from app.contracts import dao as contracts_dao
from app.contracts.compare import compare_contract_to_billing
from app.contracts.errors import ContractNotComparable
from app.documents import dao as documents_dao
from app.documents.models import Document
from app.documents.types import DocumentScope, DocumentType
from app.ledger.types import NormalBalance
from tests.support import build_fee_scenario, make_account, make_tenant
from tests.test_contracts_compare import _contract


ON = date(2026, 9, 30)


def _household_b(db_session, tenant_id):
    """250M on 2026-08-31, two tiers: distinguishable from build_fee_scenario in every figure."""
    # Build household B with different valuations and a different fee schedule
    revenue_b = make_account(
        db_session, tenant_id, normal_balance=NormalBalance.credit, gl_code="4000", name="B Advisory Fee Revenue"
    )
    acct_b1 = make_account(db_session, tenant_id, normal_balance=NormalBalance.credit, gl_code="2100")
    acct_b2 = make_account(db_session, tenant_id, normal_balance=NormalBalance.credit, gl_code="2100")
    household_b = billing_dao.create_household(db_session, tenant_id=tenant_id, name="Household B")
    client_b1 = billing_dao.create_client(db_session, tenant_id=tenant_id, household_id=household_b.id, name="B Client 1")
    client_b2 = billing_dao.create_client(db_session, tenant_id=tenant_id, household_id=household_b.id, name="B Client 2")
    billing_dao.link_account(db_session, client_id=client_b1.id, account_id=acct_b1.id, linked_on=date(2026, 1, 1))
    billing_dao.link_account(db_session, client_id=client_b2.id, account_id=acct_b2.id, linked_on=date(2026, 6, 1))
    # B's latest valuation is 2026-08-31 (differs from A's 2026-09-30)
    billing_dao.record_valuation(db_session, account_id=acct_b1.id, as_of=date(2026, 8, 31),
                                 market_value_minor=200_000_000, source="test")
    billing_dao.record_valuation(db_session, account_id=acct_b2.id, as_of=date(2026, 8, 31),
                                 market_value_minor=50_000_000, source="test")
    schedule_b = billing_dao.create_fee_schedule(db_session, tenant_id=tenant_id, name="B Schedule",
                                                 revenue_account_id=revenue_b.id)
    billing_dao.add_schedule_version(
        db_session, schedule_id=schedule_b.id, version=1, method=FeeMethod.graduated,
        valid_from=date(2026, 1, 1), valid_until=None,
        tiers=(Tier(150_000_000, Decimal("100")), Tier(None, Decimal("50"))),
    )
    billing_dao.assign_schedule(
        db_session, household_id=household_b.id, schedule_id=schedule_b.id,
        valid_from=date(2026, 1, 1), valid_until=None,
    )

    db_session.commit()
    return household_b.id, (acct_b1.id, acct_b2.id), revenue_b.id


def _move(db_session, document_id, household_id):
    documents_dao.place_document(db_session, document_id, DocumentScope.client, household_id, "billing:test")
    db_session.commit()


def test_reassigned_document_bills_new_household(db_session, tenant_id):
    scenario_a = build_fee_scenario(db_session, tenant_id)
    document_id = _contract(db_session, tenant_id, scenario_a.household_id)
    before = compare_contract_to_billing(db_session, tenant_id=tenant_id, document_id=document_id, as_of=ON)
    assert before.household_id == scenario_a.household_id
    assert before.household_value_minor == 180_000_000

    household_b, accounts_b, revenue_b = _household_b(db_session, tenant_id)
    _move(db_session, document_id, household_b)

    after = compare_contract_to_billing(db_session, tenant_id=tenant_id, document_id=document_id,
                                        as_of=date(2026, 8, 31))
    assert after.household_id == household_b
    assert after.household_value_minor == 250_000_000
    assert after.billing_annual_fee == Decimal("2000000")
    assert after.first_account_id in accounts_b
    assert after.revenue_account_id == revenue_b
    assert list(after.billing_tiers) == [Tier(150_000_000, Decimal("100")), Tier(None, Decimal("50"))]

    latest = compare_contract_to_billing(db_session, tenant_id=tenant_id, document_id=document_id)
    assert latest.as_of == date(2026, 8, 31)


def test_placement_in_another_tenants_household_is_not_comparable(db_session, tenant_id):
    scenario = build_fee_scenario(db_session, tenant_id)
    document_id = _contract(db_session, tenant_id, scenario.household_id)
    other = build_fee_scenario(db_session, make_tenant(db_session))
    _move(db_session, document_id, other.household_id)
    with pytest.raises(ContractNotComparable, match="fund-level agreement"):
        compare_contract_to_billing(db_session, tenant_id=tenant_id, document_id=document_id, as_of=ON)


def test_document_without_placement_is_not_comparable(db_session, tenant_id):
    scenario = build_fee_scenario(db_session, tenant_id)
    document = Document(tenant_id=tenant_id, document_key="no-placement", doc_type=DocumentType.contract,
                        title="No Placement", source_url=None, household_id=scenario.household_id)
    db_session.add(document)
    db_session.commit()
    with pytest.raises(ContractNotComparable, match="fund-level agreement"):
        compare_contract_to_billing(db_session, tenant_id=tenant_id, document_id=document.id, as_of=ON)


def test_terms_view_household_follows_current_placement(db_session, tenant_id):
    # Document extracted under household A; terms_view reports A.
    scenario_a = build_fee_scenario(db_session, tenant_id)
    document_id = _contract(db_session, tenant_id, scenario_a.household_id)

    before = contracts_dao.terms_view(db_session, tenant_id, document_id, ON)
    assert before.household is not None
    assert before.household[0] == scenario_a.household_id
    assert before.schedule is not None and before.schedule.tiers

    # Reassignment: current placement moves to household B.
    household_b, _, _ = _household_b(db_session, tenant_id)
    _move(db_session, document_id, household_b)

    after = contracts_dao.terms_view(db_session, tenant_id, document_id, ON)
    assert after.household is not None
    assert after.household[0] == household_b
    assert after.household[0] != scenario_a.household_id
    assert after.schedule is not None and len(after.schedule.tiers) == 2
    assert after.schedule.tiers != before.schedule.tiers


def test_compare_firm_or_unassigned_document_not_comparable(db_session, tenant_id):
    scenario = build_fee_scenario(db_session, tenant_id)

    # Firm placement -> not comparable (exact existing message).
    firm_doc_id = _contract(db_session, tenant_id, scenario.household_id, key="firm-doc")
    documents_dao.place_document(
        db_session, firm_doc_id, DocumentScope.firm, None, "billing:test",
    )
    db_session.commit()
    with pytest.raises(
        ContractNotComparable, match="fund-level agreement",
    ):
        compare_contract_to_billing(
            db_session, tenant_id=tenant_id, document_id=firm_doc_id, as_of=ON,
        )

    # Unassigned placement -> not comparable (exact existing message).
    unassigned_doc_id = _contract(db_session, tenant_id, None, key="unassigned-doc")
    with pytest.raises(
        ContractNotComparable, match="fund-level agreement",
    ):
        compare_contract_to_billing(
            db_session, tenant_id=tenant_id, document_id=unassigned_doc_id, as_of=ON,
        )
