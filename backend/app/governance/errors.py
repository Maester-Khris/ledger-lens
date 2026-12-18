from app.errors import DomainError


class InvocationNotFound(DomainError):
    status = 404
    type_slug = "invocation-not-found"
    title = "Tool invocation not found"


class NotCritical(DomainError):
    status = 422
    type_slug = "not-critical"
    title = "Only critical tool results (ones that would post to the ledger) take a decision"


class AlreadyDecided(DomainError):
    status = 409
    type_slug = "already-decided"
    title = "This tool invocation has already been decided"


class PlacementChanged(DomainError):
    status = 409
    type_slug = "placement-changed"
    title = "Document placement changed since proposal"

class MakerCheckerViolation(DomainError):
    """The approver proposed it, or already gave the first of its two approvals."""

    status = 403
    type_slug = "maker-checker"
    title = "This proposal needs a different approver"
    is_fault = False


class ProposalNotFound(DomainError):
    status = 404
    type_slug = "proposal-not-found"
    title = "Posting proposal not found"
