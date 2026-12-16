"""QBO OAuth token management."""

import base64
from dataclasses import dataclass
from typing import Callable

import urllib.parse

from app.ports.errors import PortAuthError, PortUnavailable, PortValidationError
from app.ports.http import HttpRequest, HttpResponse

HttpSend = Callable[[HttpRequest], HttpResponse]

@dataclass(frozen=True)
class TokenSet:
    """OAuth token set returned from QuickBooks."""
    access_token: str
    refresh_token: str
    expires_in: int
    rotated: bool

URL = "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer"

def refresh_access_token(send: HttpSend, *, client_id: str, client_secret: str, refresh_token: str) -> TokenSet:
    """Refresh an access token using the OAuth 2.0 refresh token flow."""
    auth_header = "Basic " + base64.b64encode(f"{client_id}:{client_secret}".encode()).decode()
    body = urllib.parse.urlencode({
        "grant_type": "refresh_token",
        "refresh_token": refresh_token,
    }).encode()

    req = HttpRequest(
        method="POST",
        url=URL,
        headers={
            "Authorization": auth_header,
            "Content-Type": "application/x-www-form-urlencoded",
            "Accept": "application/json",
        },
        body=body,
    )

    resp = send(req)

    if 200 <= resp.status <= 299:
        data = resp.json()
        new_refresh_token = data.get("refresh_token", data.get("access_token", ""))
        token_set = TokenSet(
            access_token=data["access_token"],
            refresh_token=new_refresh_token,
            expires_in=data["expires_in"],
            rotated=new_refresh_token != refresh_token,
        )
        return token_set

    # Non-2xx response
    error_info = {}
    try:
        body_json = resp.json()
        if isinstance(body_json, dict):
            error_info = {
                "error": body_json.get("error", ""),
                "error_description": body_json.get("error_description", ""),
            }
    except Exception:
        pass

    error_value = error_info.get("error", "")
    error_description = error_info.get("error_description", "")

    if error_description:
        message = f"{error_value}: {error_description}"
    elif error_value:
        message = error_value
    else:
        message = f"HTTP {resp.status}"

    if resp.status in (400, 401):
        raise PortAuthError(message)
    if resp.status >= 500:
        raise PortUnavailable(message)
    raise PortValidationError(message)
