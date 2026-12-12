"""Inventory operations (API.md 4.6), except transfers (after launch, D-025). RLS keeps every
query to the session's shop; branch scope keeps it to the branches the member may use."""

from collections.abc import Iterator
from contextlib import contextmanager
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from django.db.models import Prefetch, QuerySet
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.permissions import BasePermission
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import RequireAnyPermission, RequirePermission
from apps.accounts.selectors import (
    allowed_branch_ids,
    may_use_branch,
    role_allows,
    shop_timezone,
    shop_today,
)
from apps.accounts.services import ApprovalRequired
from apps.catalog.selectors import min_stocks, variant_ids_matching, variant_summaries
from apps.core.errors import ApiError
from apps.core.http import client_ip
from apps.core.pagination import (
    CURSOR_PARAMS,
    PAGE_PARAMS,
    NewestFirstCursorPagination,
    SmallListPagination,
    paged,
)
from apps.inventory import selectors, services
from apps.inventory import serializers as s
from apps.inventory.models import (
    StockAdjustment,
    StockAdjustmentItem,
    StockAdjustmentReason,
    StockCount,
    StockCountItem,
    StockLevel,
)


@contextmanager
def _errors() -> Iterator[None]:
    try:
        yield
    except services.InvalidInput as exc:
        raise serializers.ValidationError({exc.field: [str(exc)]}) from None
    except services.Conflict as exc:
        raise ApiError("CONFLICT", str(exc), status.HTTP_409_CONFLICT) from None
    except services.OutOfStock as exc:
        raise ApiError(
            "OUT_OF_STOCK",
            str(exc),
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            {"variant_id": str(exc.variant_id), "available": str(exc.available)},
        ) from None
    except ApprovalRequired as exc:
        raise ApiError("APPROVAL_REQUIRED", str(exc), status.HTTP_403_FORBIDDEN) from None


def _valid(serializer: type[serializers.Serializer], data: Any, **kw: Any) -> dict[str, Any]:
    checked = serializer(data=data, **kw)
    checked.is_valid(raise_exception=True)
    return dict(checked.validated_data)


def _get(queryset: QuerySet[Any], object_id: UUID) -> Any:
    found = queryset.filter(id=object_id).first()
    if found is None:
        raise ApiError("NOT_FOUND", "Not found.", status.HTTP_404_NOT_FOUND)
    return found


def _who(request: Request) -> services.Who:
    auth = request.auth
    return services.Who(
        request.user.id, request.shop_id, auth.membership_id, auth.branch_id, client_ip(request)
    )


def _branch(request: Request, branch_id: UUID | None) -> UUID:
    """The asked-for branch, or the session's; only one the member may use."""
    branch_id = branch_id or request.auth.branch_id
    if branch_id is None:
        raise serializers.ValidationError({"branch_id": ["Choose a branch."]})
    if not may_use_branch(request.auth.membership_id, branch_id):
        raise ApiError("NOT_FOUND", "Branch not found.", status.HTTP_404_NOT_FOUND)
    return branch_id


def _branch_filter(request: Request, rows: QuerySet[Any], branch_id: UUID | None) -> QuerySet[Any]:
    if branch_id is not None:
        return rows.filter(branch_id=_branch(request, branch_id))
    return rows.filter(branch_id__in=allowed_branch_ids(request.auth.membership_id))


def _day_range(request: Request, rows: QuerySet[Any], field: str, query: dict[str, Any]) -> Any:
    """`date_from` / `date_to` are days in the shop's time zone, both inclusive."""
    tz = shop_timezone(request.shop_id)
    start: date | None = query.get("date_from")
    end: date | None = query.get("date_to")
    if start is not None:
        rows = rows.filter(**{f"{field}__gte": datetime.combine(start, time.min, tz)})
    if end is not None:
        rows = rows.filter(
            **{f"{field}__lt": datetime.combine(end + timedelta(days=1), time.min, tz)}
        )
    return rows


def _sees_cost(request: Request) -> bool:
    return role_allows(request.auth.membership_id, "product.cost.view")


