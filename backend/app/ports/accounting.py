from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Literal, Protocol, runtime_checkable

from .errors import PortValidationError


@dataclass(frozen=True)
class CreditLine:
    description: str
    amount: Decimal
    item_ref: str

    def __post_init__(self) -> None:
        if self.amount <= 0:
            raise PortValidationError("amount must be positive")


@dataclass(frozen=True)
class CreditMemoRequest:
    idempotency_key: str
    customer_ref: str
    txn_date: date
    lines: tuple[CreditLine, ...]
    memo: str | None = None

    def __post_init__(self) -> None:
        if not self.idempotency_key or self.idempotency_key.strip() == "":
            raise PortValidationError("idempotency_key must not be blank")
        if not self.customer_ref or self.customer_ref.strip() == "":
            raise PortValidationError("customer_ref must not be blank")
        if len(self.lines) == 0:
            raise PortValidationError("lines must not be empty")


@dataclass(frozen=True)
class RefundReceiptRequest:
    idempotency_key: str
    customer_ref: str
    txn_date: date
    lines: tuple[CreditLine, ...]
    deposit_to_account_ref: str
    memo: str | None = None

    def __post_init__(self) -> None:
        if not self.idempotency_key or self.idempotency_key.strip() == "":
            raise PortValidationError("idempotency_key must not be blank")
        if not self.customer_ref or self.customer_ref.strip() == "":
            raise PortValidationError("customer_ref must not be blank")
        if len(self.lines) == 0:
            raise PortValidationError("lines must not be empty")
        if not self.deposit_to_account_ref or self.deposit_to_account_ref.strip() == "":
            raise PortValidationError("deposit_to_account_ref must not be blank")


@dataclass(frozen=True)
class AccountingDocument:
    kind: Literal["credit_memo", "refund_receipt"]
    external_id: str
    sync_token: str
    total: Decimal
    txn_date: date


@runtime_checkable
class AccountingPort(Protocol):
    """Port for accounting operations. idempotency_key makes a retried create safe."""

    def create_credit_memo(self, req: CreditMemoRequest) -> AccountingDocument: ...

    def create_refund_receipt(self, req: RefundReceiptRequest) -> AccountingDocument: ...
