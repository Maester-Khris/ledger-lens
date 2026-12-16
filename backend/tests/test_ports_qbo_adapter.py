import json
from datetime import date
from decimal import Decimal

import pytest

from app.ports.accounting import AccountingPort, CreditLine, CreditMemoRequest, RefundReceiptRequest
from app.ports.errors import PortAuthError, PortUnavailable, PortValidationError
from app.ports.http import HttpRequest, HttpResponse
from app.ports.qbo.adapter import QboAccounting
from app.ports.qbo.mapper import credit_memo_payload, refund_receipt_payload

BASE = "https://sandbox-quickbooks.api.intuit.com/v3/company/9341"
LINE = CreditLine(description="Fee credit Q4", amount=Decimal("12.50"), item_ref="7")
MEMO = CreditMemoRequest(idempotency_key="k1", customer_ref="58", txn_date=date(2026, 12, 16), lines=(LINE,))
REFUND = RefundReceiptRequest(idempotency_key="k2", customer_ref="58", txn_date=date(2026, 12, 16), lines=(LINE,), deposit_to_account_ref="35")
OK_MEMO = {"CreditMemo": {"Id": "146", "SyncToken": "0", "TotalAmt": 12.5, "TxnDate": "2026-12-16"}}
OK_REFUND = {"RefundReceipt": {"Id": "9", "SyncToken": "0", "TotalAmt": 12.5, "TxnDate": "2026-12-16"}}
FAULT_400 = {"Fault": {"Error": [{"Message": "Invalid Reference Id", "Detail": "Object not found", "code": "2500"}], "type": "ValidationFault"}}


def scripted(*replies: tuple[int, object]) -> tuple[list[HttpRequest], object]:
    seen: list[HttpRequest] = []
    queue = list(replies)

    def send(req: HttpRequest) -> HttpResponse:
        seen.append(req)
        status, body = queue.pop(0)
        return HttpResponse(status, {}, json.dumps(body).encode())

    return seen, send


def adapter(send: object, **kw: object) -> QboAccounting:
    return QboAccounting(send, realm_id="9341", access_token=lambda: "AT", base_delay=0, **kw)  # type: ignore[arg-type]


def test_is_an_accounting_port() -> None:
    assert isinstance(adapter(lambda r: None), AccountingPort)


def test_create_credit_memo_request_shape_and_result() -> None:
    seen, send = scripted((200, OK_MEMO))
    doc = adapter(send).create_credit_memo(MEMO)
    r = seen[0]
    assert r.method == "POST" and r.url == f"{BASE}/creditmemo?minorversion=75&requestid=k1"
    assert r.headers["Authorization"] == "Bearer AT" and r.headers["Accept"] == "application/json" and r.headers["Content-Type"] == "application/json"
    assert json.loads(r.body) == credit_memo_payload(MEMO)
    assert (doc.kind, doc.external_id, doc.sync_token) == ("credit_memo", "146", "0")


def test_create_refund_receipt_uses_its_own_endpoint() -> None:
    seen, send = scripted((200, OK_REFUND))
    doc = adapter(send).create_refund_receipt(REFUND)
    assert seen[0].url == f"{BASE}/refundreceipt?minorversion=75&requestid=k2"
    assert json.loads(seen[0].body) == refund_receipt_payload(REFUND)
    assert doc.kind == "refund_receipt"


def test_requestid_is_url_encoded() -> None:
    seen, send = scripted((200, OK_MEMO))
    key = CreditMemoRequest(idempotency_key="a b/c", customer_ref="58", txn_date=date(2026, 12, 16), lines=(LINE,))
    adapter(send).create_credit_memo(key)
    assert seen[0].url.endswith("requestid=a%20b%2Fc")


def test_transient_errors_are_retried_with_the_same_request_id() -> None:
    seen, send = scripted((503, {}), (429, {}), (200, OK_MEMO))
    assert adapter(send).create_credit_memo(MEMO).external_id == "146"
    assert len(seen) == 3 and len({r.url for r in seen}) == 1


def test_gives_up_after_the_configured_attempts() -> None:
    seen, send = scripted((503, {}), (503, {}))
    with pytest.raises(PortUnavailable):
        adapter(send, attempts=2).create_credit_memo(MEMO)
    assert len(seen) == 2


@pytest.mark.parametrize("status,body,exc", [(400, FAULT_400, PortValidationError), (401, {"fault": {"error": [{"message": "AuthenticationFailed"}]}}, PortAuthError)])
def test_permanent_errors_are_not_retried(status: int, body: object, exc: type[Exception]) -> None:
    seen, send = scripted((status, body))
    with pytest.raises(exc):
        adapter(send).create_credit_memo(MEMO)
    assert len(seen) == 1
