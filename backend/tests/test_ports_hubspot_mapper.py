import hashlib
import json
from datetime import datetime, timezone

import pytest

from app.ports.crm import CrmNote, CrmTask
from app.ports.errors import PortValidationError
from app.ports.hubspot.mapper import note_payload, normalise_events, task_payload

UTC = timezone.utc
DUE = datetime(2026, 12, 20, 15, 0, tzinfo=UTC)


def test_task_payload_minimal() -> None:
    assert task_payload(CrmTask(subject="Call Tremblay", due_at=DUE)) == {"properties": {"hs_task_subject": "Call Tremblay", "hs_timestamp": "2026-12-20T15:00:00.000Z", "hs_task_status": "NOT_STARTED"}}


def test_task_payload_with_body_and_contact() -> None:
    p = task_payload(CrmTask(subject="Call", due_at=DUE, body="About fees", contact_ref="501"))
    assert p["properties"]["hs_task_body"] == "About fees"
    assert p["associations"] == [{"to": {"id": "501"}, "types": [{"associationCategory": "HUBSPOT_DEFINED", "associationTypeId": 204}]}]


def test_note_payload() -> None:
    assert note_payload(CrmNote(body="Reviewed fee schedule", occurred_at=DUE)) == {"properties": {"hs_note_body": "Reviewed fee schedule", "hs_timestamp": "2026-12-20T15:00:00.000Z"}}
    p = note_payload(CrmNote(body="x", occurred_at=DUE, contact_ref="501"))
    assert p["associations"][0]["types"][0]["associationTypeId"] == 202


def test_normalise_events() -> None:
    body = json.dumps([
        {"eventId": 100, "subscriptionType": "contact.creation", "objectId": 501, "occurredAt": 1_800_000_000_000, "portalId": 1},
        {"eventId": 101, "subscriptionType": "contact.propertyChange", "objectId": 501, "occurredAt": 1_800_000_060_000, "propertyName": "email"},
    ]).encode()
    a, b = normalise_events(body)
    assert (a.type, a.external_id, a.source) == ("crm.contact.creation", "100", "hubspot")
    assert a.effective_at == datetime.fromtimestamp(1_800_000_000, tz=UTC)
    assert a.raw_hash == hashlib.sha256(body).hexdigest()[:12] == b.raw_hash
    assert b.type == "crm.contact.propertyChange" and b.external_id == "101"


@pytest.mark.parametrize("body", [b"not json", b'{"eventId": 1}', b'[{"eventId": 1}]'])
def test_normalise_events_rejects_malformed_payloads(body: bytes) -> None:
    with pytest.raises(PortValidationError):
        normalise_events(body)


def test_timestamps_are_converted_to_utc() -> None:
    from datetime import timedelta
    due = datetime(2026, 12, 20, 10, 0, tzinfo=timezone(timedelta(hours=-5)))
    assert task_payload(CrmTask(subject="Call", due_at=due))["properties"]["hs_timestamp"] == "2026-12-20T15:00:00.000Z"
