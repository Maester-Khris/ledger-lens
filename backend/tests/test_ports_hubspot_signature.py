import base64
import hashlib
import hmac

import pytest

from app.ports.errors import PortAuthError
from app.ports.hubspot.signature import verify_v1, verify_v3, verify_webhook

SECRET = "test-secret"
BODY = b'[{"eventId":1}]'
URI = "https://app.example.test/hooks/hubspot?x=1"
NOW = 1_800_000_000_000


def v3(method: str, uri: str, body: bytes, ts: int, secret: str = SECRET) -> str:
    return base64.b64encode(hmac.new(secret.encode(), (method + uri).encode() + body + str(ts).encode(), hashlib.sha256).digest()).decode()


def v1(body: bytes, secret: str = SECRET) -> str:
    return hashlib.sha256(secret.encode() + body).hexdigest()


def test_v3_accepts_a_correct_signature() -> None:
    assert verify_v3(SECRET, "POST", URI, BODY, str(NOW - 1000), v3("POST", URI, BODY, NOW - 1000), now_ms=NOW)


def test_v3_rejects_tampered_body_wrong_secret_and_wrong_method() -> None:
    sig = v3("POST", URI, BODY, NOW - 1000)
    assert not verify_v3(SECRET, "POST", URI, BODY + b" ", str(NOW - 1000), sig, now_ms=NOW)
    assert not verify_v3("other", "POST", URI, BODY, str(NOW - 1000), sig, now_ms=NOW)
    assert not verify_v3(SECRET, "GET", URI, BODY, str(NOW - 1000), sig, now_ms=NOW)


def test_v3_timestamp_window_is_five_minutes() -> None:
    ok_ts, stale_ts = NOW - 300_000, NOW - 300_001
    assert verify_v3(SECRET, "POST", URI, BODY, str(ok_ts), v3("POST", URI, BODY, ok_ts), now_ms=NOW)
    assert not verify_v3(SECRET, "POST", URI, BODY, str(stale_ts), v3("POST", URI, BODY, stale_ts), now_ms=NOW)
    assert not verify_v3(SECRET, "POST", URI, BODY, "not-a-number", "x", now_ms=NOW)


def test_v3_decodes_only_the_documented_characters() -> None:
    decoded = "https://a.test/h?q=1@x:y/z"
    encoded = "https://a.test/h?q=1%40x%3Ay%2Fz"
    assert verify_v3(SECRET, "POST", encoded, BODY, str(NOW), v3("POST", decoded, BODY, NOW), now_ms=NOW)
    kept = "https://a.test/h?q=a%20b"
    assert verify_v3(SECRET, "POST", kept, BODY, str(NOW), v3("POST", kept, BODY, NOW), now_ms=NOW)


def test_v1() -> None:
    assert verify_v1(SECRET, BODY, v1(BODY))
    assert not verify_v1(SECRET, BODY + b"x", v1(BODY))
    assert not verify_v1("other", BODY, v1(BODY))


def test_verify_webhook_prefers_v3_with_any_header_case() -> None:
    h = {"x-hubspot-signature-v3": v3("POST", URI, BODY, NOW), "X-HubSpot-Request-Timestamp": str(NOW), "X-HubSpot-Signature": "garbage"}
    verify_webhook(SECRET, "POST", URI, h, BODY, now_ms=NOW)


def test_verify_webhook_falls_back_to_v1() -> None:
    verify_webhook(SECRET, "POST", URI, {"X-HubSpot-Signature": v1(BODY), "X-HubSpot-Signature-Version": "v1"}, BODY, now_ms=NOW)


@pytest.mark.parametrize("headers", [{}, {"X-HubSpot-Signature": "bad"}, {"X-HubSpot-Signature-v3": "bad", "X-HubSpot-Request-Timestamp": str(NOW)}])
def test_verify_webhook_rejects_missing_or_bad_signatures(headers: dict[str, str]) -> None:
    with pytest.raises(PortAuthError):
        verify_webhook(SECRET, "POST", URI, headers, BODY, now_ms=NOW)
