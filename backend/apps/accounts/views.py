"""Authentication and session operations (API.md 4.1, D-020, D-043, D-045, D-063)."""

from typing import Any

from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.middleware.csrf import get_token
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from apps.accounts import selectors, services
from apps.accounts.middleware import client_ip
from apps.accounts.models import AuthSession
from apps.accounts.permissions import IsSignedIn, IsSignedInMayChangePassword
from apps.accounts.serializers import (
    ChangePasswordRequest,
    ContextRequest,
    LoginRequest,
    LoginResponse,
    MembershipOut,
    MeResponse,
)
from apps.core.errors import ApiError

TAGS = ["auth"]
CLIENT_TYPE_HEADER = OpenApiParameter(
    "X-Client-Type",
    str,
    OpenApiParameter.HEADER,
    enum=["web", "native"],
    description="`web` (default): the token is set as a cookie. `native`: it is also returned.",
)


class LoginThrottle(SimpleRateThrottle):
    """Login attempts per client IP (D-020), on top of the per-account lockout (D-043)."""

    scope = "login"

    def get_cache_key(self, request: Request, view: Any) -> str:
        return self.cache_format % {"scope": self.scope, "ident": client_ip(request)}


def _set_session_cookie(response: Response, token: str, session: AuthSession) -> None:
    response.set_cookie(
        settings.AUTH_SESSION_COOKIE,
        token,
        expires=session.expires_at,
        httponly=True,
        secure=True,
        samesite="Lax",
        path="/",
    )


def _deliver_token(request: Request, response: Response, token: str, session: AuthSession) -> None:
    """Web: an httpOnly cookie (never readable by scripts). Native: the token in the body."""
    if request.headers.get("X-Client-Type", "web").lower() == "native" or not getattr(
        request, "from_cookie", True
    ):
        response.data["token"] = token
    else:
        _set_session_cookie(response, token, session)
        get_token(request)  # sets the csrftoken cookie the web client sends back (D-045)


@extend_schema(tags=TAGS)
class LoginView(APIView):
    """`auth.login`. Not inside the request transaction (see urls.py): a wrong password must be
    counted even though the request fails."""

    authentication_classes: list[type] = []
    permission_classes = [AllowAny]
    throttle_classes = [LoginThrottle]

    @extend_schema(
        operation_id="auth_login",
        summary="Sign in with phone or email and password",
        request=LoginRequest,
        responses={200: LoginResponse},
        parameters=[CLIENT_TYPE_HEADER],
    )
    def post(self, request: Request) -> Response:
        body = LoginRequest(data=request.data)
        body.is_valid(raise_exception=True)
        try:
            user = services.check_password_login(
                body.validated_data["identifier"], body.validated_data["password"]
            )
        except services.AccountLocked as locked:
            raise ApiError(
                "AUTH_LOCKED",
                "Too many wrong passwords. Try again later.",
                status.HTTP_403_FORBIDDEN,
                {"locked_until": locked.locked_until.isoformat()},
            ) from None
        except services.InvalidCredentials:
            raise ApiError(
                "AUTH_INVALID_CREDENTIALS",
                "Wrong phone, email or password.",
                status.HTTP_401_UNAUTHORIZED,
            ) from None
        native = request.headers.get("X-Client-Type", "web").lower() == "native"
        client_type = (
            AuthSession.ClientType.PLATFORM
            if user.is_platform_admin
            else AuthSession.ClientType.MOBILE
            if native
            else AuthSession.ClientType.WEB
        )
        with transaction.atomic():
            session, token = services.start_session(
                user, client_type, client_ip(request), request.headers.get("User-Agent", "")
            )
            memberships = selectors.membership_choices(user.id)
        data = {
            "user": selectors.me(session)["user"],
            "memberships": MembershipOut(memberships, many=True).data,
            "needs_context": bool(memberships),
        }
        response = Response(data)
        _deliver_token(request, response, token, session)
        return response


@extend_schema(tags=TAGS)
class MembershipsView(APIView):
    permission_classes = [IsSignedIn]

    @extend_schema(
        operation_id="auth_memberships",
        summary="Shops, branches and registers the user may choose",
        responses={200: MembershipOut(many=True)},
    )
    def get(self, request: Request) -> Response:
        return Response(
            MembershipOut(selectors.membership_choices(request.user.id), many=True).data
        )


@extend_schema(tags=TAGS)
class ContextView(APIView):
    permission_classes = [IsSignedIn]

    @extend_schema(
        operation_id="auth_context",
        summary="Choose the shop, branch and register; rotates the session token",
        request=ContextRequest,
        responses={200: MeResponse},
    )
    def post(self, request: Request) -> Response:
        body = ContextRequest(data=request.data)
        body.is_valid(raise_exception=True)
        session: AuthSession = request.auth
        try:
            token = services.choose_context(
                session,
                body.validated_data["membership_id"],
                body.validated_data["branch_id"],
                body.validated_data.get("register_id"),
            )
        except services.ContextNotAllowed as denied:
            raise ApiError("PERMISSION_DENIED", str(denied), status.HTTP_403_FORBIDDEN) from None
        response = Response(MeResponse(selectors.me(session)).data)
        _deliver_token(request, response, token, session)
        return response


@extend_schema(tags=TAGS)
class MeView(APIView):
    permission_classes = [IsSignedInMayChangePassword]

    @extend_schema(
        operation_id="auth_me",
        summary="The signed-in user and the chosen context",
        responses={200: MeResponse},
    )
    def get(self, request: Request) -> Response:
        return Response(MeResponse(selectors.me(request.auth)).data)


def _clear_cookie(response: Response) -> Response:
    response.delete_cookie(settings.AUTH_SESSION_COOKIE, path="/", samesite="Lax")
    return response


@extend_schema(tags=TAGS)
class LogoutView(APIView):
    permission_classes = [IsSignedInMayChangePassword]

    @extend_schema(
        operation_id="auth_logout", summary="End this session", request=None, responses={204: None}
    )
    def post(self, request: Request) -> Response:
        services.revoke_session(request.auth)
        return _clear_cookie(Response(status=status.HTTP_204_NO_CONTENT))


@extend_schema(tags=TAGS)
class LogoutAllView(APIView):
    permission_classes = [IsSignedIn]

    @extend_schema(
        operation_id="auth_logout_all",
        summary="End every session of this user",
        request=None,
        responses={204: None},
    )
    def post(self, request: Request) -> Response:
        services.revoke_user_sessions(request.user)
        return _clear_cookie(Response(status=status.HTTP_204_NO_CONTENT))


@extend_schema(tags=TAGS)
class ChangePasswordView(APIView):
    permission_classes = [IsSignedInMayChangePassword]

    @extend_schema(
        operation_id="auth_change_password",
        summary="Set a new password; other sessions of the user end",
        request=ChangePasswordRequest,
        responses={204: None},
    )
    def post(self, request: Request) -> Response:
        body = ChangePasswordRequest(data=request.data)
        body.is_valid(raise_exception=True)
        try:
            services.change_password(
                request.user,
                request.auth,
                body.validated_data["current_password"],
                body.validated_data["new_password"],
            )
        except services.InvalidCredentials:
            raise ApiError(
                "AUTH_INVALID_CREDENTIALS",
                "The current password is wrong.",
                status.HTTP_401_UNAUTHORIZED,
            ) from None
        except DjangoValidationError as invalid:
            raise serializers.ValidationError({"new_password": list(invalid.messages)}) from None
        return Response(status=status.HTTP_204_NO_CONTENT)
