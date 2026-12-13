"""Reports (API.md 4.10). Read-only: each figure comes from the selectors of the app that owns
the data (D-034). Report scope follows the role: without `sale.view_all` a member sees only their
own sales, without `report.profit` no profit (M7 exit criterion), without `shift.view_all` no
other shifts (REQUIREMENTS 3.3, D-082)."""

from datetime import datetime, time, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import RequirePermission
from apps.accounts.selectors import (
    allowed_branch_ids,
    open_shifts,
    role_allows,
    shop_setting,
    shop_timezone,
    shop_today,
)
from apps.catalog.selectors import variant_ids_matching, variant_summaries
from apps.inventory.selectors import low_stock, stock_report
from apps.reports import serializers as s
from apps.reports.selectors import reconcile
from apps.sales.selectors import day_summary, sales_by_period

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

ZERO = Decimal("0.00")


@extend_schema(tags=["reports"])
class SalesReportView(APIView):
    permission_classes = [RequirePermission.of("report.sales")]

    @extend_schema(
        operation_id="reports_sales", parameters=[s.SalesQuery], responses={200: s.SalesReportOut}
    )
    def get(self, request: Request) -> Response:
        query = s.SalesQuery(data=request.query_params)
        query.is_valid(raise_exception=True)
        q = query.validated_data
        member = request.auth.membership_id
        branches = _branches(request, q.get("branch_id"))
        tz = shop_timezone(request.shop_id)
        start = datetime.combine(q["date_from"], time.min, tz)
        end = datetime.combine(q["date_to"] + timedelta(days=1), time.min, tz)
        own_only = not role_allows(member, "sale.view_all")
        cashier_id = request.user.id if own_only else q.get("cashier_id")
        rows = sales_by_period(
            branches,
            start,
            end,
            tz,
            q["group_by"],
            cashier_id=cashier_id,
            payment_method_id=q.get("payment_method_id"),
        )
        totals = {
            "bills": sum(r["bills"] for r in rows),
            **{
                key: sum((r[key] for r in rows), ZERO)
                for key in (
                    "sales_total",
                    "discount_total",
                    "tax_total",
                    "returns_total",
                    "net_total",
                )
            },
        }
        checks = None
        if not own_only:  # whole branches only: one cashier's bills cannot match the stock
            found = reconcile(branches, start, end)
            names = variant_summaries([m.variant_id for m in found])
            checks = {
                "stock_matches_sales": not found,
                "mismatches": [
                    {"variant": names[m.variant_id], "sold": m.sold, "stock_out": m.stock_out}
                    for m in found
                    if m.variant_id in names
                ],
            }
        data = {
            "scope": "own" if own_only else "all",
            "rows": rows,
            "totals": totals,
            "checks": checks,
        }
        return Response(s.SalesReportOut(data).data)


@extend_schema(tags=["reports"])
class StockReportView(APIView):
    permission_classes = [RequirePermission.of("report.stock")]

    @extend_schema(
        operation_id="reports_stock", parameters=[s.StockQuery], responses={200: s.StockReportOut}
    )
    def get(self, request: Request) -> Response:
        query = s.StockQuery(data=request.query_params)
        query.is_valid(raise_exception=True)
        q = query.validated_data
        branches = _branches(request, q.get("branch_id"))
        tz = shop_timezone(request.shop_id)
        as_of = q.get("as_of")
        end = datetime.combine(as_of + timedelta(days=1), time.min, tz) if as_of else None
        variant_ids = (
            list(variant_ids_matching(category_id=q["category_id"]))
            if q.get("category_id")
            else None
        )
        rows = stock_report(branches, variant_ids, end)
        names = variant_summaries([r.variant_id for r in rows])
        sees_cost = role_allows(request.auth.membership_id, "product.cost.view")
        today = shop_today(request.shop_id)
        warn_by = today + timedelta(days=int(shop_setting(request.shop_id, "expiry_warning_days")))
        items = []
        total = ZERO
        for r in rows:
            if r.variant_id not in names:
                continue
            value = (r.quantity * r.avg_cost).quantize(CENT, rounding=ROUND_HALF_UP)
            total += value
            status_ = None
            if r.earliest_expiry is not None:
                status_ = (
                    "expired"
                    if r.earliest_expiry < today
                    else "expiring"
                    if r.earliest_expiry <= warn_by
                    else "ok"
                )
            items.append(
                {
                    "variant": names[r.variant_id],
                    "quantity": r.quantity,
                    "avg_cost": r.avg_cost if sees_cost else None,
                    "stock_value": value if sees_cost else None,
                    "expiry_status": status_,
                    "earliest_expiry": r.earliest_expiry,
                }
            )
        data = {"as_of": as_of, "items": items, "total_value": total if sees_cost else None}
        return Response(s.StockReportOut(data).data)
