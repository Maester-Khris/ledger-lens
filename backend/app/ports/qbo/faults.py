from typing import Any

from app.ports.errors import (
    PortAuthError,
    PortConflictError,
    PortRateLimited,
    PortUnavailable,
    PortValidationError,
)
from app.ports.http import HttpResponse

STALE_OBJECT_CODE = "5010"


def _first_error(resp: HttpResponse) -> dict[str, Any]:
    """The first Fault/fault error object of a QuickBooks error body, or {} when the body has none."""
    try:
        body = resp.json()
    except ValueError:
        return {}
    fault = (body.get("Fault") or body.get("fault")) if isinstance(body, dict) else None
    errors = (fault.get("Error") or fault.get("error")) if isinstance(fault, dict) else None
    return errors[0] if isinstance(errors, list) and errors and isinstance(errors[0], dict) else {}


def _describe(resp: HttpResponse, err: dict[str, Any]) -> str:
    parts = [str(v) for v in (err.get("Message") or err.get("message"), err.get("Detail") or err.get("detail")) if v]
    code = err.get("code") or err.get("Code")
    text = ": ".join(parts) or f"HTTP {resp.status}"
    return f"{code}: {text}" if code is not None else text


def _retry_after(resp: HttpResponse) -> float | None:
    value = next((v for k, v in resp.headers.items() if k.lower() == "retry-after"), None)
    try:
        return float(value) if value is not None else None
    except ValueError:
        return None


def raise_for_response(resp: HttpResponse) -> None:
    """Map a QuickBooks HTTP response to a port error; return None on success."""
    status = resp.status
    if 200 <= status <= 299:
        return None
    err = _first_error(resp)
    message = _describe(resp, err)
    if status == 429:
        raise PortRateLimited(message, retry_after=_retry_after(resp))
    if status >= 500:
        raise PortUnavailable(message)
    if status in (401, 403):
        raise PortAuthError(message)
    if status == 400 and str(err.get("code") or err.get("Code")) == STALE_OBJECT_CODE:
        raise PortConflictError(message)
    raise PortValidationError(f"{message} (status {status})")
