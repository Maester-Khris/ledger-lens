from dataclasses import dataclass
from datetime import datetime
from typing import Literal, Mapping, Protocol, Sequence, runtime_checkable

from .errors import PortValidationError


@dataclass(frozen=True)
class CrmTask:
    subject: str
    due_at: datetime
    body: str | None = None
    contact_ref: str | None = None

    def __post_init__(self) -> None:
        if not self.subject or self.subject.strip() == "":
            raise PortValidationError("subject must not be blank")
        if self.due_at.tzinfo is None:
            raise PortValidationError("due_at must be an aware datetime")


@dataclass(frozen=True)
class CrmNote:
    body: str
    occurred_at: datetime
    contact_ref: str | None = None

    def __post_init__(self) -> None:
        if not self.body or self.body.strip() == "":
            raise PortValidationError("body must not be blank")
        if self.occurred_at.tzinfo is None:
            raise PortValidationError("occurred_at must be an aware datetime")


@dataclass(frozen=True)
class CrmRecord:
    kind: Literal["task", "note"]
    external_id: str


@dataclass(frozen=True)
class CrmEvent:
    type: str
    external_id: str
    effective_at: datetime
    source: str
    raw_hash: str


@runtime_checkable
class CrmPort(Protocol):
    """Port for CRM operations. no idempotency key, the caller dedupes; parse_webhook raises PortAuthError on a bad signature."""

    def create_task(self, task: CrmTask) -> CrmRecord: ...

    def add_note(self, note: CrmNote) -> CrmRecord: ...

    def parse_webhook(self, method: str, uri: str, headers: Mapping[str, str], body: bytes, *, now_ms: int) -> Sequence[CrmEvent]: ...
