"""Promotions and coupons (API.md 4.14, B1-11, D-104). Offers belong to the shop; RLS keeps every
query to the session's shop. The counter reads the offers on now (`promotions.active`) and checks
a coupon before the sale (`coupons.validate`); the sale itself applies them (`sales`)."""

from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, time, timedelta
from typing import Any
from uuid import UUID

from django.db.models import Q, QuerySet
from django.utils import timezone
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import serializers, status
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import RequirePermission
from apps.accounts.selectors import allowed_branch_ids, shop_timezone
from apps.core.errors import ApiError
from apps.core.http import client_ip
from apps.core.pagination import CURSOR_PARAMS, NewestFirstCursorPagination, paged
from apps.promotions import selectors, services
from apps.promotions import serializers as s
from apps.promotions.models import Coupon, CouponRedemption, Promotion

TAGS = ["promotions"]
MANAGE, SELL = "promotion.manage", "sale.create"


@contextmanager
def _errors() -> Iterator[None]:
    try:
        yield
    except services.InvalidInput as exc:
        raise serializers.ValidationError({exc.field: [str(exc)]}) from None
    except services.Conflict as exc:
        raise ApiError("CONFLICT", str(exc), status.HTTP_409_CONFLICT) from None


def _valid(serializer: type[serializers.Serializer], data: Any) -> dict[str, Any]:
    checked = serializer(data=data)
    checked.is_valid(raise_exception=True)
    return dict(checked.validated_data)


def _who(request: Request) -> services.Who:
    return services.Who(
        request.user.id, request.shop_id, request.auth.branch_id, client_ip(request)
    )


def _get(queryset: QuerySet[Any], object_id: UUID) -> Any:
    found = queryset.filter(id=object_id).first()
    if found is None:  # other shops' rows are hidden by RLS, so they are "not found" too
        raise ApiError("NOT_FOUND", "Not found.", status.HTTP_404_NOT_FOUND)
    return found


class _NewestRedeemedFirst(NewestFirstCursorPagination):
    ordering = ("-redeemed_at", "-id")


def _page(
    view: APIView, request: Request, rows: QuerySet[Any], out: Any, paging: Any = None
) -> Response:
    paginator = (paging or NewestFirstCursorPagination)()
    page = paginator.paginate_queryset(rows, request, view=view) or []
    return paginator.get_paginated_response([out(r) for r in page])


# ---- Promotions ---------------------------------------------------------------------------------


def _promotions() -> QuerySet[Promotion]:
    return selectors.promotions_with_flags().prefetch_related("targets")


def _promotion_out(p: Promotion) -> dict[str, Any]:
    data = {
        "id": p.id,
        "name": p.name,
        "promo_type": p.promo_type,
        "scope": p.scope,
        "config": p.config,
        "starts_at": p.starts_at,
        "ends_at": p.ends_at,
        "schedule": p.schedule,
        "priority": p.priority,
        "is_stackable": p.is_stackable,
        "status": p.status,
        "is_automatic": not p.has_coupons,  # type: ignore[attr-defined]
        "targets": [
            {"variant_id": t.variant_id, "category_id": t.category_id, "branch_id": t.branch_id}
            for t in p.targets.all()
        ],
        "created_at": p.created_at,
        "updated_at": p.updated_at,
    }
    return dict(s.PromotionOut(data).data)


def _on_day(rows: QuerySet[Promotion], day: Any, tz: Any) -> QuerySet[Promotion]:
    """Active promotions on at some time that day in the shop (dates, then weekdays)."""
    start = datetime.combine(day, time.min, tzinfo=tz)
    end = start + timedelta(days=1)
    weekday = day.isoweekday()
    return rows.filter(status="active", starts_at__lt=end).filter(
        (Q(ends_at__isnull=True) | Q(ends_at__gt=start))
        & (
            Q(schedule__isnull=True)
            | ~Q(schedule__has_key="weekdays")
            | Q(schedule__weekdays__contains=[weekday])
        )
    )


