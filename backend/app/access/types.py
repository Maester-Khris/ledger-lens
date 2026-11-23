from dataclasses import dataclass
from enum import Enum
import uuid
from typing import Literal

# Pure types shared by models, DAO, and the permission matrix. No SQLAlchemy or FastAPI imports here.


class Role(str, Enum):
    advisor = "advisor"
    billing_ops = "billing_ops"
    compliance = "compliance"
    admin = "admin"


class Operation(str, Enum):
    chat_read_client_docs = "chat_read_client_docs"
    read_firm_docs = "read_firm_docs"
    see_unassigned = "see_unassigned"
    assign_document = "assign_document"
    propose_fee = "propose_fee"
    approve_fee = "approve_fee"
    reverse_posting = "reverse_posting"
    view_ledger = "view_ledger"
    access_log = "access_log"
    gl_export = "gl_export"
    assign_users = "assign_users"


class Level(str, Enum):
    none = "none"
    own = "own"
    all = "all"
    read_all = "read_all"


@dataclass(frozen=True)
class Principal:
    kind: Literal["user", "guest", "anonymous"]
    tenant_id: uuid.UUID
    user_id: uuid.UUID | None = None
    role: Role | None = None
    guest_id: uuid.UUID | None = None
