from typing import Optional


class PortError(Exception):
    """Base exception for port-related errors."""

    def __init__(self, message: str, *, retryable: bool = False) -> None:
        super().__init__(message)
        self.retryable = retryable


class PortAuthError(PortError):
    """Authentication error in a port operation."""

    def __init__(self, message: str) -> None:
        super().__init__(message, retryable=False)


class PortValidationError(PortError):
    """Validation error in a port operation."""

    def __init__(self, message: str) -> None:
        super().__init__(message, retryable=False)


class PortConflictError(PortError):
    """Conflict error in a port operation."""

    def __init__(self, message: str) -> None:
        super().__init__(message, retryable=False)


class PortUnavailable(PortError):
    """Port service is unavailable."""

    def __init__(self, message: str) -> None:
        super().__init__(message, retryable=True)


class PortRateLimited(PortError):
    """Port service is rate limiting the request."""

    def __init__(self, message: str, *, retry_after: Optional[float] = None) -> None:
        super().__init__(message, retryable=True)
        self.retry_after = retry_after
