"""Record QuickBooks sandbox payloads for the ports contract tests.

Run by the owner or Claude, never by a worker: it reads the QBO_* values from backend/.env.local, calls the
sandbox company (creates one CreditMemo and one RefundReceipt of fake data) and writes scrubbed fixtures to
backend/tests/fixtures/ports/. It prints ids and statuses only, never a token or secret.

    cd backend && $PYDEV/bin/python scripts/record_qbo_sandbox.py
"""
import json
import re
import sys
from datetime import date
from decimal import Decimal
from pathlib import Path
from urllib.parse import quote

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.ports.accounting import CreditLine, CreditMemoRequest, RefundReceiptRequest  # noqa: E402
from app.ports.errors import PortError  # noqa: E402
from app.ports.http import HttpRequest, HttpResponse, urllib_send  # noqa: E402
from app.ports.qbo.adapter import QboAccounting  # noqa: E402
from app.ports.qbo.oauth import refresh_access_token  # noqa: E402

ENV = Path(__file__).resolve().parents[1] / ".env.local"
OUT = Path(__file__).resolve().parents[1] / "tests" / "fixtures" / "ports"
BASE = "https://sandbox-quickbooks.api.intuit.com"


def read_env() -> dict[str, str]:
    return dict(line.split("=", 1) for line in ENV.read_text().splitlines() if re.match(r"^[A-Z_]+=", line))


def write_env_value(name: str, value: str) -> None:
    lines = [ln for ln in ENV.read_text().splitlines() if not ln.startswith(name + "=")]
    ENV.write_text("\n".join(lines + [f"{name}={value}"]) + "\n")


def scrub(text: str, realm: str) -> str:
    text = text.replace(realm, "REALM")
    return re.sub(r"[\w.+-]+@[\w-]+\.[\w.]+", "user@example.test", text)


def save(name: str, kind: str, resp: HttpResponse, realm: str) -> None:
    body = resp.json() if resp.body else None
    (OUT / f"{name}.json").write_text(scrub(json.dumps({"status": resp.status, "body": body}, indent=2, sort_keys=True), realm) + "\n")
    print(f"saved {name}.json ({kind}, HTTP {resp.status})")


def main() -> None:
    env = read_env()
    realm = env["QBO_REALM_ID"]
    OUT.mkdir(parents=True, exist_ok=True)
    tokens = refresh_access_token(urllib_send, client_id=env["QBO_CLIENT_ID"], client_secret=env["QBO_CLIENT_SECRET"], refresh_token=env["QBO_REFRESH_TOKEN"])
    if tokens.rotated:
        write_env_value("QBO_REFRESH_TOKEN", tokens.refresh_token)
        print("refresh token rotated and stored")
    auth = {"Authorization": f"Bearer {tokens.access_token}", "Accept": "application/json"}

    def query(sql: str) -> list[dict]:
        url = f"{BASE}/v3/company/{realm}/query?minorversion=75&query={quote(sql)}"
        data = urllib_send(HttpRequest("GET", url, auth)).json()
        return next(iter(data["QueryResponse"].values()), [])

    customer = query("select Id, DisplayName from Customer maxresults 1")[0]
    item = query("select Id, Name from Item where Type = 'Service' maxresults 1")[0]
    bank = query("select Id, Name from Account where AccountType = 'Bank' maxresults 1")[0]
    print("using customer", customer["Id"], "item", item["Id"], "bank account", bank["Id"])

    captured: list[tuple[HttpRequest, HttpResponse]] = []

    def send(req: HttpRequest) -> HttpResponse:
        resp = urllib_send(req)
        captured.append((req, resp))
        return resp

    qbo = QboAccounting(send, realm_id=realm, access_token=lambda: tokens.access_token)
    line = CreditLine(description="Fee credit (ports recording)", amount=Decimal("12.50"), item_ref=item["Id"])
    memo = qbo.create_credit_memo(CreditMemoRequest(idempotency_key=f"rec-cm-{date.today()}", customer_ref=customer["Id"], txn_date=date.today(), lines=(line,), memo="ports recording"))
    save("qbo_creditmemo_created", "success", captured[-1][1], realm)
    refund = qbo.create_refund_receipt(RefundReceiptRequest(idempotency_key=f"rec-rr-{date.today()}", customer_ref=customer["Id"], txn_date=date.today(), lines=(line,), deposit_to_account_ref=bank["Id"], memo="ports recording"))
    save("qbo_refundreceipt_created", "success", captured[-1][1], realm)
    print("created credit memo", memo.external_id, "and refund receipt", refund.external_id)

    # fault shapes: a bad customer reference, and a bad bearer token
    bad = QboAccounting(send, realm_id=realm, access_token=lambda: tokens.access_token, attempts=1)
    try:
        bad.create_credit_memo(CreditMemoRequest(idempotency_key=f"rec-bad-{date.today()}", customer_ref="99999999", txn_date=date.today(), lines=(line,)))
    except PortError as e:
        save("qbo_fault_validation", type(e).__name__, captured[-1][1], realm)
    try:
        QboAccounting(send, realm_id=realm, access_token=lambda: "not-a-token", attempts=1).create_credit_memo(
            CreditMemoRequest(idempotency_key=f"rec-auth-{date.today()}", customer_ref=customer["Id"], txn_date=date.today(), lines=(line,)))
    except PortError as e:
        save("qbo_fault_auth", type(e).__name__, captured[-1][1], realm)


if __name__ == "__main__":
    main()
