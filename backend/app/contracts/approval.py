import uuid
from collections.abc import Mapping, Sequence
from typing import Protocol

from sqlalchemy.orm import Session

from app.billing import dao as billing_dao
from app.documents import dao as documents_dao
from app.documents.types import DocumentScope
from app.governance.errors import PlacementChanged
from app.ledger.types import Direction

COMPARE_TOOL_NAME = "compare_contract_to_billing"


class InvocationLike(Protocol):
    tenant_id: uuid.UUID
    tool_name: str
    input: Mapping[str, object]
    proposed_entries: Sequence[Mapping[str, object]] | None


def _account_ids_by_direction(
    entries: Sequence[Mapping[str, object]] | None,
) -> tuple[set[uuid.UUID], set[uuid.UUID]]:
    debits: set[uuid.UUID] = set()
    credits: set[uuid.UUID] = set()
    for entry in entries or ():
        raw_direction = entry.get("direction")
        raw_account_id = entry.get("account_id")
        if raw_account_id is None:
            continue
        account_id = raw_account_id if isinstance(raw_account_id, uuid.UUID) else uuid.UUID(str(raw_account_id))
        if raw_direction in (Direction.debit, Direction.debit.value):
            debits.add(account_id)
        elif raw_direction in (Direction.credit, Direction.credit.value):
            credits.add(account_id)
    return debits, credits


def check_approval(session: Session, invocation: InvocationLike) -> None:
    """Refuse approving a compare_contract_to_billing proposal if the document moved out of its household."""
    if invocation.tool_name != COMPARE_TOOL_NAME:
        return

    raw_document_id = invocation.input.get("document_id")
    if raw_document_id is None:
        raise PlacementChanged("Fee correction proposal has no document_id.")
    try:
        document_id = raw_document_id if isinstance(raw_document_id, uuid.UUID) else uuid.UUID(str(raw_document_id))
    except ValueError as exc:
        raise PlacementChanged("Fee correction proposal has an invalid document_id.") from exc

    document = documents_dao.find_document(session, invocation.tenant_id, document_id)
    placement = documents_dao.current_placement(session, document_id)
    if document is None:
        raise PlacementChanged(f"Document {document_id} does not exist for this tenant.")

    if (
        placement is None
        or placement.scope is not DocumentScope.client
        or placement.household_id is None
        or billing_dao.find_household(session, invocation.tenant_id, placement.household_id) is None
    ):
        raise PlacementChanged(f"Document {document_id} is no longer placed in a client household.")

    try:
        debit_ids, credit_ids = _account_ids_by_direction(invocation.proposed_entries)
    except ValueError as exc:
        raise PlacementChanged("Fee correction proposal has invalid account_id entries.") from exc

    linked_accounts = billing_dao.household_linked_account_ids(session, placement.household_id)
    revenue_accounts = billing_dao.household_revenue_account_ids(session, placement.household_id)
    if not debit_ids or not debit_ids.issubset(linked_accounts):
        raise PlacementChanged(
            f"Document {document_id} moved: proposed debit account is not linked to household {placement.household_id}."
        )
    if not credit_ids or not credit_ids.issubset(revenue_accounts):
        raise PlacementChanged(
            f"Document {document_id} moved: proposed credit account is not a fee schedule revenue account for household {placement.household_id}."
        )
