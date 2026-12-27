"""QBO accounting adapter."""

import json
import urllib.parse
from typing import Any, Callable, Literal

from app.ports.accounting import AccountingDocument, CreditMemoRequest, RefundReceiptRequest
from app.ports.errors import PortUnavailable, PortRateLimited
from app.ports.http import HttpRequest, HttpResponse
from app.ports.qbo.faults import raise_for_response
from app.ports.qbo.mapper import credit_memo_payload, parse_document, refund_receipt_payload
from app.retry import call_with_retries


class QboAccounting:
    """QuickBooks Online accounting adapter."""

    def __init__(
        self,
        send: Callable[[HttpRequest], HttpResponse],
        *,
        realm_id: str,
        access_token: Callable[[], str],
        base_url: str = "https://sandbox-quickbooks.api.intuit.com",
        minorversion: int = 75,
        attempts: int = 3,
        base_delay: float = 0.5,
    ) -> None:
        self.send = send
        self.realm_id = realm_id
        self.access_token = access_token
        self.base_url = base_url
        self.minorversion = minorversion
        self.attempts = attempts
        self.base_delay = base_delay

    def _make_request(self, method: str, endpoint: str, idempotency_key: str, payload: dict) -> HttpResponse:
        url = f"{self.base_url}/v3/company/{self.realm_id}/{endpoint}?minorversion={self.minorversion}&requestid={urllib.parse.quote(idempotency_key, safe='')}"
        headers = {
            "Authorization": f"Bearer {self.access_token()}",
            "Accept": "application/json",
            "Content-Type": "application/json",
        }
        body = json.dumps(payload).encode("utf-8")
        request = HttpRequest(method=method, url=url, headers=headers, body=body)
        return self.send(request)

    def _create(
        self, kind: Literal["credit_memo", "refund_receipt"], endpoint: str, key: str, payload: dict[str, Any]
    ) -> AccountingDocument:
        """POST one document; the status check is inside the retried call so 429 and 5xx are retried with the same requestid."""

        def attempt() -> HttpResponse:
            resp = self._make_request("POST", endpoint, key, payload)
            raise_for_response(resp)
            return resp

        resp = call_with_retries(attempt, attempts=self.attempts, base_delay=self.base_delay, retry_on=(PortUnavailable, PortRateLimited))
        return parse_document(kind, resp.json())

    def create_credit_memo(self, req: CreditMemoRequest) -> AccountingDocument:
        return self._create("credit_memo", "creditmemo", req.idempotency_key, credit_memo_payload(req))

    def create_refund_receipt(self, req: RefundReceiptRequest) -> AccountingDocument:
        return self._create("refund_receipt", "refundreceipt", req.idempotency_key, refund_receipt_payload(req))