def _user(user: Any) -> dict[str, Any] | None:
    return None if user is None else {"id": user.id, "full_name": user.full_name}


def _batch(batch: Any) -> dict[str, Any] | None:
    if batch is None:
        return None
    return {"id": batch.id, "batch_no": batch.batch_no, "expiry_date": batch.expiry_date}


class _Perm(APIView):
    code = ""

    def get_permissions(self) -> list[BasePermission]:
        return [RequirePermission.of(self.code)()]


# ---- Adjustment reasons -------------------------------------------------------------------------


@extend_schema(tags=["inventory"])
class ReasonsView(_Perm):
    code = "stock.adjust"

    @extend_schema(
        operation_id="adjustment_reasons_list",
        parameters=PAGE_PARAMS,
        responses={200: paged(s.ReasonOut, cursor=False)},
    )
    def get(self, request: Request) -> Response:
        paginator = SmallListPagination()
        rows = StockAdjustmentReason.objects.order_by("name", "id")
        page = paginator.paginate_queryset(rows, request, view=self) or []
        return paginator.get_paginated_response(s.ReasonOut(page, many=True).data)

    @extend_schema(
        operation_id="adjustment_reasons_create", request=s.ReasonIn, responses={201: s.ReasonOut}
    )
    def post(self, request: Request) -> Response:
        reason = StockAdjustmentReason.objects.create(
            shop_id=request.shop_id, **_valid(s.ReasonIn, request.data)
        )
        return Response(s.ReasonOut(reason).data, status=status.HTTP_201_CREATED)


@extend_schema(tags=["inventory"])
class ReasonView(_Perm):
    code = "stock.adjust"

    @extend_schema(
        operation_id="adjustment_reasons_update", request=s.ReasonIn, responses={200: s.ReasonOut}
    )
    def patch(self, request: Request, reason_id: UUID) -> Response:
        reason = _get(StockAdjustmentReason.objects.all(), reason_id)
        for key, value in _valid(s.ReasonIn, request.data, partial=True).items():
            setattr(reason, key, value)
        reason.save()
        return Response(s.ReasonOut(reason).data)


# ---- Adjustments and opening stock -------------------------------------------------------------


def _adjustments() -> QuerySet[StockAdjustment]:
    return StockAdjustment.objects.select_related(
        "reason", "created_by", "approved_by"
    ).prefetch_related(
        Prefetch(
            "items",
            queryset=StockAdjustmentItem.objects.select_related("batch").order_by(
                "created_at", "id"
            ),
        )
    )


def _adjustments_out(rows: list[StockAdjustment]) -> list[dict[str, Any]]:
    variants = variant_summaries({i.variant_id for a in rows for i in a.items.all()})
    return [
        s.AdjustmentOut(
            {
                "id": a.id,
                "branch_id": a.branch_id,
                "adjustment_no": a.adjustment_no,
                "adjustment_type": a.adjustment_type,
                "status": a.status,
                "reason": a.reason,
                "note": a.note,
                "created_by": _user(a.created_by),
                "approved_by": _user(a.approved_by),
                "created_at": a.created_at,
                "posted_at": a.posted_at,
                "items": [
                    {
                        "id": i.id,
                        "variant": variants[i.variant_id],
                        "batch": _batch(i.batch),
                        "quantity_delta": i.quantity_delta,
                    }
                    for i in a.items.all()
                ],
            }
        ).data
        for a in rows
    ]


def _adjustment_out(adjustment_id: UUID) -> dict[str, Any]:
    return _adjustments_out([_get(_adjustments(), adjustment_id)])[0]


