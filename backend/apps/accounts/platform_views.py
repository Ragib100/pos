"""Platform-admin operations (API.md 4.3; D-031, D-043, D-063). Only for platform admins; each
operation opens the one shop it works on and writes an audit row ("all access is audited")."""

from typing import Any
from uuid import UUID

from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts import selectors, services
from apps.accounts.admin_serializers import ShopTypeOut, ShopTypeUpdate
from apps.accounts.models import Shop, ShopType
from apps.accounts.permissions import IsPlatformAdmin
from apps.accounts.serializers import (
    OwnerMembershipOut,
    OwnerRequest,
    PhoneRequest,
    ReasonRequest,
    ResetPasswordRequest,
    ShopCreated,
    ShopCreateRequest,
    ShopDetail,
    ShopListItem,
    ShopListQuery,
    ShopUpdateRequest,
    TemporaryPasswordOut,
)
from apps.audit.services import record
from apps.core.errors import ApiError
from apps.core.http import client_ip
from apps.core.pagination import CURSOR_PARAMS, NewestFirstCursorPagination, paged
from apps.core.tenancy import set_shop_context

TAGS = ["platform"]


def _not_found(message: str) -> ApiError:
    return ApiError("NOT_FOUND", message, status.HTTP_404_NOT_FOUND)


def _invalid(exc: services.InvalidInput) -> serializers.ValidationError:
    return serializers.ValidationError({exc.field: [str(exc)]})


def _detail_data(shop: Shop) -> dict[str, Any]:
    """The shop with its owners and counts, before serializing. Needs the shop in the context."""
    counts = selectors.shop_counts([shop.id])[shop.id]
    return {**_fields(shop), "owners": selectors.shop_owners(shop.id), **counts}


def _detail(shop: Shop) -> dict[str, Any]:
    return ShopDetail(_detail_data(shop)).data


SHOP_OUT_FIELDS = (
    "id",
    "name",
    "name_bn",
    "shop_type",
    "bin_number",
    "phone",
    "email",
    "currency_code",
    "timezone",
    "default_language",
    "enabled_modules",
    "status",
    "is_demo",
    "created_at",
)


def _fields(shop: Shop) -> dict[str, Any]:
    return {name: getattr(shop, name) for name in SHOP_OUT_FIELDS}


class _PlatformView(APIView):
    permission_classes = [IsPlatformAdmin]


@extend_schema(tags=TAGS)
class PlatformShopsView(_PlatformView):
    @extend_schema(
        operation_id="platform_shops_list",
        summary="All shops",
        parameters=[ShopListQuery, *CURSOR_PARAMS],
        responses={200: paged(ShopListItem, cursor=True)},
    )
    def get(self, request: Request) -> Response:
        query = ShopListQuery(data=request.query_params)
        query.is_valid(raise_exception=True)
        paginator = NewestFirstCursorPagination()
        page = (
            paginator.paginate_queryset(
                selectors.platform_shops(**query.validated_data), request, view=self
            )
            or []
        )
        ids = [shop.id for shop in page]
        set_shop_context(ids, platform_admin=True)  # counts read the listed shops' rows
        counts = selectors.shop_counts(ids)
        record(
            "platform.shops.list",
            "shop",
            None,
            actor_user_id=request.user.id,
            shop_id=None,
            new_data={k: str(v) for k, v in query.validated_data.items() if v},
            ip_address=client_ip(request),
        )
        rows = [
            {
                "id": s.id,
                "name": s.name,
                "shop_type": s.shop_type,
                "status": s.status,
                "created_at": s.created_at,
                **counts[s.id],
            }
            for s in page
        ]
        return paginator.get_paginated_response(ShopListItem(rows, many=True).data)

    @extend_schema(
        operation_id="platform_shops_create",
        summary="Create a shop with its first owner",
        request=ShopCreateRequest,
        responses={201: ShopCreated},
    )
    def post(self, request: Request) -> Response:
        body = ShopCreateRequest(data=request.data)
        body.is_valid(raise_exception=True)
        fields = dict(body.validated_data)
        owner = fields.pop("first_owner")
        try:
            shop, membership = services.platform_create_shop(
                request.user, fields, owner, client_ip(request)
            )
        except services.InvalidInput as invalid:
            raise _invalid(invalid) from None
        data = {**_detail_data(shop), "owner_membership_id": membership.id}
        return Response(ShopCreated(data).data, status=status.HTTP_201_CREATED)


@extend_schema(tags=TAGS)
class PlatformShopView(_PlatformView):
    @extend_schema(
        operation_id="platform_shops_get", summary="One shop", responses={200: ShopDetail}
    )
    def get(self, request: Request, shop_id: UUID) -> Response:
        try:
            shop = services.platform_open_shop(
                request.user, shop_id, "platform.shops.get", client_ip(request)
            )
        except services.NotFound:
            raise _not_found("No such shop.") from None
        return Response(_detail(shop))

    @extend_schema(
        operation_id="platform_shops_update",
        summary="Change a shop's details",
        request=ShopUpdateRequest,
        responses={200: ShopDetail},
    )
    def patch(self, request: Request, shop_id: UUID) -> Response:
        body = ShopUpdateRequest(data=request.data, partial=True)
        body.is_valid(raise_exception=True)
        try:
            shop = services.platform_update_shop(
                request.user, shop_id, dict(body.validated_data), client_ip(request)
            )
        except services.NotFound:
            raise _not_found("No such shop.") from None
        return Response(_detail(Shop.objects.select_related("shop_type").get(id=shop.id)))


