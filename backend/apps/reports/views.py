"""Reports (API.md 4.10). Read-only: each figure comes from the selectors of the app that owns
the data (D-034). Report scope follows the role: without `sale.view_all` a member sees only their
own sales, without `report.profit` no profit (M7 exit criterion), without `shift.view_all` no
other shifts (REQUIREMENTS 3.3, D-082)."""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, time, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from django.http import HttpResponse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, OpenApiResponse, extend_schema
from rest_framework import serializers
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import RequirePermission
from apps.accounts.selectors import (
    allowed_branch_ids,
    letterhead,
    open_shifts,
    role_allows,
    shop_setting,
    shop_timezone,
    shop_today,
)
from apps.catalog.selectors import variant_summaries
from apps.inventory.selectors import low_stock
from apps.reports import builders as b
from apps.reports import exports as x
from apps.reports import serializers as s
from apps.sales.selectors import day_summary

CENT = Decimal("0.01")


def _branches(request: Request, branch_id: Any) -> list[Any]:
    allowed = allowed_branch_ids(request.auth.membership_id)
    if branch_id is None:
        return sorted(allowed, key=str)
    if branch_id not in allowed:
        raise serializers.ValidationError({"branch_id": ["You do not work in this branch."]})
    return [branch_id]


@extend_schema(tags=["reports"])
class DashboardView(APIView):
    permission_classes = [RequirePermission.of("report.sales")]

    @extend_schema(
        operation_id="reports_dashboard",
        parameters=[s.DashboardQuery],
        responses={200: s.DashboardOut},
    )
    def get(self, request: Request) -> Response:
        query = s.DashboardQuery(data=request.query_params)
        query.is_valid(raise_exception=True)
        member = request.auth.membership_id
        branches = _branches(request, query.validated_data.get("branch_id"))
        day = query.validated_data.get("date") or shop_today(request.shop_id)
        tz = shop_timezone(request.shop_id)
        start = datetime.combine(day, time.min, tz)
        own_only = not role_allows(member, "sale.view_all")
        figures = day_summary(
            branches,
            start,
            start + timedelta(days=1),
            tz,
            cashier_id=request.user.id if own_only else None,
        )
        bills = figures["bills_count"]
        average = (
            (figures["sales_total"] / bills).quantize(CENT, rounding=ROUND_HALF_UP)
            if bills
            else Decimal("0.00")
        )
        low = low_stock(branches) if role_allows(member, "stock.view") else []
        names = variant_summaries([r.variant_id for r in low])
        shifts = open_shifts(branches) if role_allows(member, "shift.view_all") else []
        data = {
            "date": day,
            "scope": "own" if own_only else "all",
            "sales_total": figures["sales_total"],
            "bills_count": bills,
            "average_bill": average,
            "profit": figures["profit"] if role_allows(member, "report.profit") else None,
            "sales_by_hour": figures["sales_by_hour"],
            "payment_split": figures["payment_split"],
            "low_stock": [
                {
                    "branch_id": r.branch_id,
                    "variant": names[r.variant_id],
                    "quantity": r.quantity,
                    "min_stock": r.min_stock,
                }
                for r in low
                if r.variant_id in names
            ],
            "open_shifts": [
                {
                    "id": sh.id,
                    "branch_id": sh.branch_id,
                    "user": sh.user_name,
                    "register": sh.register_name,
                    "opened_at": sh.opened_at,
                }
                for sh in shifts
            ],
        }
        return Response(s.DashboardOut(data).data)


# ---- Sales and stock reports (B2-07; FR-RP-02, FR-RP-06, D-066, D-101) -------------------------


def _who(request: Request) -> b.Who:
    return b.Who(request.shop_id, request.auth.membership_id, request.user.id)


def _query(serializer: type[serializers.Serializer], request: Request) -> dict[str, Any]:
    query = serializer(data=request.query_params)
    query.is_valid(raise_exception=True)
    return dict(query.validated_data)


@extend_schema(tags=["reports"])
class SalesReportView(APIView):
    permission_classes = [RequirePermission.of("report.sales")]

    @extend_schema(
        operation_id="reports_sales", parameters=[s.SalesQuery], responses={200: s.SalesReportOut}
    )
    def get(self, request: Request) -> Response:
        data = b.sales(_who(request), _query(s.SalesQuery, request))
        return Response(s.SalesReportOut(data).data)


@extend_schema(tags=["reports"])
class StockReportView(APIView):
    permission_classes = [RequirePermission.of("report.stock")]

    @extend_schema(
        operation_id="reports_stock", parameters=[s.StockQuery], responses={200: s.StockReportOut}
    )
    def get(self, request: Request) -> Response:
        data = b.stock(_who(request), _query(s.StockQuery, request))
        return Response(s.StockReportOut(data).data)


# ---- Full reports and exports (B2-12; FR-RP-03 to FR-RP-08, D-060, D-106) ----------------------


@extend_schema(tags=["reports"])
class SalesBreakdownView(APIView):
    permission_classes = [RequirePermission.of("report.sales")]

    @extend_schema(
        operation_id="reports_sales_breakdown",
        parameters=[s.BreakdownQuery],
        responses={200: s.BreakdownOut},
    )
    def get(self, request: Request) -> Response:
        data = b.sales_breakdown(_who(request), _query(s.BreakdownQuery, request))
        return Response(s.BreakdownOut(data).data)