@extend_schema(tags=["inventory"])
class AdjustmentsView(_Perm):
    code = "stock.adjust"

    @extend_schema(
        operation_id="adjustments_list",
        parameters=[s.AdjustmentQuery, *CURSOR_PARAMS],
        responses={200: paged(s.AdjustmentOut, cursor=True)},
    )
    def get(self, request: Request) -> Response:
        query = _valid(s.AdjustmentQuery, request.query_params)
        rows = _branch_filter(request, _adjustments(), query.get("branch_id"))
        if query.get("status"):
            rows = rows.filter(status=query["status"])
        rows = _day_range(request, rows, "created_at", query)
        paginator = NewestFirstCursorPagination()
        page = paginator.paginate_queryset(rows, request, view=self) or []
        return paginator.get_paginated_response(_adjustments_out(page))

    @extend_schema(
        operation_id="adjustments_create", request=s.AdjustmentIn, responses={201: s.AdjustmentOut}
    )
    def post(self, request: Request) -> Response:
        data = _valid(s.AdjustmentIn, request.data)
        branch_id = _branch(request, data.get("branch_id"))
        with _errors():
            adjustment = services.create_adjustment(
                _who(request),
                branch_id,
                data["reason_id"],
                data.get("note", ""),
                [dict(i) for i in data["items"]],
            )
        return Response(_adjustment_out(adjustment.id), status=status.HTTP_201_CREATED)


@extend_schema(tags=["inventory"])
class AdjustmentView(_Perm):
    code = "stock.adjust"

    @extend_schema(operation_id="adjustments_get", responses={200: s.AdjustmentOut})
    def get(self, request: Request, adjustment_id: UUID) -> Response:
        rows = _branch_filter(request, StockAdjustment.objects.all(), None)
        return Response(_adjustment_out(_get(rows, adjustment_id).id))


@extend_schema(tags=["inventory"])
class AdjustmentPostView(_Perm):
    code = "stock.adjust"

    @extend_schema(
        operation_id="adjustments_post", request=s.ApprovalIn, responses={200: s.AdjustmentOut}
    )
    def post(self, request: Request, adjustment_id: UUID) -> Response:
        rows = _branch_filter(request, StockAdjustment.objects.all(), None)
        adjustment = _get(rows, adjustment_id)
        data = _valid(s.ApprovalIn, request.data)
        with _errors():
            services.post_adjustment(_who(request), adjustment, data.get("approval_id"))
        return Response(_adjustment_out(adjustment.id))


@extend_schema(tags=["inventory"])
class OpeningView(_Perm):
    code = "stock.opening"

    @extend_schema(
        operation_id="stock_opening",
        request=s.OpeningIn,
        responses={201: s.OpeningOut, 200: s.OpeningOut},
    )
    def post(self, request: Request) -> Response:
        data = _valid(s.OpeningIn, request.data)
        branch_id = _branch(request, data.get("branch_id"))
        with _errors():
            adjustment, created = services.post_opening(
                _who(request),
                branch_id,
                data["client_request_id"],
                [dict(i) for i in data["items"]],
            )
        out = {
            "adjustment_id": adjustment.id,
            "adjustment_no": adjustment.adjustment_no,
            "movements_created": adjustment.items.count(),
        }
        code = status.HTTP_201_CREATED if created else status.HTTP_200_OK
        return Response(s.OpeningOut(out).data, status=code)


# ---- Counts -------------------------------------------------------------------------------------


def _counts() -> QuerySet[StockCount]:
    return StockCount.objects.select_related("started_by").prefetch_related(
        Prefetch(
            "items",
            queryset=StockCountItem.objects.select_related("batch").order_by("created_at", "id"),
        )
    )


def _counts_out(rows: list[StockCount]) -> list[dict[str, Any]]:
    variants = variant_summaries({i.variant_id for c in rows for i in c.items.all()})
    return [
        s.CountOut(
            {
                "id": c.id,
                "branch_id": c.branch_id,
                "status": c.status,
                "started_by": _user(c.started_by),
                "started_at": c.started_at,
                "completed_at": c.completed_at,
                "items": [
                    {
                        "id": i.id,
                        "variant": variants[i.variant_id],
                        "batch": _batch(i.batch),
                        "system_qty": i.system_qty,
                        "counted_qty": i.counted_qty,
                    }
                    for i in c.items.all()
                ],
            }
        ).data
        for c in rows
    ]


def _count_out(count_id: UUID) -> dict[str, Any]:
    return _counts_out([_get(_counts(), count_id)])[0]


class _CountPaging(NewestFirstCursorPagination):
    ordering = ("-started_at", "-id")


