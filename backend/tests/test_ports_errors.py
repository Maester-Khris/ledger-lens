import http.server
import threading

import pytest

from app.ports.errors import (
    PortAuthError, PortConflictError, PortError, PortRateLimited, PortUnavailable, PortValidationError,
)
from app.ports.http import HttpRequest, HttpResponse, urllib_send


def test_retryable_flags() -> None:
    assert PortUnavailable("x").retryable and PortRateLimited("x").retryable
    for cls in (PortAuthError, PortValidationError, PortConflictError):
        assert not cls("x").retryable
    assert all(issubclass(c, PortError) for c in (PortAuthError, PortValidationError, PortConflictError, PortRateLimited, PortUnavailable))


def test_rate_limited_carries_retry_after() -> None:
    assert PortRateLimited("slow", retry_after=2.5).retry_after == 2.5
    assert PortRateLimited("slow").retry_after is None


def test_http_response_json_and_frozen_request() -> None:
    assert HttpResponse(status=200, headers={}, body=b'{"x": 1}').json() == {"x": 1}
    req = HttpRequest(method="GET", url="https://e.test/x", headers={}, body=None)
    with pytest.raises(Exception):
        req.method = "POST"  # type: ignore[misc]


def test_urllib_send_returns_non_2xx_as_a_response() -> None:
    seen: dict[str, str] = {}

    class H(http.server.BaseHTTPRequestHandler):
        def do_POST(self) -> None:
            seen["auth"] = self.headers.get("Authorization", "")
            seen["body"] = self.rfile.read(int(self.headers["Content-Length"])).decode()
            self.send_response(404)
            self.send_header("X-Test", "yes")
            self.end_headers()
            self.wfile.write(b'{"nope": true}')

        def log_message(self, *a: object) -> None:
            pass

    srv = http.server.HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        r = urllib_send(HttpRequest("POST", f"http://127.0.0.1:{srv.server_port}/a", {"Authorization": "Bearer t"}, b"hello"))
    finally:
        srv.shutdown()
    assert r.status == 404 and r.json() == {"nope": True}
    assert r.headers.get("X-Test") == "yes"
    assert seen == {"auth": "Bearer t", "body": "hello"}
