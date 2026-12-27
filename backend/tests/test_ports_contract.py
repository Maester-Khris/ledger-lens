"""Replay the fixtures in tests/fixtures/ports through the adapters. See fixtures/ports/README.md for which are recorded."""
import base64
import hashlib
import hmac
import json
from datetime import date, datetime, timezone
from decimal import Decimal
from pathlib import Path

import pytest

from app.ports.accounting import CreditLine, CreditMemoRequest, RefundReceiptRequest
from app.ports.crm import CrmTask
from app.ports.errors import PortAuthError, PortValidationError
from app.ports.http import HttpRequest, HttpResponse
from app.ports.hubspot.adapter import HubSpotCrm
from app.ports.qbo.adapter import QboAccounting

FIX = Path(__file__).parent / "fixtures" / "ports"
LINE = CreditLine(description="Fee credit", amount=Decimal("12.50"), item_ref="3")


def replay(name: str):
    data = json.loads((FIX / name).read_text())

    def send(req: HttpRequest) -> HttpResponse:
        return HttpResponse(data["status"], {}, json.dumps(data["body"]).encode())

    return send, data


def qbo(name: str) -> QboAccounting:
    send, _ = replay(name)
    return QboAccounting(send, realm_id="REALM", access_token=lambda: "T", attempts=1)


def test_recorded_credit_memo_round_trips() -> None:
    doc = qbo("qbo_creditmemo_created.json").create_credit_memo(CreditMemoRequest("k", "8", date(2026, 12, 16), (LINE,)))
    assert doc.kind == "credit_memo" and doc.external_id == "145" and doc.sync_token == "0" and doc.total == Decimal("12.5")


def test_recorded_refund_receipt_round_trips() -> None:
    doc = qbo("qbo_refundreceipt_created.json").create_refund_receipt(RefundReceiptRequest("k", "8", date(2026, 12, 16), (LINE,), "35"))
    assert doc.kind == "refund_receipt" and doc.external_id == "146"


def test_recorded_faults_map_to_port_errors() -> None:
    req = CreditMemoRequest("k", "99999999", date(2026, 12, 16), (LINE,))
    with pytest.raises(PortValidationError, match="Invalid Reference Id"):
        qbo("qbo_fault_validation.json").create_credit_memo(req)
    with pytest.raises(PortAuthError, match="Malformed bearer token"):
        qbo("qbo_fault_auth.json").create_credit_memo(req)


def hubspot(name: str) -> HubSpotCrm:
    send, _ = replay(name)
    return HubSpotCrm(send, access_token=lambda: "T", client_secret="s3cret", attempts=1)


TASK = CrmTask(subject="Call Tremblay", due_at=datetime(2026, 12, 20, 15, 0, tzinfo=timezone.utc))


def test_hubspot_task_created_fixture() -> None:
    rec = hubspot("hubspot_task_created.json").create_task(TASK)
    assert (rec.kind, rec.external_id) == ("task", "3001")


def test_hubspot_missing_scopes_fixture_is_an_auth_error_naming_the_cause() -> None:
    with pytest.raises(PortAuthError, match="required scopes"):
        hubspot("hubspot_error_missing_scopes.json").create_task(TASK)


def test_hubspot_webhook_fixture_verifies_and_normalises() -> None:
    body = (FIX / "hubspot_webhook_events.json").read_bytes()
    uri, ts = "https://app.example.test/hooks/hubspot", 1_800_000_100_000
    sig = base64.b64encode(hmac.new(b"s3cret", f"POST{uri}".encode() + body + str(ts).encode(), hashlib.sha256).digest()).decode()
    events = hubspot("hubspot_task_created.json").parse_webhook(
        "POST", uri, {"X-HubSpot-Signature-v3": sig, "X-HubSpot-Request-Timestamp": str(ts)}, body, now_ms=ts
    )
    assert [e.type for e in events] == ["crm.contact.creation", "crm.contact.propertyChange"]
    assert events[0].effective_at == datetime.fromtimestamp(1_800_000_000, tz=timezone.utc)
