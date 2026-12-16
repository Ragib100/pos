"""Read queries of the purchasing app, for other apps and views."""

from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from django.db.models import Count, F, Sum

from apps.purchasing.models import GoodsReceipt, Supplier, SupplierLedger, SupplierPayment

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


def payables_as_of(end: datetime, tz: Any) -> list[dict[str, Any]]:
    """For `reports.dues` (FR-RP-03, D-106): suppliers the shop owed just before `end`, from the
    supplier ledger (the balance after their last entry before `end`), with the day of the oldest
    unpaid receipt, paying the oldest first. Largest first."""
    balance: dict[UUID, Decimal] = {}
    increases: dict[UUID, list[tuple[Decimal, date]]] = {}
    rows = (
        SupplierLedger.objects.filter(created_at__lt=end)
        .order_by("created_at", "id")
        .values_list("supplier_id", "amount", "balance_after", "created_at")
    )
    for supplier_id, amount, after, created_at in rows:
        balance[supplier_id] = after
        if amount > 0:
            increases.setdefault(supplier_id, []).append((amount, created_at.astimezone(tz).date()))
    names = dict(Supplier.objects.filter(id__in=list(balance)).values_list("id", "name"))
    out: list[dict[str, Any]] = []
    for k, v in balance.items():
        if v <= 0:
            continue
        left, oldest = v, None
        for amount, day in reversed(increases.get(k, [])):
            left -= amount
            oldest = day
            if left <= 0:
                break
        out.append({"id": k, "name": names.get(k, ""), "balance": v, "oldest_date": oldest})
    out.sort(key=lambda r: (-r["balance"], r["name"]))
    return out


def purchase_vat(branch_ids: list[UUID], start: datetime, end: datetime) -> dict[str, Any]:
    """Purchase side of the VAT report (FR-RP-08, D-060): goods received in [start, end), with
    the VAT and SD the supplier invoices showed (`goods_receipts.vat_total`, B2-10)."""
    s = GoodsReceipt.objects.filter(
        branch_id__in=branch_ids, received_at__gte=start, received_at__lt=end
    ).aggregate(
        n=Count("id"),
        value=Sum(F("subtotal") - F("discount_total")),
        sd=Sum("sd_total"),
        vat=Sum("vat_total"),
        total=Sum("total"),
    )
    return {
        "receipts_count": s["n"],
        "value": s["value"] or ZERO,
        "sd": s["sd"] or ZERO,
        "vat": s["vat"] or ZERO,
        "total": s["total"] or ZERO,
    }


def purchase_register(
    branch_ids: list[UUID], start: datetime, end: datetime
) -> list[dict[str, Any]]:
    """For the purchase register (Mushak 6.1, D-060): every goods receipt in [start, end), in
    time order, with the supplier, its BIN and invoice number."""
    rows = (
        GoodsReceipt.objects.filter(
            branch_id__in=branch_ids, received_at__gte=start, received_at__lt=end
        )
        .order_by("received_at", "receipt_no")
        .values(
            "id",
            "receipt_no",
            "supplier_invoice_no",
            "received_at",
            "supplier__name",
            "supplier__bin_number",
            "subtotal",
            "discount_total",
            "sd_total",
            "vat_total",
            "total",
        )
    )
    return [
        {
            "id": r["id"],
            "receipt_no": r["receipt_no"],
            "supplier_invoice_no": r["supplier_invoice_no"],
            "at": r["received_at"],
            "supplier_name": r["supplier__name"],
            "supplier_bin": r["supplier__bin_number"],
            "value": r["subtotal"] - r["discount_total"],
            "sd": r["sd_total"],
            "vat": r["vat_total"],
            "total": r["total"],
        }
        for r in rows
    ]
