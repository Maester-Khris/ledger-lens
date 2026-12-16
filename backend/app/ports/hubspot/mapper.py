"""HubSpot payload mapping and webhook event normalisation."""

import hashlib
import json
from datetime import datetime, timezone
from typing import Any

from app.ports.crm import CrmEvent, CrmNote, CrmTask
from app.ports.errors import PortValidationError

def _format_timestamp(dt: datetime) -> str:
    """Format datetime to HubSpot timestamp format with milliseconds and trailing Z."""
    return dt.strftime("%Y-%m-%dT%H:%M:%S.") + f"{dt.microsecond // 1000:03d}Z"

def _build_associations(contact_ref: str, association_type_id: int) -> list[dict[str, Any]]:
    """Build associations list for a given contact reference and association type ID."""
    return [
        {
            "to": {"id": contact_ref},
            "types": [
                {
                    "associationCategory": "HUBSPOT_DEFINED",
                    "associationTypeId": association_type_id
                }
            ]
        }
    ]

def task_payload(task: CrmTask) -> dict[str, Any]:
    """Build HubSpot task payload from CrmTask."""
    properties = {
        "hs_task_subject": task.subject,
        "hs_timestamp": _format_timestamp(task.due_at),
        "hs_task_status": "NOT_STARTED"
    }
    
    if task.body is not None:
        properties["hs_task_body"] = task.body
    
    payload: dict[str, Any] = {"properties": properties}
    
    if task.contact_ref is not None:
        payload["associations"] = _build_associations(task.contact_ref, 204)
    
    return payload

def note_payload(note: CrmNote) -> dict[str, Any]:
    """Build HubSpot note payload from CrmNote."""
    properties = {
        "hs_note_body": note.body,
        "hs_timestamp": _format_timestamp(note.occurred_at)
    }
    
    payload: dict[str, Any] = {"properties": properties}
    
    if note.contact_ref is not None:
        payload["associations"] = _build_associations(note.contact_ref, 202)
    
    return payload

def normalise_events(body: bytes) -> list[CrmEvent]:
    """Parse HubSpot webhook body and normalise events."""
    try:
        events = json.loads(body)
    except json.JSONDecodeError as exc:
        raise PortValidationError("Invalid JSON in webhook body") from exc
    
    if not isinstance(events, list):
        raise PortValidationError("Webhook body must be a list of events")
    
    if not events:
        return []
    
    raw_hash = hashlib.sha256(body).hexdigest()[:12]
    result: list[CrmEvent] = []
    
    for idx, event in enumerate(events):
        if not isinstance(event, dict):
            raise PortValidationError(f"Event at index {idx} must be an object")
        
        if "eventId" not in event:
            raise PortValidationError(f"Missing eventId in event at index {idx}")
        if "subscriptionType" not in event:
            raise PortValidationError(f"Missing subscriptionType in event at index {idx}")
        if "occurredAt" not in event:
            raise PortValidationError(f"Missing occurredAt in event at index {idx}")
        
        try:
            event_id = event["eventId"]
            subscription_type = event["subscriptionType"]
            occurred_at = event["occurredAt"]
            
            # Validate types
            if not isinstance(event_id, int):
                raise PortValidationError(f"eventId must be an integer in event at index {idx}")
            if not isinstance(subscription_type, str):
                raise PortValidationError(f"subscriptionType must be a string in event at index {idx}")
            if not isinstance(occurred_at, int):
                raise PortValidationError(f"occurredAt must be an integer in event at index {idx}")
        except TypeError as exc:
            raise PortValidationError(f"Invalid type in event at index {idx}") from exc
        
        effective_at = datetime.fromtimestamp(occurred_at / 1000, tz=timezone.utc)
        
        crm_event = CrmEvent(
            type="crm." + subscription_type,
            external_id=str(event_id),
            effective_at=effective_at,
            source="hubspot",
            raw_hash=raw_hash
        )
        result.append(crm_event)
    
    return result
