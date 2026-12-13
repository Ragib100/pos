"""Read queries of the sales app, for other apps and views."""

from datetime import datetime, tzinfo
from decimal import ROUND_HALF_UP, Decimal
from typing import Any
from uuid import UUID

from django.db.models import Count, DecimalField, F, Q, Sum
from django.db.models.functions import ExtractHour

from apps.sales.models import Expense, Payment, Sale, SaleItem

ZERO = Decimal("0.00")
_SOLD = ~Q(status=Sale.Status.HELD)


def shift_totals(shift_id: UUID) -> dict[str, Any]:
    """The sales part of a shift's totals (settings.SHIFT_TOTALS_STEPS, D-038, D-042).

    Sales count every bill completed on the shift, voided ones too; voids are counted again in
    `voids_*`, so net sales = sales_total - voids_total. VAT counts bills that were not voided.
    Payments: each method's money in less its money out (voids), without failed payments, which
    are reported in `failed_payments` (a loss on the shift until customer due exists, B1-08)."""
    sales = Sale.objects.filter(_SOLD, shift_id=shift_id).aggregate(
        sales_count=Count("id"),
        sales_total=Sum("grand_total"),
        voids_count=Count("id", filter=Q(status=Sale.Status.VOIDED)),
        voids_total=Sum("grand_total", filter=Q(status=Sale.Status.VOIDED)),
        tax_total=Sum("tax_total", filter=~Q(status=Sale.Status.VOIDED)),
    )
    payments = Payment.objects.filter(shift_id=shift_id)
    good = payments.exclude(verification_status=Payment.Verification.FAILED)
    by_method: dict[str, Decimal] = {}
    for row in good.values("payment_method__code", "direction").annotate(s=Sum("amount")):
        sign = 1 if row["direction"] == Payment.Direction.IN else -1
        code = row["payment_method__code"]
        by_method[code] = by_method.get(code, ZERO) + sign * row["s"]
    cash = good.filter(payment_method__code="cash").aggregate(
        cash_in=Sum("amount", filter=Q(direction=Payment.Direction.IN)),
        cash_out=Sum("amount", filter=Q(direction=Payment.Direction.OUT)),
    )
    failed = payments.filter(verification_status=Payment.Verification.FAILED).aggregate(
        s=Sum("amount")
    )
    drawer = Expense.objects.filter(shift_id=shift_id).aggregate(s=Sum("amount"))["s"]
    return {
        "drawer_expenses": drawer or ZERO,
        "sales_count": sales["sales_count"],
        "sales_total": sales["sales_total"] or ZERO,
        "voids_count": sales["voids_count"],
        "voids_total": sales["voids_total"] or ZERO,
        "tax_total": sales["tax_total"] or ZERO,
        "by_payment_method": by_method,
        "cash_payments_in": cash["cash_in"] or ZERO,
        "cash_refunds_out": cash["cash_out"] or ZERO,
        "failed_payments": failed["s"] or ZERO,
        "pending_payments": payments.filter(
            verification_status=Payment.Verification.PENDING
        ).count(),
    }


# ---- The day's figures (B1-07, `reports.dashboard`, FR-RP-01, D-100) ---------------------------

COUNTED = (Sale.Status.COMPLETED, Sale.Status.PARTIALLY_RETURNED, Sale.Status.RETURNED)
CENT = Decimal("0.01")


def day_summary(
    branch_ids: list[UUID],
    start: datetime,
    end: datetime,
    tz: tzinfo,
    cashier_id: UUID | None = None,
) -> dict[str, Any]:
    """Sales completed in [start, end) at these branches (optionally one cashier's): the total,
    the bills, the profit, the total per hour of the day (in `tz`) and the money per payment
    method. Voided and held bills do not count; returns are not taken off yet (B1-09)."""
    sales = Sale.objects.filter(
        branch_id__in=branch_ids, status__in=COUNTED, sold_at__gte=start, sold_at__lt=end
    )
    if cashier_id is not None:
        sales = sales.filter(cashier_id=cashier_id)
    totals = sales.aggregate(total=Sum("grand_total"), bills=Count("id"))
    hours = {
        row["hour"]: row["total"]
        for row in sales.annotate(hour=ExtractHour("sold_at", tzinfo=tz))
        .values("hour")
        .annotate(total=Sum("grand_total"))
    }
    split = (
        Payment.objects.filter(sale__in=sales, direction=Payment.Direction.IN)
        .exclude(verification_status=Payment.Verification.FAILED)
        .values("payment_method__code")
        .annotate(amount=Sum("amount"))
        .order_by("payment_method__code")
    )
    margin = SaleItem.objects.filter(sale__in=sales).aggregate(
        revenue=Sum(F("line_total") - F("tax_amount") - F("sd_amount")),
        cost=Sum(F("cost_snapshot") * F("quantity"), output_field=DecimalField()),
    )
    revenue = margin["revenue"] or ZERO
    cost = (margin["cost"] or ZERO).quantize(CENT, rounding=ROUND_HALF_UP)
    return {
        "sales_total": totals["total"] or ZERO,
        "bills_count": totals["bills"],
        "profit": revenue - cost,
        "sales_by_hour": [{"hour": h, "total": hours.get(h, ZERO)} for h in range(24)],
        "payment_split": [
            {"method": row["payment_method__code"], "amount": row["amount"]} for row in split
        ],
    }
