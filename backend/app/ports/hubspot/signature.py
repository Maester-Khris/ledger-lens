"""HubSpot webhook signature verification utilities."""

import base64
import hashlib
import hmac
from typing import Mapping

from app.ports.errors import PortAuthError


def _decode_uri_for_v3(uri: str) -> str:
    """Decode only the documented percent-encoded sequences, leaving others untouched."""
    replacements = {
        "%3A": ":",
        "%2F": "/",
        "%3F": "?",
        "%40": "@",
        "%21": "!",
        "%24": "$",
        "%27": "'",
        "%28": "(",
        "%29": ")",
        "%2A": "*",
        "%2C": ",",
        "%3B": ";",
    }
    result = uri
    for encoded, decoded in replacements.items():
        result = result.replace(encoded, decoded)
    return result


def verify_v3(
    secret: str,
    method: str,
    uri: str,
    body: bytes,
    timestamp: str,
    signature: str,
    *,
    now_ms: int,
    tolerance_ms: int = 300_000,
) -> bool:
    """Verify HubSpot webhook v3 signature."""
    try:
        ts_int = int(timestamp)
    except (ValueError, TypeError):
        return False

    if now_ms - ts_int > tolerance_ms:
        return False

    decoded_uri = _decode_uri_for_v3(uri)
    message = (method + decoded_uri).encode() + body + timestamp.encode()
    expected = base64.b64encode(hmac.new(secret.encode(), message, hashlib.sha256).digest()).decode()

    return hmac.compare_digest(expected, signature)


def verify_v1(secret: str, body: bytes, signature: str) -> bool:
    """Verify HubSpot webhook v1 signature."""
    expected = hashlib.sha256(secret.encode() + body).hexdigest()
    return hmac.compare_digest(expected, signature)


def verify_webhook(
    secret: str,
    method: str,
    uri: str,
    headers: Mapping[str, str],
    body: bytes,
    *,
    now_ms: int,
) -> None:
    """Verify HubSpot webhook signature from headers."""
    headers_lower = {k.lower(): v for k, v in headers.items()}

    if "x-hubspot-signature-v3" in headers_lower:
        timestamp = headers_lower.get("x-hubspot-request-timestamp")
        if timestamp is None:
            raise PortAuthError("Missing X-HubSpot-Request-Timestamp header")

        sig = headers_lower["x-hubspot-signature-v3"]
        if not verify_v3(secret, method, uri, body, timestamp, sig, now_ms=now_ms):
            raise PortAuthError("Invalid v3 signature")
        return

    if "x-hubspot-signature" in headers_lower:
        sig = headers_lower["x-hubspot-signature"]
        if not verify_v1(secret, body, sig):
            raise PortAuthError("Invalid v1 signature")
        return

    raise PortAuthError("Missing signature header")
