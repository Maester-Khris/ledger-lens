import base64
import hashlib
import hmac
import json
from datetime import datetime, timezone

import pytest

from app.ports.crm import CrmNote, CrmPort, CrmTask
from app.ports.errors import PortAuthError, PortUnavailable, PortValidationError
from app.ports.http import HttpRequest, HttpResponse
from app.ports.hubspot.adapter import HubSpotCrm
from app.ports.hubspot.mapper import note_payload, task_payload

DUE = datetime(2026, 12, 20, 15, 0, tzinfo=timezone.utc)
TASK = CrmTask(subject="Call Tremblay", due_at=DUE, contact_ref="501")
NOTE = CrmNote(body="Reviewed fee schedule", occurred_at=DUE)
NOW = 1_800_000_000_000


def scripted(*replies: tuple[int, object]) -> tuple[list[HttpRequest], object]:
    seen: list[HttpRequest] = []
    queue = list(replies)

    def send(req: HttpRequest) -> HttpResponse:
        seen.append(req)
        status, body = queue.pop(0)
        return HttpResponse(status, {}, json.dumps(body).encode())

    return seen, send


def crm(send: object, **kw: object) -> HubSpotCrm:
    return HubSpotCrm(send, access_token=lambda: "TOKEN", client_secret="s3cret", base_delay=0, **kw)  # type: ignore[arg-type]


def test_is_a_crm_port() -> None:
    assert isinstance(crm(lambda r: None), CrmPort)


def test_create_task_request_shape_and_result() -> None:
    seen, send = scripted((201, {"id": "3001", "properties": {}}))
    rec = crm(send).create_task(TASK)
    r = seen[0]
    assert r.method == "POST" and r.url == "https://api.hubapi.com/crm/v3/objects/tasks"
    assert r.headers["Authorization"] == "Bearer TOKEN" and r.headers["Content-Type"] == "application/json"
    assert json.loads(r.body) == task_payload(TASK)
    assert (rec.kind, rec.external_id) == ("task", "3001")


def test_add_note_uses_the_notes_endpoint() -> None:
    seen, send = scripted((201, {"id": "4002"}))
    rec = crm(send).add_note(NOTE)
    assert seen[0].url.endswith("/crm/v3/objects/notes") and json.loads(seen[0].body) == note_payload(NOTE)
    assert (rec.kind, rec.external_id) == ("note", "4002")


def test_rate_limit_and_server_errors_are_retried() -> None:
    seen, send = scripted((429, {"status": "error", "message": "rate limit"}), (502, {}), (201, {"id": "1"}))
    assert crm(send).create_task(TASK).external_id == "1" and len(seen) == 3


def test_gives_up_after_the_configured_attempts() -> None:
    seen, send = scripted((500, {}), (500, {}))
    with pytest.raises(PortUnavailable):
        crm(send, attempts=2).create_task(TASK)
    assert len(seen) == 2


@pytest.mark.parametrize("status,body,exc", [
    (401, {"status": "error", "message": "Authentication credentials not found", "category": "INVALID_AUTHENTICATION"}, PortAuthError),
    (403, {"status": "error", "message": "This app hasn't been granted all required scopes", "category": "MISSING_SCOPES"}, PortAuthError),
    (400, {"status": "error", "message": "Property values were not valid", "category": "VALIDATION_ERROR"}, PortValidationError),
])
def test_permanent_errors_are_not_retried(status: int, body: object, exc: type[Exception]) -> None:
    seen, send = scripted((status, body))
    with pytest.raises(exc) as e:
        crm(send).create_task(TASK)
    assert len(seen) == 1 and (body["message"] in str(e.value))  # type: ignore[index]


def sign_v3(method: str, uri: str, body: bytes, ts: int) -> str:
    return base64.b64encode(hmac.new(b"s3cret", (method + uri).encode() + body + str(ts).encode(), hashlib.sha256).digest()).decode()


def test_parse_webhook_verifies_then_normalises() -> None:
    body = json.dumps([{"eventId": 100, "subscriptionType": "contact.creation", "objectId": 501, "occurredAt": NOW}]).encode()
    uri = "https://app.example.test/hooks/hubspot"
    headers = {"X-HubSpot-Signature-v3": sign_v3("POST", uri, body, NOW), "X-HubSpot-Request-Timestamp": str(NOW)}
    (ev,) = crm(lambda r: None).parse_webhook("POST", uri, headers, body, now_ms=NOW)
    assert (ev.type, ev.external_id, ev.source) == ("crm.contact.creation", "100", "hubspot")


def test_parse_webhook_rejects_a_bad_signature_before_parsing() -> None:
    with pytest.raises(PortAuthError):
        crm(lambda r: None).parse_webhook("POST", "https://x.test/h", {"X-HubSpot-Signature-v3": "bad", "X-HubSpot-Request-Timestamp": str(NOW)}, b"not json", now_ms=NOW)
