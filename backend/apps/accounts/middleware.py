"""Proxy trust for API requests (D-056).

Browser traffic reaches Django only through the Next.js proxy, which adds the shared
`X-Proxy-Secret` header. Native clients call the API directly with `Authorization: Bearer`.
Any other /api/ request is refused before it reaches a view.

This middleware only decides where a request may come from. The Bearer token itself is
validated later by the API authentication class (D-020).
"""

import hmac
from collections.abc import Callable

from django.conf import settings
from django.http import HttpRequest, HttpResponse, JsonResponse

from apps.core.errors import error_body

API_PREFIX = "/api/"


def _forbidden(request: HttpRequest, message: str) -> JsonResponse:
    request_id = getattr(request, "request_id", "")
    return JsonResponse(error_body("PERMISSION_DENIED", message, {}, request_id), status=403)


def client_ip(request: HttpRequest) -> str:
    """The client's IP address (D-056, D-076). Through the Next.js proxy (secret checked), the first
    `X-Forwarded-For` entry is the browser's. Otherwise the last entry is the one Render's own proxy
    added (anything before it could be forged by the client); without the header, the socket."""
    forwarded = [
        part.strip()
        for part in request.headers.get("X-Forwarded-For", "").split(",")
        if part.strip()
    ]
    if forwarded:
        return forwarded[0] if getattr(request, "from_proxy", False) else forwarded[-1]
    return str(request.META.get("REMOTE_ADDR", ""))


class ProxySecretMiddleware:
    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        # Set on every request so later code (client IP, CSRF, audit) can rely on it.
        request.from_proxy = False  # type: ignore[attr-defined]

        path = request.path
        if not path.startswith(API_PREFIX):
            return self.get_response(request)

        sent = request.headers.get("X-Proxy-Secret")
        if sent is not None:
            expected = settings.PROXY_SECRET
            # Constant-time comparison; an unset secret never matches.
            if not expected or not hmac.compare_digest(sent.encode(), expected.encode()):
                return _forbidden(request, "Invalid proxy secret.")
            request.from_proxy = True  # type: ignore[attr-defined]
            return self.get_response(request)

        # Without the secret: the public paths (health checks, and the login endpoints a native
        # client calls before it has a token), or a Bearer token.
        if any(path.startswith(exempt) for exempt in settings.PROXY_SECRET_EXEMPT_PATHS):
            return self.get_response(request)
        auth = request.headers.get("Authorization", "")
        if auth[:7].lower() == "bearer " and auth[7:].strip():
            return self.get_response(request)

        return _forbidden(request, "Use the web app, or send a Bearer token.")
