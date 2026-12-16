"""QBO mapper for request/response translation."""
from datetime import date
from decimal import Decimal
from typing import Any, Mapping

from typing_extensions import Literal

from app.ports.accounting import AccountingDocument, CreditLine, CreditMemoRequest, RefundReceiptRequest
from app.ports.errors import PortValidationError

def _line_to_qbo(line: CreditLine) -> dict[str, Any]:
    """Convert a CreditLine to a QBO line item."""
    return {
        "DetailType": "SalesItemLineDetail",
        "Amount": float(line.amount),
        "Description": line.description,
        "SalesItemLineDetail": {
            "ItemRef": {"value": line.item_ref},
            "Qty": 1,
            "UnitPrice": float(line.amount),
        },
    }

def credit_memo_payload(req: CreditMemoRequest) -> dict[str, Any]:
    """Build a QBO CreditMemo payload from a CreditMemoRequest."""
    payload: dict[str, Any] = {
        "CustomerRef": {"value": req.customer_ref},
        "TxnDate": req.txn_date.isoformat(),
        "Line": [_line_to_qbo(line) for line in req.lines],
    }
    if req.memo is not None:
        payload["PrivateNote"] = req.memo
    return payload

def refund_receipt_payload(req: RefundReceiptRequest) -> dict[str, Any]:
    """Build a QBO RefundReceipt payload from a RefundReceiptRequest."""
    payload: dict[str, Any] = {
        "CustomerRef": {"value": req.customer_ref},
        "TxnDate": req.txn_date.isoformat(),
        "DepositToAccountRef": {"value": req.deposit_to_account_ref},
        "Line": [_line_to_qbo(line) for line in req.lines],
    }
    if req.memo is not None:
        payload["PrivateNote"] = req.memo
    return payload

def parse_document(kind: Literal["credit_memo", "refund_receipt"], data: Mapping[str, Any]) -> AccountingDocument:
    """Parse a QBO response into an AccountingDocument."""
    entity_key = "CreditMemo" if kind == "credit_memo" else "RefundReceipt"
    entity = data.get(entity_key)
    if entity is None:
        raise PortValidationError(f"Missing {entity_key} in response")

    return AccountingDocument(
        kind=kind,
        external_id=str(entity["Id"]),
        sync_token=str(entity["SyncToken"]),
        total=Decimal(str(entity["TotalAmt"])),
        txn_date=date.fromisoformat(entity["TxnDate"]),
    )
