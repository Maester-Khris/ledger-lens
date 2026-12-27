import os
from decimal import Decimal
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[1]

# backend/.env (or the file named by ENV_FILE, e.g. ENV_FILE=.env.demo), wherever the command runs from.
# Real environment variables win over the file. An optional "<file>.local" (e.g. .env.demo.local) is loaded
# first, so its values win over the file itself.
_ENV_FILE = os.environ.get("ENV_FILE", ".env")
load_dotenv(BACKEND_DIR / f"{_ENV_FILE}.local")
load_dotenv(BACKEND_DIR / _ENV_FILE)


def _int(name: str, default: int) -> int:
    return int(os.environ.get(name, default))


def _float(name: str, default: float) -> float:
    return float(os.environ.get(name, default))


_LOCAL = "localhost:5432"

# Runtime app role: SELECT/INSERT only (see migration 0003/0004 grants).
DATABASE_URL = os.environ.get(
    "DATABASE_URL",
    f"postgresql+psycopg://ledger_app:localdev@{_LOCAL}/ledger_dev",
)

# Schema owner: runs migrations only.
MIGRATION_DATABASE_URL = os.environ.get(
    "MIGRATION_DATABASE_URL",
    f"postgresql+psycopg://ledger_owner:localdev@{_LOCAL}/ledger_dev",
)

TEST_DATABASE_URL = os.environ.get(
    "TEST_DATABASE_URL",
    f"postgresql+psycopg://ledger_app:localdev@{_LOCAL}/ledger_test",
)

TEST_OWNER_DATABASE_URL = os.environ.get(
    "TEST_OWNER_DATABASE_URL",
    f"postgresql+psycopg://ledger_owner:localdev@{_LOCAL}/ledger_test",
)

# The public demo's API role (grants in migration 0013), used by tests/test_demo_role.py.
TEST_DEMO_DATABASE_URL = os.environ.get(
    "TEST_DEMO_DATABASE_URL",
    f"postgresql+psycopg://ledger_demo:localdev@{_LOCAL}/ledger_test",
)

MIGRATION_ROUNDTRIP_DATABASE_URL = os.environ.get(
    "MIGRATION_ROUNDTRIP_DATABASE_URL",
    f"postgresql+psycopg://ledger_owner:localdev@{_LOCAL}/ledger_migration_test",
)

# Original PDFs, content-addressed. Holds raw PII: never commit, back up like the database.
# Relative paths resolve against backend/.
DOCUMENT_STORE_DIR = BACKEND_DIR / os.environ.get("DOCUMENT_STORE_DIR", "var/documents")

# Secrets: no defaults on purpose. Required only by code paths that tokenise or reveal PII.
PII_HMAC_KEY = os.environ.get("PII_HMAC_KEY")
PII_VAULT_KEY = os.environ.get("PII_VAULT_KEY")  # a Fernet key: Fernet.generate_key().decode()


def require(name: str) -> str:
    value = globals().get(name)
    if not value:
        raise RuntimeError(f"{name} is not set; see backend/.env.example")
    return value


# Errors (Sentry). No DSN means Sentry stays off, as in tests and local runs.
SENTRY_DSN = os.environ.get("SENTRY_DSN")
SENTRY_ENVIRONMENT = os.environ.get("SENTRY_ENVIRONMENT", "local")

# Tracing
LANGFUSE_PUBLIC_KEY = os.environ.get("LANGFUSE_PUBLIC_KEY")
LANGFUSE_SECRET_KEY = os.environ.get("LANGFUSE_SECRET_KEY")
LANGFUSE_HOST = os.environ.get("LANGFUSE_HOST")
LANGFUSE_TRACING_ENVIRONMENT = os.environ.get("LANGFUSE_TRACING_ENVIRONMENT", "local")
TRACING_ENABLED = bool(LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY)


OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY")
PINECONE_API_KEY = os.environ.get("PINECONE_API_KEY")
PINECONE_INDEX = os.environ.get("PINECONE_INDEX", "contracts")
# Exact snapshot, never an alias: tool_invocations and chat_turns record it for audit.
CHAT_MODEL = os.environ.get("CHAT_MODEL", "gpt-4.1-2025-04-14")
EXTRACTION_MODEL = os.environ.get("EXTRACTION_MODEL", CHAT_MODEL)
# gpt-4.1 list price per 1M tokens (in, out), OpenAI pricing page; update with EXTRACTION_MODEL
EXTRACTION_PRICE_PER_MTOK = (Decimal("2.00"), Decimal("8.00"))
VERIFIER_MODEL = os.environ.get("VERIFIER_MODEL", "gpt-6-luna")
VERIFIER_TIMEOUT_SECONDS = _float("VERIFIER_TIMEOUT_SECONDS", 30)
VERIFIER_CONCURRENCY = int(os.environ.get("VERIFIER_CONCURRENCY", 16))
# List prices per 1M tokens (in, out), OpenAI model page, checked 2026-10-15. The X1 report states list prices.
VERIFIER_PRICE_PER_MTOK = (Decimal("0.10"), Decimal("0.50"))
# Changing either means recreating the Pinecone index and re-indexing every document.
EMBEDDING_MODEL = os.environ.get("EMBEDDING_MODEL", "text-embedding-3-small")
EMBEDDING_DIMENSIONS = _int("EMBEDDING_DIMENSIONS", 1536)
EMBEDDING_PRICE_PER_MTOK = Decimal("0.02")

