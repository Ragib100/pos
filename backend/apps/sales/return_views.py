"""Returns and exchanges (API.md 4.12, B1-09). Shop, branch and register come from the session
(rule 2); RLS keeps every query to the session's shop. A return is made at the session's branch,
whichever branch sold the bill (D-096)."""

from dataclasses import replace
from datetime import datetime, time, timedelta
from typing import Any
from uuid import UUID

from django.db.models import Prefetch
from django.utils import timezone
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import status
from rest_framework.permissions import BasePermission
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import RequireAnyPermission, RequirePermission
from apps.accounts.selectors import (
    allowed_branch_ids,
    is_owner,
    letterhead,
    needs_approval,
    role_allows,
    shop_setting,
    shop_timezone,
)
from apps.core.errors import ApiError
from apps.core.pagination import CURSOR_PARAMS, NewestFirstCursorPagination, paged
from apps.sales import return_serializers as rs
from apps.sales import returns, services
from apps.sales.models import Payment, Sale, SaleReturn, SaleReturnItem
from apps.sales.views import (
    _bill_args,
    _errors,
    _lines,
    _payment_out,
    _payments,
    _ref,
    _seller,
    _valid,
)

TAGS = ["returns"]
VIEW_PERMS = ("return.create", "sale.view_all")


def _not_found() -> ApiError:
    return ApiError("NOT_FOUND", "Not found.", status.HTTP_404_NOT_FOUND)


def _return_seller(request: Request) -> services.Seller:
    """The seller, with what this member's returns need (D-103): a manager's approval when the
    role's `return.create` is marked so, and past the window everyone but owners."""
    member = request.auth.membership_id
    return replace(
        _seller(request),
        return_needs_approval=needs_approval(member, "return.create"),
        late_return_needs_approval=not is_owner(member),
    )


def visible_returns(request: Request) -> Any:
    """Returns the member may see: made in their branches; without `sale.view_all` only the
    ones they processed."""
    member = request.auth.membership_id
    rows = SaleReturn.objects.filter(branch_id__in=allowed_branch_ids(member))
    if not role_allows(member, "sale.view_all"):
        rows = rows.filter(processed_by_id=request.user.id)
    return rows


def _summary(r: SaleReturn) -> dict[str, Any]:
    return {
        "id": r.id,
        "return_no": r.return_no,
        "credit_note_no": r.credit_note_no,
        "sale_id": r.sale_id,
        "bill_no": r.sale.bill_no,
        "refund_total": r.refund_total,
        "refund_type": r.refund_type,
        "processed_by": _ref(r.processed_by, "full_name"),
        "created_at": r.created_at,
    }


def return_out(return_id: UUID) -> dict[str, Any]:
    """The Return object of `returns.create` and `returns.get`."""
    r = (
        SaleReturn.objects.select_related("branch", "sale", "processed_by", "approved_by")
        .prefetch_related(
            Prefetch(
                "items",
                SaleReturnItem.objects.select_related("sale_item").order_by("sale_item__line_no"),
            ),
            Prefetch(
                "payments",
                Payment.objects.select_related("payment_method").order_by("paid_at", "id"),
            ),
        )
        .get(id=return_id)
    )
    data = {
        **_summary(r),
        "branch": _ref(r.branch),
        "shift_id": r.shift_id,
        "approved_by": _ref(r.approved_by, "full_name"),
        "exchange_sale_id": r.exchange_sale_id,
        "reason": r.reason,
        "lines": [
            {
                "id": i.id,
                "sale_item_id": i.sale_item_id,
                "variant_id": i.variant_id,
                "name": i.sale_item.name_snapshot,
                "quantity": i.quantity,
                "item_condition": i.item_condition,
                "refund_amount": i.refund_amount,
                "sd_amount": i.sd_amount,
                "tax_amount": i.tax_amount,
            }
            for i in r.items.all()
        ],
        "payments": [
            {**_payment_out(p), "sale_return_id": p.sale_return_id} for p in r.payments.all()
        ],
    }
    return dict(rs.ReturnOut(data).data)