@extend_schema(tags=["inventory"])
class CountsView(_Perm):
    code = "stock.count"

    @extend_schema(
        operation_id="counts_list",
        parameters=[s.CountQuery, *CURSOR_PARAMS],
        responses={200: paged(s.CountOut, cursor=True)},
    )
    def get(self, request: Request) -> Response:
        query = _valid(s.CountQuery, request.query_params)
        rows = _branch_filter(request, _counts(), query.get("branch_id"))
        if query.get("status"):
            rows = rows.filter(status=query["status"])
        paginator = _CountPaging()
        page = paginator.paginate_queryset(rows, request, view=self) or []
        return paginator.get_paginated_response(_counts_out(page))

    @extend_schema(operation_id="counts_create", request=s.CountIn, responses={201: s.CountOut})
    def post(self, request: Request) -> Response:
        data = _valid(s.CountIn, request.data)
        branch_id = _branch(request, data.get("branch_id"))
        with _errors():
            count = services.start_count(_who(request), branch_id, data.get("category_id"))
        return Response(_count_out(count.id), status=status.HTTP_201_CREATED)


@extend_schema(tags=["inventory"])
class CountView(_Perm):
    code = "stock.count"

    @extend_schema(operation_id="counts_get", responses={200: s.CountOut})
    def get(self, request: Request, count_id: UUID) -> Response:
        rows = _branch_filter(request, StockCount.objects.all(), None)
        return Response(_count_out(_get(rows, count_id).id))


@extend_schema(tags=["inventory"])
class CountItemsView(_Perm):
    code = "stock.count"

    @extend_schema(
        operation_id="counts_items_put", request=s.CountedItemsIn, responses={200: s.CountOut}
    )
    def put(self, request: Request, count_id: UUID) -> Response:
        count = _get(_branch_filter(request, StockCount.objects.all(), None), count_id)
        items = [dict(i) for i in _valid(s.CountedItemsIn, request.data)["items"]]
        with _errors():
            services.set_counted(count, items)
        return Response(_count_out(count.id))


@extend_schema(tags=["inventory"])
class CountCompleteView(_Perm):
    code = "stock.count"

    @extend_schema(
        operation_id="counts_complete", request=s.ApprovalIn, responses={200: s.CountOut}
    )
    def post(self, request: Request, count_id: UUID) -> Response:
        count = _get(_branch_filter(request, StockCount.objects.all(), None), count_id)
        data = _valid(s.ApprovalIn, request.data)
        with _errors():
            services.complete_count(_who(request), count, data.get("approval_id"))
        return Response(_count_out(count.id))


# ---- Stock reads --------------------------------------------------------------------------------


def _value(level: StockLevel) -> Decimal:
    """Quantity x average cost; stock below zero is worth nothing (FR-RP-06)."""
    if level.quantity_on_hand <= 0:
        return Decimal("0.00")
    return (level.quantity_on_hand * level.avg_cost).quantize(Decimal("0.01"))


class _LevelPaging(NewestFirstCursorPagination):
    ordering = ("variant_id", "id")


@extend_schema(tags=["inventory"])
class LevelsView(_Perm):
    code = "stock.view"

    @extend_schema(
        operation_id="stock_levels",
        parameters=[s.LevelsQuery, *CURSOR_PARAMS],
        responses={200: paged(s.LevelOut, cursor=True)},
    )
    def get(self, request: Request) -> Response:
        query = _valid(s.LevelsQuery, request.query_params)
        branch_id = _branch(request, query.get("branch_id"))
        variant_ids: Any = None
        if query.get("variant_id"):
            variant_ids = [query["variant_id"]]
        elif query.get("product_id") or query.get("category_id") or query.get("q"):
            variant_ids = variant_ids_matching(
                query.get("product_id"), query.get("category_id"), query.get("q", "")
            )
        expiring_by = None
        if query.get("expiring_within_days") is not None:
            expiring_by = shop_today(request.shop_id) + timedelta(
                days=query["expiring_within_days"]
            )
        rows = selectors.levels(
            branch_id,
            variant_ids,
            include_zero=query["include_zero"],
            low_stock=query["low_stock"],
            expiring_by=expiring_by,
        )
        paginator = _LevelPaging()
        page: list[StockLevel] = paginator.paginate_queryset(rows, request, view=self) or []
        ids = {r.variant_id for r in page}
        variants, minimums = variant_summaries(ids), min_stocks(branch_id, ids)
        sees_cost = _sees_cost(request)
        out = [
            {
                "variant": variants[r.variant_id],
                "batch": _batch(r.batch),
                "quantity_on_hand": r.quantity_on_hand,
                "min_stock": minimums.get(r.variant_id),
                "avg_cost": r.avg_cost if sees_cost else None,
                "stock_value": _value(r) if sees_cost else None,
            }
            for r in page
        ]
        return paginator.get_paginated_response(s.LevelOut(out, many=True).data)


