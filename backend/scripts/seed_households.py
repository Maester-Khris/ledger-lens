"""Seed demo households and backfill document placements for a tenant.

Usage (from backend/):
    $PYDEV/bin/python scripts/seed_households.py          # dry run, prints what would happen
    $PYDEV/bin/python scripts/seed_households.py --apply  # writes placements, then seeds users
"""
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
import sys
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.billing.models import Household  # noqa: E402
from app.documents import dao as documents_dao  # noqa: E402
from app.documents.models import Document, DocumentPlacement  # noqa: E402
from app.documents.types import DocumentScope  # noqa: E402
from app.access.rls import FIRM_CONTEXT, bound_factory  # noqa: E402
from app.ledger.db import SessionLocal  # noqa: E402
from app.ledger.types import DEMO_TENANT_ID  # noqa: E402

BOOKS: dict[str, tuple[str, str, str]] = {
    "advisor_a": ("Tremblay", "Bergeron", "Lindqvist"),
    "advisor_b": ("Okafor", "Whitfield", "Marchetti"),
    "advisor_c": ("Castellano", "Dubois-Reid", "Nakamura"),
}

@dataclass(frozen=True)
class BackfillResult:
    books: dict[str, tuple[uuid.UUID, ...]]
    placed: int

def backfill(session: Session, tenant_id: uuid.UUID) -> BackfillResult:
    """Create/reuse 9 households, then place this tenant's unassigned contract documents.

    Returns a BackfillResult with the advisor->household_id mapping and the number of
    placement rows written (client + firm). Never commits; caller decides.
    """
    # 1. Ensure 9 households exist (reuse by name)
    household_names_in_order: list[str] = []
    for book in BOOKS.values():
        household_names_in_order.extend(book)

    household_ids: list[uuid.UUID] = []
    for name in household_names_in_order:
        existing = session.scalar(
            select(Household.id).where(
                Household.tenant_id == tenant_id,
                Household.name == name,
            )
        )
        if existing is not None:
            household_ids.append(existing)
        else:
            hh = Household(tenant_id=tenant_id, name=name)
            session.add(hh)
            session.flush()
            household_ids.append(hh.id)

    # 2. Idempotency: if any placement by this script exists for this tenant, bail out
    existing_seed = session.scalar(
        select(DocumentPlacement.id)
        .join(Document, Document.id == DocumentPlacement.document_id)
        .where(
            Document.tenant_id == tenant_id,
            DocumentPlacement.placed_by == "seed_households",
        )
        .limit(1)
    )
    if existing_seed is not None:
        books_result: dict[str, tuple[uuid.UUID, ...]] = {}
        idx = 0
        for advisor, names in BOOKS.items():
            books_result[advisor] = tuple(household_ids[idx : idx + 3])
            idx += 3
        return BackfillResult(books=books_result, placed=0)

    # 3. Candidates: this tenant's documents ordered by document_key, unassigned or None placement
    docs = session.scalars(
        select(Document)
        .where(Document.tenant_id == tenant_id)
        .order_by(Document.document_key)
    ).all()

    candidates: list[Document] = []
    for doc in docs:
        placement = documents_dao.current_placement(session, doc.id)
        if placement is None or placement.scope is DocumentScope.unassigned:
            candidates.append(doc)

    # 4. Determine placement plan
    # Last 6 -> stay unassigned (no new row)
    # 3 before that -> firm with household_id None
    # All earlier -> client, round-robin over 9 household_ids
    n = len(candidates)
    if n <= 9:
        books_result = {}
        idx = 0
        for advisor, names in BOOKS.items():
            books_result[advisor] = tuple(household_ids[idx : idx + 3])
            idx += 3
        return BackfillResult(books=books_result, placed=0)

    client_candidates = candidates[: n - 9]
    firm_candidates = candidates[n - 9 : n - 6]
    # unassigned_candidates = candidates[n - 6:]  # no rows written

    # 5. Write placement rows
    placed_count = 0
    for i, doc in enumerate(client_candidates):
        hh_id = household_ids[i % 9]
        documents_dao.place_document(
            session, doc.id, DocumentScope.client, hh_id, "seed_households"
        )
        placed_count += 1

    for doc in firm_candidates:
        documents_dao.place_document(
            session, doc.id, DocumentScope.firm, None, "seed_households"
        )
        placed_count += 1

    session.flush()

    books_result = {}
    idx = 0
    for advisor, names in BOOKS.items():
        books_result[advisor] = tuple(household_ids[idx : idx + 3])
        idx += 3

    return BackfillResult(books=books_result, placed=placed_count)

def main() -> None:
    import argparse

    parser = argparse.ArgumentParser(description="Seed demo households and backfill document placements")
    parser.add_argument("--apply", action="store_true", help="Write changes and seed users")
    args = parser.parse_args()

    with bound_factory(SessionLocal, FIRM_CONTEXT)() as session:
        result = backfill(session, DEMO_TENANT_ID)

        if args.apply:
            from scripts.seed_users import seed_users

            seed_users(session, DEMO_TENANT_ID, result.books)
            print(f"Applied: placed {result.placed} documents")
        else:
            session.rollback()
            print(f"Dry run: would place {result.placed} documents (no changes written)")
        for advisor, names in BOOKS.items():
            print(f"  {advisor}: {', '.join(names)}")

if __name__ == "__main__":
    main()