@extend_schema(tags=TAGS)
class PromotionsView(APIView):
    permission_classes = [RequirePermission.of(MANAGE)]

    @extend_schema(
        operation_id="promotions_list",
        parameters=[s.PromotionQuery, *CURSOR_PARAMS],
        responses={200: paged(s.PromotionOut)},
    )
    def get(self, request: Request) -> Response:
        query = _valid(s.PromotionQuery, request.query_params)
        rows = _promotions()
        if query.get("status"):
            rows = rows.filter(status=query["status"])
        if query.get("active_on"):
            rows = _on_day(rows, query["active_on"], shop_timezone(request.shop_id))
        if query.get("q"):
            rows = rows.filter(name__icontains=query["q"].strip())
        return _page(self, request, rows, _promotion_out)

    @extend_schema(
        operation_id="promotions_create", request=s.PromotionIn, responses={201: s.PromotionOut}
    )
    def post(self, request: Request) -> Response:
        data = _valid(s.PromotionIn, request.data)
        with _errors():
            promotion = services.save_promotion(_who(request), None, data)
        out = _promotion_out(_get(_promotions(), promotion.id))
        return Response(out, status=status.HTTP_201_CREATED)


@extend_schema(tags=TAGS)
class PromotionView(APIView):
    permission_classes = [RequirePermission.of(MANAGE)]

    @extend_schema(operation_id="promotions_get", responses={200: s.PromotionOut})
    def get(self, request: Request, promotion_id: UUID) -> Response:
        return Response(_promotion_out(_get(_promotions(), promotion_id)))

    @extend_schema(
        operation_id="promotions_update",
        request=s.PromotionPatch,
        responses={200: s.PromotionOut},
        description="Only the fields sent change. `targets`, when sent, replace the old ones.",
    )
    def patch(self, request: Request, promotion_id: UUID) -> Response:
        promotion = _get(Promotion.objects.prefetch_related("targets"), promotion_id)
        data = _valid(s.PromotionPatch, request.data)
        with _errors():
            services.save_promotion(_who(request), promotion, data)
        return Response(_promotion_out(_get(_promotions(), promotion_id)))

    @extend_schema(
        operation_id="promotions_delete",
        responses={204: OpenApiResponse(description="Deactivated")},
        description="Deactivates the promotion; it is kept for the sales it was applied to.",
    )
    def delete(self, request: Request, promotion_id: UUID) -> Response:
        services.deactivate_promotion(_who(request), _get(Promotion.objects.all(), promotion_id))
        return Response(status=status.HTTP_204_NO_CONTENT)


@extend_schema(tags=TAGS)
class ActivePromotionsView(APIView):
    permission_classes = [RequirePermission.of(SELL)]

    @extend_schema(
        operation_id="promotions_active",
        parameters=[s.ActiveQuery],
        responses={200: s.ActivePromotionOut(many=True)},
        description="The automatic offers on now at the branch, in the order they apply. "
        "Coupon offers are left out: they apply only with their code.",
    )
    def get(self, request: Request) -> Response:
        query = _valid(s.ActiveQuery, request.query_params)
        branch_id = query.get("branch_id") or request.auth.branch_id
        if branch_id is None:
            raise serializers.ValidationError({"branch_id": ["Choose a branch."]})
        if branch_id not in allowed_branch_ids(request.auth.membership_id):
            raise ApiError("NOT_FOUND", "Not found.", status.HTTP_404_NOT_FOUND)
        rows = selectors.automatic_promotions(request.shop_id, branch_id, timezone.now())
        out = [
            {
                "id": p.id,
                "name": p.name,
                "promo_type": p.promo_type,
                "scope": p.scope,
                "ends_at": p.ends_at,
            }
            for p in rows
        ]
        return Response(s.ActivePromotionOut(out, many=True).data)


# ---- Coupons ------------------------------------------------------------------------------------


def _coupon_out(c: Coupon) -> dict[str, Any]:
    data = {
        "id": c.id,
        "promotion": {"id": c.promotion.id, "name": c.promotion.name},
        "code": c.code,
        "usage_limit": c.usage_limit,
        "per_customer_limit": c.per_customer_limit,
        "used_count": c.used_count,
        "valid_from": c.valid_from,
        "expires_at": c.expires_at,
        "status": c.status,
        "created_at": c.created_at,
    }
    return dict(s.CouponOut(data).data)


def _coupons() -> QuerySet[Coupon]:
    return Coupon.objects.select_related("promotion")