def _visible_sale_for_return(request: Request, sale_id: UUID) -> None:
    """Any sale of the shop can come back at this branch (D-096), but the member must be able
    to see it: a branch of theirs, or `sale.view_all`."""
    member = request.auth.membership_id
    if role_allows(member, "sale.view_all"):
        return
    if not Sale.objects.filter(id=sale_id, branch_id__in=allowed_branch_ids(member)).exists():
        raise _not_found()


@extend_schema(tags=TAGS)
class SaleReturnableView(APIView):
    permission_classes = [RequirePermission.of("return.create")]

    @extend_schema(operation_id="sales_returnable", responses={200: rs.ReturnableOut})
    def get(self, request: Request, sale_id: UUID) -> Response:
        _visible_sale_for_return(request, sale_id)
        with _errors():
            found = returns.returnable(sale_id)
        data = {
            "within_window": found.within_window,
            "window_ends_at": found.window_ends_at,
            "lines": [vars(line) for line in found.lines],
        }
        return Response(rs.ReturnableOut(data).data)


@extend_schema(tags=TAGS)
class ReturnsView(APIView):
    def get_permissions(self) -> list[BasePermission]:
        if self.request.method == "GET":
            return [RequireAnyPermission.of(*VIEW_PERMS)()]
        return [RequirePermission.of("return.create")()]

    @extend_schema(
        operation_id="returns_list",
        parameters=[rs.ReturnQuery, *CURSOR_PARAMS],
        responses={200: paged(rs.ReturnSummaryOut)},
        description="Newest first.",
    )
    def get(self, request: Request) -> Response:
        query = _valid(rs.ReturnQuery, request.query_params)
        rows = visible_returns(request).select_related("sale", "processed_by")
        for key in ("sale_id", "branch_id"):
            if query.get(key):
                rows = rows.filter(**{key: query[key]})
        tz = shop_timezone(request.shop_id)
        if query.get("date_from"):
            rows = rows.filter(created_at__gte=datetime.combine(query["date_from"], time.min, tz))
        if query.get("date_to"):
            end = datetime.combine(query["date_to"] + timedelta(days=1), time.min, tz)
            rows = rows.filter(created_at__lt=end)
        paginator = NewestFirstCursorPagination()
        page = paginator.paginate_queryset(rows, request, view=self) or []
        return paginator.get_paginated_response(
            [rs.ReturnSummaryOut(_summary(r)).data for r in page]
        )

    @extend_schema(
        operation_id="returns_create",
        request=rs.ReturnCreateIn,
        responses={
            201: rs.ReturnOut,
            200: OpenApiResponse(rs.ReturnOut, "Repeated client_request_id"),
        },
        description="Refunds each line's share of what the sale recorded, VAT and SD "
        "included, and gives back what the sale was paid with in proportion (D-103). "
        "`RETURN_WINDOW_EXCEEDED` (422) once the shop's return days have passed and no "
        "`return_window` approval came with it.",
    )
    def post(self, request: Request) -> Response:
        data = _valid(rs.ReturnCreateIn, request.data)
        _visible_sale_for_return(request, data["sale_id"])
        seller = _return_seller(request)
        exchange = None
        if data.get("exchange_sale"):
            if not role_allows(request.auth.membership_id, "sale.create"):
                raise ApiError(
                    "PERMISSION_DENIED", "Your role does not allow this.", status.HTTP_403_FORBIDDEN
                )
            body = data["exchange_sale"]
            buyer = body.get("buyer") or {}
            exchange = returns.ExchangeRequest(
                client_request_id=body["client_request_id"],
                lines=_lines(body["lines"]),
                payments=_payments(body.get("payments", [])),
                buyer=services.Buyer(
                    buyer.get("name", ""), buyer.get("address", ""), buyer.get("bin", "")
                ),
                note=body.get("note", ""),
                approval_id=body.get("approval_id"),
                **_bill_args(body),
            )
        with _errors():
            sale_return, created = returns.create_return(
                seller,
                client_request_id=data["client_request_id"],
                sale_id=data["sale_id"],
                lines=[
                    returns.ReturnLineRequest(
                        line["sale_item_id"], line["quantity"], line["item_condition"]
                    )
                    for line in data["lines"]
                ],
                refund_type=data["refund_type"],
                refund_payment_method_id=data.get("refund_payment_method_id"),
                exchange=exchange,
                reason=data.get("reason", ""),
                approval_id=data.get("approval_id"),
            )
        code = status.HTTP_201_CREATED if created else status.HTTP_200_OK
        return Response(return_out(sale_return.id), status=code)