@extend_schema(tags=["inventory"])
class StockLookupView(APIView):
    def get_permissions(self) -> list[BasePermission]:
        return [RequireAnyPermission.of("sale.create", "stock.view")()]

    @extend_schema(
        operation_id="stock_lookup",
        parameters=[s.StockLookupQuery],
        responses={200: s.StockLookupOut},
    )
    def get(self, request: Request) -> Response:
        variant_id = _valid(s.StockLookupQuery, request.query_params)["variant_id"]
        branch_id = _branch(request, None)
        if not variant_summaries([variant_id]):
            raise ApiError("NOT_FOUND", "Not found.", status.HTTP_404_NOT_FOUND)
        total = selectors.on_hand_by_variant(branch_id, [variant_id]).get(variant_id, 0)
        out = {
            "variant_id": variant_id,
            "quantity_on_hand": total,
            "batches": [vars(b) for b in selectors.fefo_batches(branch_id, variant_id)],
        }
        return Response(s.StockLookupOut(out).data)


@extend_schema(tags=["inventory"])
class BatchesView(_Perm):
    code = "stock.view"

    @extend_schema(
        operation_id="stock_batches",
        parameters=[s.BatchesQuery],
        responses={200: s.BatchOut(many=True)},
    )
    def get(self, request: Request) -> Response:
        query = _valid(s.BatchesQuery, request.query_params)
        branch_id = _branch(request, query.get("branch_id"))
        rows = selectors.batches(
            branch_id,
            shop_today(request.shop_id),
            query.get("variant_id"),
            query.get("expiring_within_days"),
            query.get("expired"),
        )
        variants = variant_summaries({r["variant_id"] for r in rows})
        out = [{**r, "variant": variants[r["variant_id"]]} for r in rows]
        return Response(s.BatchOut(out, many=True).data)


@extend_schema(tags=["inventory"])
class MovementsView(_Perm):
    code = "stock.view"

    @extend_schema(
        operation_id="stock_movements",
        parameters=[s.MovementsQuery, *CURSOR_PARAMS],
        responses={200: paged(s.MovementOut, cursor=True)},
    )
    def get(self, request: Request) -> Response:
        query = _valid(s.MovementsQuery, request.query_params)
        rows = selectors.movements(
            variant_id=query.get("variant_id"), movement_type=query.get("movement_type")
        ).select_related("created_by")
        rows = _branch_filter(request, rows, query.get("branch_id"))
        rows = _day_range(request, rows, "created_at", query)
        paginator = NewestFirstCursorPagination()
        page = paginator.paginate_queryset(rows, request, view=self) or []
        variants = variant_summaries({m.variant_id for m in page})
        sees_cost = _sees_cost(request)
        out = [
            {
                "id": m.id,
                "branch_id": m.branch_id,
                "variant": variants[m.variant_id],
                "batch": _batch(m.batch),
                "movement_type": m.movement_type,
                "quantity_delta": m.quantity_delta,
                "unit_cost": m.unit_cost if sees_cost else None,
                "reference_type": m.reference_type,
                "reference_id": m.reference_id,
                "created_by": _user(m.created_by),
                "created_at": m.created_at,
            }
            for m in page
        ]
        return paginator.get_paginated_response(s.MovementOut(out, many=True).data)