@extend_schema(tags=TAGS)
class PlatformShopSuspendView(_PlatformView):
    @extend_schema(
        operation_id="platform_shops_suspend",
        summary="Suspend a shop; its members' sessions end on their next request",
        request=ReasonRequest,
        responses={200: ShopDetail},
    )
    def post(self, request: Request, shop_id: UUID) -> Response:
        body = ReasonRequest(data=request.data)
        body.is_valid(raise_exception=True)
        return self._set(request, shop_id, Shop.Status.SUSPENDED, body.validated_data["reason"])

    def _set(self, request: Request, shop_id: UUID, new_status: str, reason: str) -> Response:
        try:
            shop = services.platform_set_shop_status(
                request.user, shop_id, new_status, reason, client_ip(request)
            )
        except services.NotFound:
            raise _not_found("No such shop.") from None
        return Response(_detail(Shop.objects.select_related("shop_type").get(id=shop.id)))


@extend_schema(tags=TAGS)
class PlatformShopReactivateView(PlatformShopSuspendView):
    @extend_schema(
        operation_id="platform_shops_reactivate",
        summary="Reactivate a suspended shop",
        request=None,
        responses={200: ShopDetail},
    )
    def post(self, request: Request, shop_id: UUID) -> Response:
        return self._set(request, shop_id, Shop.Status.ACTIVE, "")


@extend_schema(tags=TAGS)
class PlatformShopOwnersView(_PlatformView):
    @extend_schema(
        operation_id="platform_shops_add_owner",
        summary="Add an owner to a shop (an existing user, or a new one)",
        request=OwnerRequest,
        responses={201: OwnerMembershipOut},
    )
    def post(self, request: Request, shop_id: UUID) -> Response:
        body = OwnerRequest(data=request.data)
        body.is_valid(raise_exception=True)
        try:
            membership = services.platform_add_owner(
                request.user, shop_id, dict(body.validated_data), client_ip(request)
            )
        except services.NotFound:
            raise _not_found("No such shop.") from None
        except services.InvalidInput as invalid:
            raise _invalid(invalid) from None
        return Response(OwnerMembershipOut(membership).data, status=status.HTTP_201_CREATED)


@extend_schema(tags=TAGS)
class PlatformResetPasswordView(_PlatformView):
    @extend_schema(
        operation_id="platform_users_reset_password",
        summary="Give a user a one-time password; their sessions end (D-063)",
        request=ResetPasswordRequest,
        responses={200: TemporaryPasswordOut},
    )
    def post(self, request: Request) -> Response:
        body = ResetPasswordRequest(data=request.data)
        body.is_valid(raise_exception=True)
        try:
            password = services.platform_reset_password(
                request.user,
                body.validated_data["phone"],
                body.validated_data["reason"],
                client_ip(request),
            )
        except services.NotFound:
            raise _not_found("No user with this phone.") from None
        return Response(TemporaryPasswordOut({"temporary_password": password}).data)


@extend_schema(tags=TAGS)
class PlatformUnlockUserView(_PlatformView):
    @extend_schema(
        operation_id="platform_users_unlock",
        summary="Clear a user's password lockout (D-043)",
        request=PhoneRequest,
        responses={204: None},
    )
    def post(self, request: Request) -> Response:
        body = PhoneRequest(data=request.data)
        body.is_valid(raise_exception=True)
        try:
            services.platform_unlock_user(
                request.user, body.validated_data["phone"], client_ip(request)
            )
        except services.NotFound:
            raise _not_found("No user with this phone.") from None
        return Response(status=status.HTTP_204_NO_CONTENT)


# ---- Shop types (presets, B2-01) ------------------------------------------------------------


@extend_schema(tags=TAGS)
class PlatformShopTypesView(_PlatformView):
    @extend_schema(
        operation_id="platform_shop_types_list",
        summary="Shop-type presets",
        responses={200: ShopTypeOut(many=True)},
    )
    def get(self, request: Request) -> Response:
        return Response(ShopTypeOut(ShopType.objects.order_by("code"), many=True).data)


@extend_schema(tags=TAGS)
class PlatformShopTypeView(_PlatformView):
    @extend_schema(
        operation_id="platform_shop_types_update",
        summary="Change a preset; it applies to shops created afterwards",
        request=ShopTypeUpdate,
        responses={200: ShopTypeOut},
    )
    def patch(self, request: Request, shop_type_id: UUID) -> Response:
        shop_type = ShopType.objects.filter(id=shop_type_id).first()
        if shop_type is None:
            raise _not_found("No such shop type.")
        body = ShopTypeUpdate(data=request.data, partial=True)
        body.is_valid(raise_exception=True)
        changes = dict(body.validated_data)
        if "default_modules" in changes:
            changes["default_modules"] = {
                **shop_type.default_modules,
                **dict(changes["default_modules"]),
            }
        services.update_shop_type(request.user, shop_type, changes)
        return Response(ShopTypeOut(shop_type).data)
