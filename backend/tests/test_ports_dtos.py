from datetime import date, datetime, timezone
from decimal import Decimal

import pytest

from app.ports.accounting import AccountingDocument, AccountingPort, CreditLine, CreditMemoRequest, RefundReceiptRequest
from app.ports.crm import CrmEvent, CrmNote, CrmPort, CrmRecord, CrmTask
from app.ports.errors import PortValidationError
from app.ports.valuation import Holding, ValuationPort

LINE = CreditLine(description="Fee credit Q4", amount=Decimal("12.50"), item_ref="7")
UTC = timezone.utc


def memo(**kw: object) -> CreditMemoRequest:
    base: dict[str, object] = dict(idempotency_key="k1", customer_ref="58", txn_date=date(2026, 12, 16), lines=(LINE,))
    return CreditMemoRequest(**{**base, **kw})  # type: ignore[arg-type]


def test_credit_memo_valid_and_frozen() -> None:
    m = memo()
    assert m.memo is None and m.lines == (LINE,)
    with pytest.raises(Exception):
        m.customer_ref = "x"  # type: ignore[misc]


@pytest.mark.parametrize("kw", [{"lines": ()}, {"idempotency_key": " "}, {"customer_ref": ""}])
def test_credit_memo_rejects_bad_input(kw: dict[str, object]) -> None:
    with pytest.raises(PortValidationError):
        memo(**kw)


@pytest.mark.parametrize("amount", [Decimal("0"), Decimal("-1.00")])
def test_credit_line_amount_must_be_positive(amount: Decimal) -> None:
    with pytest.raises(PortValidationError):
        CreditLine(description="x", amount=amount, item_ref="7")


def test_refund_receipt_needs_deposit_account() -> None:
    ok = RefundReceiptRequest(idempotency_key="k", customer_ref="58", txn_date=date(2026, 12, 16), lines=(LINE,), deposit_to_account_ref="35")
    assert ok.deposit_to_account_ref == "35"
    with pytest.raises(PortValidationError):
        RefundReceiptRequest(idempotency_key="k", customer_ref="58", txn_date=date(2026, 12, 16), lines=(LINE,), deposit_to_account_ref="")


def test_ports_are_runtime_checkable() -> None:
    class A:
        def create_credit_memo(self, req): ...
        def create_refund_receipt(self, req): ...

    class C:
        def create_task(self, task): ...
        def add_note(self, note): ...
        def parse_webhook(self, method, uri, headers, body, *, now_ms): ...

    class V:
        def get_holdings(self, household_ref): ...

    assert isinstance(A(), AccountingPort) and isinstance(C(), CrmPort) and isinstance(V(), ValuationPort)
    assert not isinstance(object(), AccountingPort) and not isinstance(object(), CrmPort)


def test_crm_dtos_require_aware_datetimes_and_subject() -> None:
    due = datetime(2026, 12, 20, 15, 0, tzinfo=UTC)
    assert CrmTask(subject="Call", due_at=due).contact_ref is None
    with pytest.raises(PortValidationError):
        CrmTask(subject=" ", due_at=due)
    with pytest.raises(PortValidationError):
        CrmTask(subject="Call", due_at=datetime(2026, 12, 20, 15, 0))
    with pytest.raises(PortValidationError):
        CrmNote(body="", occurred_at=due)
    with pytest.raises(PortValidationError):
        CrmNote(body="x", occurred_at=datetime(2026, 12, 20))
    assert CrmRecord(kind="task", external_id="1").kind == "task"
    ev = CrmEvent(type="crm.contact.creation", external_id="9", effective_at=due, source="hubspot", raw_hash="abc123abc123")
    assert ev.source == "hubspot"


def test_accounting_document_and_holding_shapes() -> None:
    d = AccountingDocument(kind="credit_memo", external_id="146", sync_token="0", total=Decimal("12.5"), txn_date=date(2026, 12, 16))
    assert d.kind == "credit_memo"
    h = Holding(symbol="XEQT", quantity=Decimal("10"), market_value=Decimal("310.20"), currency="CAD")
    assert h.currency == "CAD"
