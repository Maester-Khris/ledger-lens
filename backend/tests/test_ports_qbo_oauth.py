import base64
import json
from urllib.parse import parse_qs

import pytest

from app.ports.errors import PortAuthError, PortUnavailable, PortValidationError
from app.ports.http import HttpRequest, HttpResponse
from app.ports.qbo.oauth import TokenSet, refresh_access_token

URL = "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer"


def sender(status: int, body: object) -> tuple[list[HttpRequest], object]:
    seen: list[HttpRequest] = []

    def send(req: HttpRequest) -> HttpResponse:
        seen.append(req)
        return HttpResponse(status, {}, json.dumps(body).encode())

    return seen, send


def test_refresh_sends_basic_auth_and_form_body_and_reports_rotation() -> None:
    seen, send = sender(200, {"access_token": "AT", "refresh_token": "RT2", "expires_in": 3600, "token_type": "bearer", "x_refresh_token_expires_in": 8726400})
    ts = refresh_access_token(send, client_id="cid", client_secret="sec", refresh_token="RT1")
    assert ts == TokenSet(access_token="AT", refresh_token="RT2", expires_in=3600, rotated=True)
    req = seen[0]
    assert req.method == "POST" and req.url == URL
    assert req.headers["Authorization"] == "Basic " + base64.b64encode(b"cid:sec").decode()
    assert req.headers["Content-Type"] == "application/x-www-form-urlencoded" and req.headers["Accept"] == "application/json"
    assert parse_qs(req.body.decode()) == {"grant_type": ["refresh_token"], "refresh_token": ["RT1"]}


def test_refresh_reports_no_rotation_when_the_token_is_unchanged() -> None:
    _, send = sender(200, {"access_token": "AT", "refresh_token": "RT1", "expires_in": 3600})
    assert refresh_access_token(send, client_id="c", client_secret="s", refresh_token="RT1").rotated is False


@pytest.mark.parametrize("status,body,exc", [
    (400, {"error": "invalid_grant", "error_description": "Incorrect or invalid refresh token"}, PortAuthError),
    (401, {"error": "invalid_client"}, PortAuthError),
    (503, {"error": "x"}, PortUnavailable),
    (418, {"error": "teapot"}, PortValidationError),
])
def test_refresh_maps_errors(status: int, body: object, exc: type[Exception]) -> None:
    _, send = sender(status, body)
    with pytest.raises(exc):
        refresh_access_token(send, client_id="c", client_secret="s", refresh_token="r")


def test_refresh_error_text_names_the_oauth_error_but_never_the_secret() -> None:
    _, send = sender(400, {"error": "invalid_grant", "error_description": "Incorrect or invalid refresh token"})
    with pytest.raises(PortAuthError) as e:
        refresh_access_token(send, client_id="cid", client_secret="TOPSECRET", refresh_token="RTSECRET")
    assert "invalid_grant" in str(e.value) and "TOPSECRET" not in str(e.value) and "RTSECRET" not in str(e.value)


def test_a_reply_without_a_refresh_token_keeps_the_current_one_never_the_access_token() -> None:
    _, send = sender(200, {"access_token": "AT", "expires_in": 3600})
    ts = refresh_access_token(send, client_id="c", client_secret="s", refresh_token="RT1")
    assert ts.refresh_token == "RT1" and ts.rotated is False