@extend_schema(tags=["reports"])
class TopProductsView(APIView):
    permission_classes = [RequirePermission.of("report.sales")]

    @extend_schema(
        operation_id="reports_top_products",
        parameters=[s.TopQuery],
        responses={200: s.TopRow(many=True)},
    )
    def get(self, request: Request) -> Response:
        data = b.top_products(_who(request), _query(s.TopQuery, request))
        return Response(s.TopRow(data, many=True).data)


@extend_schema(tags=["reports"])
class ProfitLossView(APIView):
    permission_classes = [RequirePermission.of("report.profit")]

    @extend_schema(
        operation_id="reports_profit_loss",
        parameters=[s.RangeQuery],
        responses={200: s.ProfitLossOut},
    )
    def get(self, request: Request) -> Response:
        data = b.profit_loss(_who(request), _query(s.RangeQuery, request))
        return Response(s.ProfitLossOut(data).data)


@extend_schema(tags=["reports"])
class DuesView(APIView):
    permission_classes = [RequirePermission.of("report.sales")]

    @extend_schema(
        operation_id="reports_dues",
        parameters=[s.DuesQuery],
        responses={200: s.DuesOut},
        description="Customers also need customer.view; suppliers need supplier.manage.",
    )
    def get(self, request: Request) -> Response:
        data = b.dues(_who(request), _query(s.DuesQuery, request))
        return Response(s.DuesOut(data).data)


@extend_schema(tags=["reports"])
class VatReportView(APIView):
    permission_classes = [RequirePermission.of("report.vat")]

    @extend_schema(operation_id="reports_vat", parameters=[s.VatQuery], responses={200: s.VatOut})
    def get(self, request: Request) -> Response:
        data = b.vat(_who(request), _query(s.VatQuery, request))
        return Response(s.VatOut(data).data)


@extend_schema(tags=["reports"])
class ExpiryReportView(APIView):
    permission_classes = [RequirePermission.of("report.stock")]

    @extend_schema(
        operation_id="reports_expiry",
        parameters=[s.ExpiryQuery],
        responses={200: s.ExpiryRow(many=True)},
    )
    def get(self, request: Request) -> Response:
        data = b.expiry(_who(request), _query(s.ExpiryQuery, request))
        return Response(s.ExpiryRow(data, many=True).data)


@dataclass(frozen=True)
class _Export:
    permission: str
    query: type[serializers.Serializer]
    build: Callable[[b.Who, dict[str, Any]], Any]
    layout: Callable[..., x.Document]


EXPORTS = {
    "sales": _Export("report.sales", s.SalesQuery, b.sales, x.sales_doc),
    "sales-breakdown": _Export(
        "report.sales", s.BreakdownQuery, b.sales_breakdown, x.breakdown_doc
    ),
    "top-products": _Export("report.sales", s.TopQuery, b.top_products, x.top_doc),
    "profit-loss": _Export("report.profit", s.RangeQuery, b.profit_loss, x.profit_loss_doc),
    "dues": _Export("report.sales", s.DuesQuery, b.dues, x.dues_doc),
    "vat": _Export("report.vat", s.VatQuery, b.vat, x.vat_doc),
    "expiry": _Export("report.stock", s.ExpiryQuery, b.expiry, x.expiry_doc),
    "stock": _Export("report.stock", s.StockQuery, b.stock, x.stock_doc),
}

_CONTENT_TYPES = {
    "pdf": "application/pdf",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}


def _file_name(name: str, q: dict[str, Any], today: Any) -> str:
    if "month" in q:
        return f"{name}-{q['month']}"
    if "date_from" in q:
        return f"{name}-{q['date_from']}-to-{q['date_to']}"
    return f"{name}-{q.get('as_of') or today}"


@extend_schema(tags=["reports"])
class ReportExportView(APIView):
    permission_classes = [RequirePermission.of("report.export")]

    @extend_schema(
        operation_id="reports_export",
        parameters=[
            s.ExportQuery,
            OpenApiParameter(
                "name",
                str,
                OpenApiParameter.PATH,
                enum=list(EXPORTS),
                description="Which report",
            ),
        ],
        responses={
            200: OpenApiResponse(
                response=OpenApiTypes.BINARY, description="A PDF or Excel (.xlsx) file"
            )
        },
        description="Takes the same filters as the report it exports, and needs that report's "
        "permission too.",
    )
    def get(self, request: Request, name: str) -> HttpResponse:
        export = EXPORTS.get(name)
        if export is None:
            raise serializers.ValidationError({"name": [f"Choose one of: {', '.join(EXPORTS)}."]})
        file_format = _query(s.ExportQuery, request)["format"]
        who = _who(request)
        who.need(export.permission)
        q = _query(export.query, request)
        data = export.build(who, q)  # numbers stay Decimals, so Excel gets numbers
        if name == "expiry":
            days = q.get("within_days")
            if days is None:
                days = int(shop_setting(request.shop_id, "expiry_warning_days"))
            doc = export.layout(data, q, days)
        else:
            doc = export.layout(data, q)
        branch_ids = b.branches(who, q.get("branch_id"))
        heading = letterhead(request.shop_id, branch_ids[0]) if branch_ids else None
        if heading is not None:
            shop = heading["shop"]
            top = shop["name"] + (f", BIN {shop['bin_number']}" if shop["bin_number"] else "")
            where = heading["branch"]["name"] if q.get("branch_id") else "All your branches"
            if name == "dues":
                where = "All branches"
            doc.lines = [top, where, *doc.lines]
        response = HttpResponse(
            x.render(doc, file_format), content_type=_CONTENT_TYPES[file_format]
        )
        file_name = _file_name(name, q, shop_today(request.shop_id))
        response["Content-Disposition"] = f'attachment; filename="{file_name}.{file_format}"'
        return response
