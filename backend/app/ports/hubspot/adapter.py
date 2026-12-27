"""HubSpot CRM adapter implementing the CrmPort interface."""

import json
from collections.abc import Mapping
from typing import Any, Callable, Literal

from app.ports.crm import CrmEvent, CrmNote, CrmRecord, CrmTask
from app.ports.errors import PortAuthError, PortRateLimited, PortUnavailable, PortValidationError
from app.ports.http import HttpRequest, HttpResponse
from app.ports.hubspot.mapper import normalise_events, note_payload, task_payload
from app.ports.hubspot.signature import verify_webhook
from app.retry import call_with_retries


class HubSpotCrm:
    """Adapter for HubSpot CRM API."""

    def __init__(
        self,
        send: Callable[[HttpRequest], HttpResponse],
        *,
        access_token: Callable[[], str],
        client_secret: str,
        base_url: str = "https://api.hubapi.com",
        attempts: int = 3,
        base_delay: float = 0.5,
    ) -> None:
        self._send = send
        self._access_token = access_token
        self._client_secret = client_secret
        self._base_url = base_url
        self._attempts = attempts
        self._base_delay = base_delay

    @staticmethod
    def _raise_for_response(resp: HttpResponse) -> None:
        """Map a HubSpot HTTP response to a port error; return None on success."""
        status = resp.status
        if 200 <= status < 300:
            return
        try:
            body = resp.json()
            msg = str(body.get("message")) if isinstance(body, dict) and body.get("message") else f"HTTP {status}"
        except ValueError:
            msg = f"HTTP {status}"
        if status == 429:
            value = next((v for k, v in resp.headers.items() if k.lower() == "retry-after"), None)
            try:
                retry_after = float(value) if value is not None else None
            except ValueError:
                retry_after = None
            raise PortRateLimited(msg, retry_after=retry_after)
        if status >= 500:
            raise PortUnavailable(msg)
        if status in (401, 403):
            raise PortAuthError(msg)
        raise PortValidationError(msg)

    def _create(self, kind: Literal["task", "note"], path: str, payload: dict[str, Any]) -> CrmRecord:
        """POST one object; the status check is inside the retried call so 429 and 5xx are retried."""
        body = json.dumps(payload).encode()

        def attempt() -> HttpResponse:
            headers = {"Authorization": f"Bearer {self._access_token()}", "Content-Type": "application/json", "Accept": "application/json"}
            resp = self._send(HttpRequest("POST", f"{self._base_url}{path}", headers, body))
            self._raise_for_response(resp)
            return resp

        resp = call_with_retries(attempt, attempts=self._attempts, base_delay=self._base_delay, retry_on=(PortUnavailable, PortRateLimited))
        return CrmRecord(kind=kind, external_id=str(resp.json()["id"]))

    def create_task(self, task: CrmTask) -> CrmRecord:
        return self._create("task", "/crm/v3/objects/tasks", task_payload(task))

    def add_note(self, note: CrmNote) -> CrmRecord:
        return self._create("note", "/crm/v3/objects/notes", note_payload(note))

    def parse_webhook(self, method: str, uri: str, headers: Mapping[str, str], body: bytes, *, now_ms: int) -> list[CrmEvent]:
        """Parse and validate a HubSpot webhook."""
        verify_webhook(self._client_secret, method, uri, headers, body, now_ms=now_ms)
        return normalise_events(body)
