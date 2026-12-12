"""Who may call an API view (CONTRACTS.md: `public`, "any session", `any`).

- `HasShopContext` (the default): a signed-in user who has chosen a shop context, with no
  pending forced password change.
- `IsSignedIn`: any session, before or after choosing a context (`auth.memberships`,
  `auth.context`, `auth.logout_all`).
- `IsSignedInMayChangePassword`: also allowed while a password change is pending (`auth.me`,
  `auth.change_password`, `auth.logout`, D-063).
"""

from typing import Any

from django.conf import settings
from rest_framework import status
from rest_framework.exceptions import NotAuthenticated
from rest_framework.permissions import BasePermission
from rest_framework.request import Request

from apps.accounts.models import Shop
from apps.accounts.selectors import role_allows
from apps.core.errors import ApiError


def _signed_in(request: Request) -> bool:
    if request.user is None or request.auth is None:
        raise NotAuthenticated("Sign in first.")
    return True


class IsSignedInMayChangePassword(BasePermission):
    def has_permission(self, request: Request, view: Any) -> bool:
        return _signed_in(request)


class IsSignedIn(BasePermission):
    def has_permission(self, request: Request, view: Any) -> bool:
        _signed_in(request)
        if request.user.must_change_password:
            raise ApiError(
                "AUTH_PASSWORD_CHANGE_REQUIRED",
                "Set a new password first.",
                status.HTTP_403_FORBIDDEN,
            )
        return True


class HasShopContext(IsSignedIn):
    def has_permission(self, request: Request, view: Any) -> bool:
        super().has_permission(request, view)
        if request.auth.membership_id is None:
            raise ApiError(
                "AUTH_CONTEXT_REQUIRED",
                "Choose a shop and branch first.",
                status.HTTP_401_UNAUTHORIZED,
            )
        # D-067: until an owner accepts the current terms, only the views that say so work.
        if not getattr(view, "allow_without_terms", False):
            version = (
                Shop.objects.filter(id=request.shop_id)
                .values_list("terms_version", flat=True)
                .first()
            )
            if version != settings.CURRENT_TERMS_VERSION:
                raise ApiError(
                    "TERMS_NOT_ACCEPTED",
                    "The shop's owner must accept the terms first.",
                    status.HTTP_403_FORBIDDEN,
                )
        return True


class RequirePermission(HasShopContext):
    """A permission code from the session's role, e.g. `RequirePermission.of("audit.view")`.
    Owners hold every code (API.md, section 3)."""

    code = ""

    @classmethod
    def of(cls, code: str) -> type[RequirePermission]:
        return type(f"Require_{code.replace('.', '_')}", (cls,), {"code": code})

    def has_permission(self, request: Request, view: Any) -> bool:
        super().has_permission(request, view)
        if not role_allows(request.auth.membership_id, self.code):
            raise ApiError(
                "PERMISSION_DENIED", "Your role does not allow this.", status.HTTP_403_FORBIDDEN
            )
        return True


class RequireAnyPermission(HasShopContext):
    """Any one of several permission codes, e.g. `variants.lookup` (`sale.create` or
    `catalog.view`)."""

    codes: tuple[str, ...] = ()

    @classmethod
    def of(cls, *codes: str) -> type[RequireAnyPermission]:
        name = "_or_".join(c.replace(".", "_") for c in codes)
        return type(f"RequireAny_{name}", (cls,), {"codes": codes})

    def has_permission(self, request: Request, view: Any) -> bool:
        super().has_permission(request, view)
        if not any(role_allows(request.auth.membership_id, code) for code in self.codes):
            raise ApiError(
                "PERMISSION_DENIED", "Your role does not allow this.", status.HTTP_403_FORBIDDEN
            )
        return True


class IsPlatformAdmin(IsSignedIn):
    """Platform-admin operations (API.md 4.3): no shop context needed; each operation opens the
    one shop it works on (D-031)."""

    def has_permission(self, request: Request, view: Any) -> bool:
        super().has_permission(request, view)
        if not request.user.is_platform_admin:
            raise ApiError(
                "PERMISSION_DENIED", "Only platform admins may do this.", status.HTTP_403_FORBIDDEN
            )
        return True
