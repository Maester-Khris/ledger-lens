from datetime import date
from decimal import Decimal

from app.ports.accounting import CreditLine, CreditMemoRequest, RefundReceiptRequest
from app.ports.qbo.mapper import credit_memo_payload, parse_document, refund_receipt_payload

LINE = CreditLine(description="Fee credit Q4", amount=Decimal("12.50"), item_ref="7")
EXPECTED_LINE = {"DetailType": "SalesItemLineDetail", "Amount": 12.5, "Description": "Fee credit Q4", "SalesItemLineDetail": {"ItemRef": {"value": "7"}, "Qty": 1, "UnitPrice": 12.5}}


def test_credit_memo_payload() -> None:
    req = CreditMemoRequest(idempotency_key="k1", customer_ref="58", txn_date=date(2026, 12, 16), lines=(LINE,), memo="Q4 correction")
    assert credit_memo_payload(req) == {"CustomerRef": {"value": "58"}, "TxnDate": "2026-12-16", "PrivateNote": "Q4 correction", "Line": [EXPECTED_LINE]}


def test_credit_memo_payload_without_memo_and_with_two_lines() -> None:
    second = CreditLine(description="Fee credit Q4 b", amount=Decimal("3"), item_ref="8")
    p = credit_memo_payload(CreditMemoRequest(idempotency_key="k1", customer_ref="58", txn_date=date(2026, 12, 16), lines=(LINE, second)))
    assert "PrivateNote" not in p and len(p["Line"]) == 2
    assert p["Line"][1]["Amount"] == 3.0 and p["Line"][1]["SalesItemLineDetail"]["ItemRef"] == {"value": "8"}


def test_refund_receipt_payload_adds_the_deposit_account() -> None:
    req = RefundReceiptRequest(idempotency_key="k2", customer_ref="58", txn_date=date(2026, 12, 16), lines=(LINE,), deposit_to_account_ref="35")
    assert refund_receipt_payload(req) == {"CustomerRef": {"value": "58"}, "TxnDate": "2026-12-16", "DepositToAccountRef": {"value": "35"}, "Line": [EXPECTED_LINE]}


def test_parse_document() -> None:
    d = parse_document("credit_memo", {"CreditMemo": {"Id": "146", "SyncToken": "0", "TotalAmt": 12.5, "TxnDate": "2026-12-16"}, "time": "x"})
    assert (d.kind, d.external_id, d.sync_token, d.total, d.txn_date) == ("credit_memo", "146", "0", Decimal("12.5"), date(2026, 12, 16))
    r = parse_document("refund_receipt", {"RefundReceipt": {"Id": "9", "SyncToken": "2", "TotalAmt": 3, "TxnDate": "2026-12-17"}})
    assert r.kind == "refund_receipt" and r.sync_token == "2" and r.total == Decimal("3")
