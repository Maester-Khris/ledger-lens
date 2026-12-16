import json

import pytest

from app.ports.errors import PortAuthError, PortConflictError, PortRateLimited, PortUnavailable, PortValidationError
from app.ports.http import HttpResponse
from app.ports.qbo.faults import raise_for_response


def resp(status: int, body: object | None = None, headers: dict[str, str] | None = None) -> HttpResponse:
    raw = b"" if body is None else (body if isinstance(body, bytes) else json.dumps(body).encode())
    return HttpResponse(status=status, headers=headers or {}, body=raw)


def fault(code: str, message: str = "m", detail: str = "d") -> dict[str, object]:
    return {"Fault": {"Error": [{"Message": message, "Detail": detail, "code": code}], "type": "ValidationFault"}, "time": "2026-12-16T10:00:00.000-08:00"}


def test_success_returns_none() -> None:
    assert raise_for_response(resp(200, {"CreditMemo": {}})) is None
    assert raise_for_response(resp(201)) is None


def test_validation_fault() -> None:
    with pytest.raises(PortValidationError, match="Invalid Reference Id"):
        raise_for_response(resp(400, fault("2500", "Invalid Reference Id", "Accounting Object not found")))


def test_stale_object_is_a_conflict() -> None:
    with pytest.raises(PortConflictError):
        raise_for_response(resp(400, fault("5010", "Stale Object Error")))


@pytest.mark.parametrize("status", [401, 403])
def test_auth_and_scope_failures(status: int) -> None:
    body = {"warnings": None, "fault": {"error": [{"message": "message=AuthorizationFailed; errorCode=003100; statusCode=403", "detail": "The access token does not have sufficient scope", "code": "3100"}], "type": "AUTHORIZATION"}}
    with pytest.raises(PortAuthError, match="sufficient scope"):
        raise_for_response(resp(status, body))


def test_rate_limit_reads_retry_after() -> None:
    with pytest.raises(PortRateLimited) as e:
        raise_for_response(resp(429, None, {"Retry-After": "7"}))
    assert e.value.retry_after == 7.0 and e.value.retryable


@pytest.mark.parametrize("status", [500, 503])
def test_server_errors_are_unavailable_even_with_html_bodies(status: int) -> None:
    with pytest.raises(PortUnavailable):
        raise_for_response(resp(status, b"<html>oops</html>"))


def test_unparseable_client_error_is_a_validation_error_naming_the_status() -> None:
    with pytest.raises(PortValidationError, match="418"):
        raise_for_response(resp(418, b"teapot"))