@extend_schema(tags=TAGS)
class CouponsView(APIView):
    permission_classes = [RequirePermission.of(MANAGE)]

    @extend_schema(
        operation_id="coupons_list",
        parameters=[s.CouponQuery, *CURSOR_PARAMS],
        responses={200: paged(s.CouponOut)},
    )
    def get(self, request: Request) -> Response:
        query = _valid(s.CouponQuery, request.query_params)
        rows = _coupons()
        if query.get("promotion_id"):
            rows = rows.filter(promotion_id=query["promotion_id"])
        if query.get("status"):
            rows = rows.filter(status=query["status"])
        if query.get("q"):
            rows = rows.filter(code__icontains=query["q"].strip())
        return _page(self, request, rows, _coupon_out)

    @extend_schema(operation_id="coupons_create", request=s.CouponIn, responses={201: s.CouponOut})
    def post(self, request: Request) -> Response:
        data = _valid(s.CouponIn, request.data)
        with _errors():
            coupon = services.save_coupon(_who(request), None, data)
        return Response(_coupon_out(_get(_coupons(), coupon.id)), status=status.HTTP_201_CREATED)


@extend_schema(tags=TAGS)
class CouponView(APIView):
    permission_classes = [RequirePermission.of(MANAGE)]

    @extend_schema(operation_id="coupons_get", responses={200: s.CouponOut})
    def get(self, request: Request, coupon_id: UUID) -> Response:
        return Response(_coupon_out(_get(_coupons(), coupon_id)))

    @extend_schema(
        operation_id="coupons_update",
        request=s.CouponPatch,
        responses={200: s.CouponOut},
        description="Only the fields sent change. A used coupon keeps its code and promotion.",
    )
    def patch(self, request: Request, coupon_id: UUID) -> Response:
        coupon = _get(Coupon.objects.all(), coupon_id)
        data = _valid(s.CouponPatch, request.data)
        with _errors():
            services.save_coupon(_who(request), coupon, data)
        return Response(_coupon_out(_get(_coupons(), coupon_id)))

    @extend_schema(
        operation_id="coupons_delete",
        responses={204: OpenApiResponse(description="Deactivated")},
        description="Deactivates the coupon; its redemptions stay.",
    )
    def delete(self, request: Request, coupon_id: UUID) -> Response:
        services.deactivate_coupon(_who(request), _get(Coupon.objects.all(), coupon_id))
        return Response(status=status.HTTP_204_NO_CONTENT)


@extend_schema(tags=TAGS)
class CouponValidateView(APIView):
    permission_classes = [RequirePermission.of(SELL)]

    @extend_schema(
        operation_id="coupons_validate",
        request=s.ValidateIn,
        responses={200: s.ValidateOut},
        description="Checks a code before the sale, at the session's branch. An unusable code "
        "answers `valid: false` with its `reason_code`; the sale itself refuses it with "
        "`COUPON_INVALID`.",
    )
    def post(self, request: Request) -> Response:
        data = _valid(s.ValidateIn, request.data)
        branch_id = request.auth.branch_id
        if branch_id is None:
            raise ApiError("CONFLICT", "Choose a branch first.", status.HTTP_409_CONFLICT)
        lines = [
            selectors.SaleLine(line["variant_id"], line["unit_id"], line["quantity"])
            for line in data.get("lines", [])
        ]
        try:
            coupon, estimate = selectors.estimate_coupon(
                request.shop_id,
                branch_id,
                data["code"],
                at=timezone.now(),
                customer_id=data.get("customer_id"),
                lines=lines,
            )
        except selectors.CouponInvalid as exc:
            out: dict[str, Any] = {
                "valid": False,
                "promotion": None,
                "estimated_discount": None,
                "reason_code": exc.reason_code,
            }
        except selectors.LineError as exc:
            raise serializers.ValidationError({exc.field: [str(exc)]}) from None
        else:
            out = {
                "valid": True,
                "promotion": {"id": coupon.promotion.id, "name": coupon.promotion.name},
                "estimated_discount": estimate,
                "reason_code": None,
            }
        return Response(s.ValidateOut(out).data)


@extend_schema(tags=TAGS)
class CouponRedemptionsView(APIView):
    permission_classes = [RequirePermission.of(MANAGE)]

    @extend_schema(
        operation_id="coupons_redemptions",
        parameters=CURSOR_PARAMS,
        responses={200: paged(s.RedemptionOut)},
    )
    def get(self, request: Request, coupon_id: UUID) -> Response:
        coupon = _get(Coupon.objects.all(), coupon_id)
        rows = CouponRedemption.objects.filter(coupon=coupon).select_related("customer")

        def out(r: CouponRedemption) -> dict[str, Any]:
            customer = (
                None if r.customer is None else {"id": r.customer.id, "name": r.customer.name}
            )
            data = {"sale_id": r.sale_id, "customer": customer, "redeemed_at": r.redeemed_at}
            return dict(s.RedemptionOut(data).data)

        return _page(self, request, rows, out, _NewestRedeemedFirst)
