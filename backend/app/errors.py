class DomainError(Exception):
    """An expected business error that the API renders as RFC 9457 problem+json."""

    status: int = 500
    type_slug: str = "internal-error"
    title: str = "Internal error"
    is_fault: bool = True  # a 5xx that is our fault is logged as an error

    def __init__(self, detail: str, **extensions: object) -> None:
        super().__init__(detail)
        self.detail = detail
        self.extensions = extensions

    def headers(self) -> dict[str, str]:
        return {}




class GuestRequired(DomainError):
    """Demo mode: a decision needs a known guest, so it can never fall through to the shared tables."""

    status = 400
    type_slug = "guest-required"
    title = "A known guest is required"


class RateLimited(DomainError):
    """Public demo: a guest or an IP asked too many questions within the window (P3)."""

    status = 429
    type_slug = "rate-limited"
    title = "Too many questions"

    def __init__(self, retry_after: int) -> None:
        super().__init__(f"Too many questions for now; try again in {retry_after} seconds.", retry_after=retry_after)
        self.retry_after = retry_after

    def headers(self) -> dict[str, str]:
        return {"Retry-After": str(self.retry_after)}


class AssistantBusy(DomainError):
    """Past this process's limit of chat turns in flight (X3). It is a 503, not a 429: the server is full, and the
    caller did nothing wrong."""

    status = 503
    type_slug = "busy"
    title = "Assistant busy"
    is_fault = False  # shedding load is the intended answer; deps.take_turn_slot logs a warning

    def __init__(self, retry_after: int) -> None:
        super().__init__(f"The assistant is busy right now; try again in {retry_after} seconds.", retry_after=retry_after)
        self.retry_after = retry_after

    def headers(self) -> dict[str, str]:
        return {"Retry-After": str(self.retry_after)}


class TurnNotFound(DomainError):
    """The chat turn does not exist, or belongs to another guest: both look the same to the caller."""

    status = 404
    type_slug = "turn-not-found"
    title = "Chat turn not found"


class FeedbackLimitReached(DomainError):
    """One guest may leave a few rows per reply (a thumb, a comment, a change of mind), not an unbounded number."""

    status = 429
    type_slug = "feedback-limit"
    title = "Too much feedback on one answer"

    def __init__(self) -> None:
        super().__init__("This answer already has the maximum number of feedback entries.")


class ChatForbidden(DomainError):
    status = 403
    type_slug = "chat-forbidden"
    title = "Chat is not available for your role"
    is_fault = False


class SessionBindingMismatch(DomainError):
    """A chat session belongs to the caller and household scope that started it. The detail never says whose or which."""

    status = 409
    type_slug = "session-binding-mismatch"
    title = "Conversation bound to a different scope"
    is_fault = False


class Unauthorized(DomainError):
    """Bearer token or sign-in credentials are missing, expired, invalid, or belong to an inactive/other-tenant user."""

    status = 401
    type_slug = "unauthorized"
    title = "Sign-in required or invalid"
    is_fault = False


class OperationForbidden(DomainError):
    """The caller's role has no access to this operation at all (the matrix says none). A record that merely sits outside
    the caller's households is a 404 instead, so that existence does not leak."""

    status = 403
    type_slug = "operation-forbidden"
    title = "Not permitted for your role"
    is_fault = False
