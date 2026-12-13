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
    shop_timezone,
    shop_today,
)
from apps.catalog.selectors import variant_summaries
from apps.inventory.selectors import low_stock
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
