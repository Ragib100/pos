"""Read queries of the purchasing app, for other apps and views."""

from decimal import Decimal
from typing import Any
from uuid import UUID

from django.db.models import Sum

from apps.purchasing.models import Supplier, SupplierLedger, SupplierPayment

ZERO = Decimal("0.00")


def ledger_mismatches() -> list[UUID]:
    """Suppliers whose cached payable differs from the sum of their ledger (M10 exit criterion).
    Empty when all agree."""
    sums = dict(
        SupplierLedger.objects.values("supplier_id")
        .annotate(s=Sum("amount"))
        .values_list("supplier_id", "s")
    )
    return [
        s.id
        for s in Supplier.objects.only("id", "payable_balance")
        if s.payable_balance != sums.get(s.id, ZERO)
    ]


def shift_totals(shift_id: UUID) -> dict[str, Any]:
    """Supplier payments paid from a shift's drawer (settings.SHIFT_TOTALS_STEPS, D-038)."""
    paid = SupplierPayment.objects.filter(shift_id=shift_id).aggregate(s=Sum("amount"))["s"]
    return {"drawer_supplier_payments": paid or ZERO}
