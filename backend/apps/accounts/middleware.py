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

API_PREFIX = "/api/"


def _forbidden(message: str) -> JsonResponse:
    return JsonResponse(
        {"error": {"code": "PERMISSION_DENIED", "message": message, "details": {}}},
        status=403,
    )


class ProxySecretMiddleware:
    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        # Set on every request so later code (client IP, CSRF, audit) can rely on it.
        request.from_proxy = False  # type: ignore[attr-defined]

        path = request.path
        if not path.startswith(API_PREFIX) or any(
            path.startswith(exempt) for exempt in settings.PROXY_SECRET_EXEMPT_PATHS
        ):
            return self.get_response(request)

        sent = request.headers.get("X-Proxy-Secret")
        if sent is not None:
            expected = settings.PROXY_SECRET
            # Constant-time comparison; an unset secret never matches.
            if not expected or not hmac.compare_digest(sent.encode(), expected.encode()):
                return _forbidden("Invalid proxy secret.")
            request.from_proxy = True  # type: ignore[attr-defined]
            return self.get_response(request)

        auth = request.headers.get("Authorization", "")
        if auth[:7].lower() == "bearer " and auth[7:].strip():
            return self.get_response(request)

        return _forbidden("Use the web app, or send a Bearer token.")