# LLM call limits
CHAT_TIMEOUT_SECONDS = _float("CHAT_TIMEOUT_SECONDS", 30)
EMBEDDING_TIMEOUT_SECONDS = _float("EMBEDDING_TIMEOUT_SECONDS", 15)
EXTRACTION_TIMEOUT_SECONDS = _float("EXTRACTION_TIMEOUT_SECONDS", 60)
LLM_MAX_RETRIES = _int("LLM_MAX_RETRIES", 3)
CHAT_TURN_TIMEOUT_SECONDS = _float("CHAT_TURN_TIMEOUT_SECONDS", 60)

# Pinecone serverless placement (used when creating the index) and per-call timeout
PINECONE_CLOUD = os.environ.get("PINECONE_CLOUD", "aws")
PINECONE_REGION = os.environ.get("PINECONE_REGION", "us-east-1")
PINECONE_TIMEOUT_SECONDS = _float("PINECONE_TIMEOUT_SECONDS", 10)


def parse_frontend_origins(raw: str | None) -> list[str]:
    """FRONTEND_URL: comma-separated browser origins allowed to call the API. A scheme is required."""
    origins = [part.strip().rstrip("/") for part in (raw or "").split(",") if part.strip()]
    for origin in origins:
        if not origin.startswith(("https://", "http://")):
            raise ValueError(f"FRONTEND_URL entry {origin!r} needs a scheme, e.g. https://example.com")
    return origins


# Unset (local dev uses the Vite /api proxy, same origin) means no CORS middleware is installed.
FRONTEND_ORIGINS = parse_frontend_origins(os.environ.get("FRONTEND_URL"))

# Public demo (docs/superpowers/specs/2026-09-30-demo-mode-and-guest-overlay-design.md): the write routes that change
# shared state are not mounted, and guest decisions go to per-guest overlays. Off unless set to 1, true or yes.
DEMO_MODE = os.environ.get("DEMO_MODE", "").strip().lower() in {"1", "true", "yes"}

# Demo user sign-in (POST /session): off unless explicitly enabled.
SESSION_SIGNIN_ENABLED = os.environ.get("SESSION_SIGNIN_ENABLED", "").strip().lower() in {"1", "true", "yes"}
SESSION_TTL_DAYS = _int("SESSION_TTL_DAYS", 7)

# Public demo chat rate limits (P3), each a sliding window: per guest, and per client IP so a script that registers
# a new guest for every request is still capped. Each chat turn is an LLM call, so these bound the spend.
CHAT_LIMIT_PER_GUEST = _int("CHAT_LIMIT_PER_GUEST", 10)
CHAT_LIMIT_PER_IP = _int("CHAT_LIMIT_PER_IP", 30)
CHAT_LIMIT_WINDOW_SECONDS = _int("CHAT_LIMIT_WINDOW_SECONDS", 600)
CHAT_MAX_IN_FLIGHT = _int("CHAT_MAX_IN_FLIGHT", 0)  # X3: chat turns in flight per process; 0 = no limit
CHAT_BUSY_RETRY_SECONDS = _int("CHAT_BUSY_RETRY_SECONDS", 3)  # Retry-After base; 0 to 2 s of jitter is added

# Shared rate-limit windows (N5). Set = the limiter lives in Redis, correct across workers and replicas; unset = in
# process memory (local development, single process). Short timeouts: a Redis outage must fail fast (and open).
REDIS_URL = os.environ.get("REDIS_URL") or None
TEST_REDIS_URL = os.environ.get("TEST_REDIS_URL", "redis://localhost:6379/15")
REDIS_TIMEOUT_SECONDS = _float("REDIS_TIMEOUT_SECONDS", 0.5)

# Retrieval tuning. MIN_DENSE_SIMILARITY: calibrated 2026-10-01 on the demo corpus with scripts/calibrate_relevance.py
# (reports/relevance-bd36247ba3f7.json); chosen inside the empty band 0.452–0.484 between the highest gateable junk and
# the lowest answerable.
SEARCH_CANDIDATES = _int("SEARCH_CANDIDATES", 20)
SEARCH_TOP_K = _int("SEARCH_TOP_K", 8)  # hits per search sent to the model; 5 kept every expected passage (T7) but is not adopted: untested on real turns
MIN_DENSE_SIMILARITY = _float("MIN_DENSE_SIMILARITY", 0.46)

# Load tests only: serve retrieval from the stub index instead of Pinecone (scripts/load/README.md). Off unless 1.
LOADTEST_STUB_VECTORS = os.environ.get("LOADTEST_STUB_VECTORS", "") == "1"

# Ingestion
MAX_UPLOAD_BYTES = _int("MAX_UPLOAD_BYTES", 20 * 1024 * 1024)
WORKER_POLL_SECONDS = _float("WORKER_POLL_SECONDS", 2.0)
