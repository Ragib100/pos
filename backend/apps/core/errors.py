"""One error envelope for every API error (CONTRACTS.md, section 2), and the request ID.

    {"error": {"code": "...", "message": "...", "details": {...}, "request_id": "..."}}

Business code raises `ApiError(code, message, status, details)`. DRF's own exceptions (validation,
not found, throttling, authentication) are translated to the documented codes here.
"""

import uuid
from collections.abc import Callable
from typing import Any

from django.core.exceptions import PermissionDenied as DjangoPermissionDenied
from django.http import Http404, HttpRequest, HttpResponse
from rest_framework import exceptions, status
from rest_framework.response import Response

REQUEST_ID_HEADER = "X-Request-ID"


class ApiError(exceptions.APIException):
    """An error with a documented code (CONTRACTS.md), e.g. `ApiError("LAST_OWNER", "...", 409)`."""

    def __init__(
        self,
        code: str,
        message: str,
        status_code: int = status.HTTP_400_BAD_REQUEST,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(detail=message, code=code)
        self.status_code = status_code
        self.error_code = code
        self.message = message
        self.details = details or {}


_DRF_CODES: list[tuple[type[exceptions.APIException], str]] = [
    (exceptions.ValidationError, "VALIDATION_ERROR"),
    (exceptions.ParseError, "VALIDATION_ERROR"),
    (exceptions.NotAuthenticated, "AUTH_SESSION_ENDED"),
    (exceptions.AuthenticationFailed, "AUTH_SESSION_ENDED"),
    (exceptions.PermissionDenied, "PERMISSION_DENIED"),
    (exceptions.NotFound, "NOT_FOUND"),
    (exceptions.Throttled, "THROTTLED"),
    (exceptions.MethodNotAllowed, "METHOD_NOT_ALLOWED"),
    (exceptions.UnsupportedMediaType, "VALIDATION_ERROR"),
    (exceptions.NotAcceptable, "VALIDATION_ERROR"),
]


def _code_for(exc: exceptions.APIException) -> str:
    for klass, code in _DRF_CODES:
        if isinstance(exc, klass):
            return code
    return "ERROR"


def error_body(code: str, message: str, details: dict[str, Any], request_id: str) -> dict:
    return {
        "error": {"code": code, "message": message, "details": details, "request_id": request_id}
    }


def _view_is_atomic(request: object) -> bool:
    """False for views wrapped in `transaction.non_atomic_requests` (login, health)."""
    match = getattr(request, "resolver_match", None)
    return not getattr(getattr(match, "func", None), "_non_atomic_requests", None)


def exception_handler(exc: Exception, context: dict[str, Any]) -> Response | None:
    """DRF `EXCEPTION_HANDLER`: wrap every API error in the envelope. Returns None (a 500) for
    unexpected errors, which Sentry records.

    Like DRF's own handler it marks the request transaction for rollback, but only for views that
    run in one: a view outside it (login) commits its own work, such as a failed-login count."""
    if isinstance(exc, Http404):
        exc = exceptions.NotFound()
    elif isinstance(exc, DjangoPermissionDenied):
        exc = exceptions.PermissionDenied()
    if not isinstance(exc, exceptions.APIException):
        return None
    request = context.get("request")
    request_id = getattr(request, "request_id", "") if request is not None else ""
    if isinstance(exc, ApiError):
        code, message, details = exc.error_code, exc.message, exc.details
    elif isinstance(exc, exceptions.ValidationError):
        code, message = "VALIDATION_ERROR", "Some fields are not valid."
        details = exc.detail if isinstance(exc.detail, dict) else {"non_field_errors": exc.detail}
    else:
        code, message, details = _code_for(exc), str(exc.detail), {}
        if isinstance(exc, exceptions.Throttled) and exc.wait is not None:
            details = {"retry_after_seconds": int(exc.wait)}
    headers = {}
    auth_header = getattr(exc, "auth_header", None)
    if auth_header:
        headers["WWW-Authenticate"] = auth_header
    wait = getattr(exc, "wait", None)
    if wait:
        headers["Retry-After"] = str(int(wait))
    if _view_is_atomic(request):
        # Imported here: rest_framework.views loads the authentication classes, which import
        # this module, so a top-level import would be circular.
        from rest_framework.views import set_rollback

        set_rollback()
    return Response(
        error_body(code, message, details, request_id), status=exc.status_code, headers=headers
    )


class RequestIdMiddleware:
    """Gives every request an ID (the client's `X-Request-ID`, or a new one) and echoes it back."""

    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        sent = request.headers.get(REQUEST_ID_HEADER, "")
        request_id = sent if 0 < len(sent) <= 100 and sent.isprintable() else uuid.uuid4().hex
        request.request_id = request_id  # type: ignore[attr-defined]
        response = self.get_response(request)
        response[REQUEST_ID_HEADER] = request_id
        return response
