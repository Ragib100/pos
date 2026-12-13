"""Read queries of the sales app, for other apps and views."""

from decimal import Decimal
from typing import Any
from uuid import UUID

from django.db.models import Count, Q, Sum

from apps.sales.models import Expense, Payment, Sale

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
