"""Session token authentication for DRF (D-020, D-045).

Reads the token from the `__Host-pos_session` cookie (web, through the Next.js proxy) or from
`Authorization: Bearer` (native clients), finds the session by the token's hash and refuses it
when it is revoked, expired or idle, when the user is disabled, or when its membership or shop is
no longer active. Then it sets the session's shop as the tenant context for RLS (rule 2): the shop
comes from the verified session, never from the client. Cookie requests with unsafe methods must
pass Django's CSRF check; Bearer requests are exempt.
"""

from typing import Any

from django.conf import settings
from django.db import connection
from drf_spectacular.extensions import OpenApiAuthenticationExtension
from rest_framework import status
from rest_framework.authentication import BaseAuthentication, CSRFCheck
from rest_framework.request import Request

from apps.accounts.models import AuthSession, User
from apps.accounts.selectors import session_by_token_hash, usable_membership
from apps.accounts.services import hash_token, session_is_live, touch_session
from apps.core.errors import ApiError
from apps.core.tenancy import set_shop_context


def session_ended() -> ApiError:
    return ApiError(
        "AUTH_SESSION_ENDED", "Your session has ended. Sign in again.", status.HTTP_401_UNAUTHORIZED
    )


def _token_from(request: Request) -> tuple[str | None, bool]:
    """The token and whether it came from the cookie."""
    header = request.headers.get("Authorization", "")
    if header[:7].lower() == "bearer ":
        return header[7:].strip() or None, False
    cookie = request.COOKIES.get(settings.AUTH_SESSION_COOKIE)
    return cookie or None, True


def _enforce_csrf(request: Request) -> None:
    def no_response(request: Any) -> None:  # CSRFCheck needs a callable; it is never called
        return None

    check = CSRFCheck(no_response)  # type: ignore[arg-type]
    check.process_request(request)
    reason = check.process_view(request, None, (), {})
    if reason:
        raise ApiError(
            "PERMISSION_DENIED", "CSRF check failed. Reload the page.", status.HTTP_403_FORBIDDEN
        )


class SessionTokenAuthentication(BaseAuthentication):
    def authenticate(self, request: Request) -> tuple[User, AuthSession] | None:
        token, from_cookie = _token_from(request)
        if token is None:
            return None
        session = session_by_token_hash(hash_token(token))
        if session is None or not session_is_live(session) or not session.user.is_active:
            raise session_ended()
        request.shop_id = None  # type: ignore[attr-defined]
        if session.membership_id is not None:
            row = usable_membership(session.user_id, session.membership_id)
            if row is None:
                raise session_ended()
            request.shop_id = row.shop_id  # type: ignore[attr-defined]
            # Views outside the request transaction (verify-pin) open their own with
            # `shop_context(request.shop_id)`; until then they see no shop rows at all.
            if connection.in_atomic_block:
                set_shop_context([row.shop_id])
        if from_cookie and request.method not in ("GET", "HEAD", "OPTIONS", "TRACE"):
            _enforce_csrf(request)
        touch_session(session)
        request.from_cookie = from_cookie  # type: ignore[attr-defined]
        return session.user, session

    def authenticate_header(self, request: Request) -> str:
        return "Bearer"  # makes DRF answer 401, not 403, when no session is sent


class SessionTokenScheme(OpenApiAuthenticationExtension):  # type: ignore[no-untyped-call]
    target_class = "apps.accounts.authentication.SessionTokenAuthentication"
    name = ["sessionCookie", "bearerToken"]

    def get_security_definition(self, auto_schema: Any) -> list[dict[str, Any]]:
        return [
            {"type": "apiKey", "in": "cookie", "name": settings.AUTH_SESSION_COOKIE},
            {"type": "http", "scheme": "bearer"},
        ]
