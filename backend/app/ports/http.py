import json
import socket
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Any, Callable, Optional, Union

from .errors import PortUnavailable

@dataclass(frozen=True)
class HttpRequest:
    """HTTP request representation."""
    method: str
    url: str
    headers: dict[str, str]
    body: Optional[bytes] = None

@dataclass(frozen=True)
class HttpResponse:
    """HTTP response representation."""
    status: int
    headers: dict[str, str]
    body: bytes

    def json(self) -> Any:
        """Parse response body as JSON."""
        return json.loads(self.body)

HttpSend = Callable[[HttpRequest], HttpResponse]

def urllib_send(req: HttpRequest, timeout: float = 30.0) -> HttpResponse:
    """Send HTTP request using urllib.request."""
    try:
        url = req.url
        method = req.method
        headers = req.headers
        data = req.body

        request = urllib.request.Request(url, data=data, headers=headers, method=method)

        with urllib.request.urlopen(request, timeout=timeout) as response:
            status = response.status
            response_headers = dict(response.headers)
            response_body = response.read()

        return HttpResponse(status=status, headers=response_headers, body=response_body)

    except urllib.error.HTTPError as e:
        status = e.code
        error_headers = dict(e.headers)
        error_body = e.read()
        return HttpResponse(status=status, headers=error_headers, body=error_body)

    except (urllib.error.URLError, TimeoutError) as e:
        raise PortUnavailable(str(e)) from e