def _visible_return(request: Request, return_id: UUID) -> SaleReturn:
    found = visible_returns(request).filter(id=return_id).first()
    if found is None:
        raise _not_found()
    return found


@extend_schema(tags=TAGS)
class ReturnView(APIView):
    permission_classes = [RequireAnyPermission.of(*VIEW_PERMS)]

    @extend_schema(operation_id="returns_get", responses={200: rs.ReturnOut})
    def get(self, request: Request, return_id: UUID) -> Response:
        _visible_return(request, return_id)
        return Response(return_out(return_id))


def slip_out(return_id: UUID, shop_id: UUID) -> dict[str, Any]:
    """`returns.slip`: everything a refund slip prints, in English (D-040)."""
    r = (
        SaleReturn.objects.select_related("sale", "processed_by", "shift__register")
        .prefetch_related(
            Prefetch(
                "items",
                SaleReturnItem.objects.select_related("sale_item__unit").order_by(
                    "sale_item__line_no"
                ),
            )
        )
        .get(id=return_id)
    )
    sale = r.sale
    head = letterhead(shop_id, r.branch_id)
    tz = shop_timezone(shop_id)
    assert sale.sold_at is not None
    items = list(r.items.all())
    buyer = None
    if sale.buyer_name or sale.buyer_address or sale.buyer_bin:
        buyer = {"name": sale.buyer_name, "address": sale.buyer_address, "bin": sale.buyer_bin}
    paid_out = returns.ZERO
    for p in Payment.objects.filter(sale_return_id=r.id).only("direction", "amount"):
        paid_out += p.amount if p.direction == Payment.Direction.OUT else -p.amount
    exchange_bill = None
    if r.exchange_sale_id:
        exchange_bill = (
            Sale.objects.filter(id=r.exchange_sale_id).values_list("bill_no", flat=True).first()
        )
    data = {
        "shop": {**head["shop"], "vat_regime": shop_setting(shop_id, "vat_regime")},
        "branch": head["branch"],
        "buyer": buyer,
        "return_no": r.return_no,
        "credit_note_no": r.credit_note_no,
        "bill_no": sale.bill_no,
        "sold_at": sale.sold_at.astimezone(tz),
        "returned_at": r.created_at.astimezone(tz),
        "processed_by_name": r.processed_by.full_name,
        "register_name": r.shift.register.name,
        "lines": [
            {
                "name": i.sale_item.name_snapshot,
                "name_bn": i.sale_item.name_bn_snapshot,
                "quantity": i.quantity,
                "unit": i.sale_item.unit.code,
                "unit_price": i.sale_item.unit_price,
                "item_condition": i.item_condition,
                "sd_amount": i.sd_amount,
                "tax_rate_percent": i.sale_item.tax_rate_percent,
                "tax_amount": i.tax_amount,
                "refund_amount": i.refund_amount,
            }
            for i in items
        ],
        "sd_total": sum((i.sd_amount for i in items), returns.ZERO),
        "tax_total": sum((i.tax_amount for i in items), returns.ZERO),
        "refund_total": r.refund_total,
        "refund_type": r.refund_type,
        "paid_out": paid_out,
        "exchange_bill_no": exchange_bill,
        "reason": r.reason,
    }
    with timezone.override(tz):  # times print in the shop's time zone, not the server's
        return dict(rs.SlipOut(data).data)


@extend_schema(tags=TAGS)
class ReturnSlipView(APIView):
    permission_classes = [RequireAnyPermission.of(*VIEW_PERMS)]

    @extend_schema(
        operation_id="returns_slip", parameters=[rs.SlipQuery], responses={200: rs.SlipOut}
    )
    def get(self, request: Request, return_id: UUID) -> Response:
        _valid(rs.SlipQuery, request.query_params)
        _visible_return(request, return_id)
        return Response(slip_out(return_id, request.shop_id))
