"""Read queries of the sales app, for other apps and views."""

from datetime import date, datetime, tzinfo
from decimal import ROUND_HALF_UP, Decimal
from typing import Any
from uuid import UUID

from django.db.models import Count, DecimalField, F, Q, Sum
from django.db.models.functions import ExtractHour, TruncDay, TruncMonth, TruncWeek

from apps.sales.models import (
    Expense,
    Payment,
    Sale,
    SaleItem,
    SalePromotion,
    SaleReturn,
    SaleReturnItem,
)

ZERO = Decimal("0.00")
_SOLD = ~Q(status=Sale.Status.HELD)


def shift_totals(shift_id: UUID) -> dict[str, Any]:
    """The sales part of a shift's totals (settings.SHIFT_TOTALS_STEPS, D-038, D-042).

    Sales count every bill completed on the shift, voided ones too; voids are counted again in
    `voids_*`, so net sales = sales_total - voids_total. VAT counts bills that were not voided.
    Payments: each method's money in less its money out (voids), without failed payments, which
    are reported in `failed_payments` (a loss on the shift until customer due exists, B1-08).
    Returns processed on the shift count in `returns_total` (their refund totals, whatever way
    they were refunded); their cash refunds are money out of the drawer (D-103)."""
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
    returned = SaleReturn.objects.filter(shift_id=shift_id).aggregate(s=Sum("refund_total"))["s"]
    return {
        "drawer_expenses": drawer or ZERO,
        "returns_total": returned or ZERO,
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
    method. Voided and held bills do not count; returns are not taken off (the dashboard shows
    what was sold, D-103)."""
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


# ---- Sales by period and what sales took (B2-07, `reports.sales`, FR-RP-02, D-066, D-101) ------

TRUNC = {"day": TruncDay, "week": TruncWeek, "month": TruncMonth}


def sales_by_period(
    branch_ids: list[UUID],
    start: datetime,
    end: datetime,
    tz: tzinfo,
    group_by: str,
    *,
    cashier_id: UUID | None = None,
    payment_method_id: UUID | None = None,
) -> list[dict[str, Any]]:
    """Sales completed in [start, end), per business day, week (from Monday) or month in `tz`
    (D-066). Voided and held bills do not count. Returns count in the period they were made in,
    whenever their bill was sold, by their branch and the cashier who processed them; with a
    payment method, the returns of bills paid with it (D-103). net = sales - returns."""
    sales = Sale.objects.filter(
        branch_id__in=branch_ids, status__in=COUNTED, sold_at__gte=start, sold_at__lt=end
    )
    if cashier_id is not None:
        sales = sales.filter(cashier_id=cashier_id)
    if payment_method_id is not None:
        sales = sales.filter(
            payments__payment_method_id=payment_method_id,
            payments__direction=Payment.Direction.IN,
        ).distinct()
    rows = (
        sales.annotate(period=TRUNC[group_by]("sold_at", tzinfo=tz))
        .values("period")
        .annotate(
            bills=Count("id", distinct=True),
            sales_total=Sum("grand_total"),
            discount_total=Sum("discount_total"),
            tax_total=Sum("tax_total"),
        )
        .order_by("period")
    )
    returned = SaleReturn.objects.filter(
        branch_id__in=branch_ids, created_at__gte=start, created_at__lt=end
    )
    if cashier_id is not None:
        returned = returned.filter(processed_by_id=cashier_id)
    if payment_method_id is not None:
        # A subquery, not a join, so a bill paid twice in the method counts its returns once.
        returned = returned.filter(
            sale_id__in=Payment.objects.filter(
                payment_method_id=payment_method_id, direction=Payment.Direction.IN
            ).values("sale_id")
        )
    returns_by_period = {
        row["period"]: row["s"]
        for row in returned.annotate(period=TRUNC[group_by]("created_at", tzinfo=tz))
        .values("period")
        .annotate(s=Sum("refund_total"))
    }
    by_period: dict[datetime, dict[str, Any]] = {row["period"]: dict(row) for row in rows}
    out = []
    for period in sorted({*by_period, *returns_by_period}):
        row = by_period.get(period, {})
        sold = row.get("sales_total") or ZERO
        back = returns_by_period.get(period) or ZERO
        out.append(
            {
                "period": period.astimezone(tz).date(),
                "bills": row.get("bills", 0),
                "sales_total": sold,
                "discount_total": row.get("discount_total") or ZERO,
                "tax_total": row.get("tax_total") or ZERO,
                "returns_total": back,
                "net_total": sold - back,
            }
        )
    return out


def sold_base_quantities(
    branch_ids: list[UUID], start: datetime, end: datetime
) -> dict[UUID, Decimal]:
    """Base quantity per sold variant whose stock moved in [start, end): lines of bills completed
    then, less lines of bills voided then (a void puts stock back when it happens)."""
    out: dict[UUID, Decimal] = {}
    sold = SaleItem.objects.filter(
        sale__branch_id__in=branch_ids,
        sale__sold_at__gte=start,
        sale__sold_at__lt=end,
    ).exclude(sale__status=Sale.Status.HELD)
    voided = SaleItem.objects.filter(
        sale__branch_id__in=branch_ids,
        sale__status=Sale.Status.VOIDED,
        sale__voided_at__gte=start,
        sale__voided_at__lt=end,
    )
    for rows, sign in ((sold, 1), (voided, -1)):
        for variant_id, quantity in (
            rows.values("variant_id")
            .annotate(q=Sum("base_quantity"))
            .values_list("variant_id", "q")
        ):
            out[variant_id] = out.get(variant_id, ZERO) + sign * quantity
    return out


# ---- What offers and coupons took off (B2-11, promotion report data, D-105) --------------------


def promotion_figures(
    branch_ids: list[UUID],
    start: datetime,
    end: datetime,
    *,
    cashier_id: UUID | None = None,
) -> dict[str, Any]:
    """What the offers took off bills completed in [start, end) at these branches (optionally one
    cashier's). Counts the same bills as `day_summary` and `sales_by_period`: voided and held
    bills do not count, and returns are not taken off (a return refunds a share of the line,
    offer included, D-103; `reports.sales` has the returns).

    - `bills`, `sales_total`, `discount_total`, `promotion_total`: all the bills, the sum of
      their grand totals, all their discounts and the part of those that came from offers
      (manual discounts are the rest).
    - `bills_with_offers`: bills that took at least one offer.
    - `by_promotion`: per promotion, the bills it was on, the lines it took something off (0 for
      a bill offer), what it took off and the grand totals of its bills.
    - `by_coupon`: per coupon, the bills that used it and, per promotion, what was taken off
      those bills (the coupon's own offer and any automatic ones; `reports` picks the coupon's)."""
    sales = Sale.objects.filter(
        branch_id__in=branch_ids, status__in=COUNTED, sold_at__gte=start, sold_at__lt=end
    )
    if cashier_id is not None:
        sales = sales.filter(cashier_id=cashier_id)
    totals = sales.aggregate(
        bills=Count("id"), sales_total=Sum("grand_total"), discount_total=Sum("discount_total")
    )
    rows = SalePromotion.objects.filter(sale__in=sales)
    bill_totals: dict[UUID, Decimal] = {}
    for row in rows.values("promotion_id", "sale_id", "sale__grand_total").distinct():
        pid = row["promotion_id"]
        bill_totals[pid] = bill_totals.get(pid, ZERO) + row["sale__grand_total"]
    by_promotion = [
        {
            "promotion_id": row["promotion_id"],
            "bills": row["bills"],
            "lines": row["lines"],
            "discount_total": row["discount_total"],
            "sales_total": bill_totals[row["promotion_id"]],
        }
        for row in rows.values("promotion_id")
        .annotate(
            bills=Count("sale_id", distinct=True),
            lines=Count("sale_item_id"),
            discount_total=Sum("discount_amount"),
        )
        .order_by("-discount_total", "promotion_id")
    ]
    coupon_bills = {
        row["coupon_id"]: row["bills"]
        for row in sales.filter(coupon_id__isnull=False)
        .values("coupon_id")
        .annotate(bills=Count("id"))
    }
    coupon_taken: dict[tuple[UUID, UUID], Decimal] = {
        (row["sale__coupon_id"], row["promotion_id"]): row["s"]
        for row in rows.filter(sale__coupon_id__isnull=False)
        .values("sale__coupon_id", "promotion_id")
        .annotate(s=Sum("discount_amount"))
    }
    return {
        "bills": totals["bills"],
        "bills_with_offers": rows.values("sale_id").distinct().count(),
        "sales_total": totals["sales_total"] or ZERO,
        "discount_total": totals["discount_total"] or ZERO,
        "promotion_total": rows.aggregate(s=Sum("discount_amount"))["s"] or ZERO,
        "by_promotion": by_promotion,
        "by_coupon": [
            {
                "coupon_id": coupon_id,
                "bills": bills,
                "taken": {p: a for (c, p), a in coupon_taken.items() if c == coupon_id},
            }
            for coupon_id, bills in sorted(coupon_bills.items(), key=lambda kv: str(kv[0]))
        ],
    }


# ---- Full reports (B2-12, FR-RP-03 to 05, FR-RP-08, D-106) -------------------------------------


def _counted(
    branch_ids: list[UUID], start: datetime, end: datetime, cashier_id: UUID | None = None
) -> Any:
    sales = Sale.objects.filter(
        branch_id__in=branch_ids, status__in=COUNTED, sold_at__gte=start, sold_at__lt=end
    )
    if cashier_id is not None:
        sales = sales.filter(cashier_id=cashier_id)
    return sales


def _revenue() -> Sum:
    return Sum(F("line_total") - F("tax_amount") - F("sd_amount"))


def _cost() -> Sum:
    return Sum(F("cost_snapshot") * F("quantity"), output_field=DecimalField())


def _money(value: Decimal | None) -> Decimal:
    return (value or ZERO).quantize(CENT, rounding=ROUND_HALF_UP)


def line_figures(
    branch_ids: list[UUID], start: datetime, end: datetime, cashier_id: UUID | None = None
) -> list[dict[str, Any]]:
    """Per variant sold on bills completed in [start, end) (held and voided left out): the
    base quantity, the line totals, the discounts, and the revenue without VAT and SD and the cost
    for the profit (as the dashboard, D-100). Returns are not taken off. Newest name first."""
    rows = (
        SaleItem.objects.filter(sale__in=_counted(branch_ids, start, end, cashier_id))
        .values("variant_id")
        .annotate(
            qty=Sum("base_quantity"),
            sales_total=Sum("line_total"),
            discount_total=Sum("discount_amount"),
            revenue=_revenue(),
            cost=_cost(),
            bills=Count("sale_id", distinct=True),
        )
        .order_by("variant_id")
    )
    names = dict(
        SaleItem.objects.filter(variant_id__in=[r["variant_id"] for r in rows])
        .order_by("variant_id", "-created_at")
        .distinct("variant_id")
        .values_list("variant_id", "name_snapshot")
    )
    return [
        {
            "variant_id": r["variant_id"],
            "name": names.get(r["variant_id"], ""),
            "bills": r["bills"],
            "quantity": r["qty"],
            "sales_total": r["sales_total"],
            "discount_total": r["discount_total"],
            "revenue": r["revenue"] or ZERO,
            "cost": _money(r["cost"]),
        }
        for r in rows
    ]


BILL_GROUPS = {
    "cashier": ("cashier_id", "cashier__full_name"),
    "branch": ("branch_id", "branch__name"),
}


def bill_figures(
    branch_ids: list[UUID],
    start: datetime,
    end: datetime,
    by: str,
    cashier_id: UUID | None = None,
) -> list[dict[str, Any]]:
    """Bills completed in [start, end) per cashier or per branch: bills, base quantity sold, the
    bills' grand totals and discounts, and the lines' revenue without VAT and SD and their cost."""
    key, label = BILL_GROUPS[by]
    sales = _counted(branch_ids, start, end, cashier_id)
    bills = {
        r[key]: r
        for r in sales.values(key, label).annotate(
            bills=Count("id"),
            sales_total=Sum("grand_total"),
            discount_total=Sum("discount_total"),
        )
    }
    lines = {
        r[f"sale__{key}"]: r
        for r in SaleItem.objects.filter(sale__in=sales)
        .values(f"sale__{key}")
        .annotate(qty=Sum("base_quantity"), revenue=_revenue(), cost=_cost())
    }
    out = []
    for k, r in bills.items():
        line = lines.get(k, {})
        out.append(
            {
                "key": k,
                "label": r[label],
                "bills": r["bills"],
                "quantity": line.get("qty") or Decimal("0.000"),
                "sales_total": r["sales_total"],
                "discount_total": r["discount_total"],
                "revenue": line.get("revenue") or ZERO,
                "cost": _money(line.get("cost")),
            }
        )
    out.sort(key=lambda r: (-r["sales_total"], str(r["label"])))
    return out


def payment_figures(
    branch_ids: list[UUID], start: datetime, end: datetime, cashier_id: UUID | None = None
) -> list[dict[str, Any]]:
    """Money taken per payment method on bills completed in [start, end): payments in, failed
    ones left out (as the dashboard's payment split, D-100), and the bills that used it."""
    rows = (
        Payment.objects.filter(
            sale__in=_counted(branch_ids, start, end, cashier_id),
            direction=Payment.Direction.IN,
        )
        .exclude(verification_status=Payment.Verification.FAILED)
        .values("payment_method_id", "payment_method__code", "payment_method__name")
        .annotate(amount=Sum("amount"), bills=Count("sale_id", distinct=True))
    )
    out = [
        {
            "key": r["payment_method_id"],
            "code": r["payment_method__code"],
            "label": r["payment_method__name"],
            "bills": r["bills"],
            "amount": r["amount"],
        }
        for r in rows
    ]
    out.sort(key=lambda r: (-r["amount"], r["code"]))
    return out


def profit_figures(branch_ids: list[UUID], start: datetime, end: datetime) -> dict[str, Decimal]:
    """For the profit and loss (FR-RP-05): what bills completed in [start, end) sold without VAT
    and SD and what it cost, and what returns made then took back, without their VAT and SD, with
    the cost of what came back (each sale line's cost snapshot, rule 7)."""
    sold = SaleItem.objects.filter(sale__in=_counted(branch_ids, start, end)).aggregate(
        revenue=_revenue(), cost=_cost()
    )
    back = SaleReturnItem.objects.filter(
        sale_return__branch_id__in=branch_ids,
        sale_return__created_at__gte=start,
        sale_return__created_at__lt=end,
    ).aggregate(
        refunds=Sum(F("refund_amount") - F("tax_amount") - F("sd_amount")),
        cost=Sum(F("sale_item__cost_snapshot") * F("quantity"), output_field=DecimalField()),
    )
    return {
        "sales": sold["revenue"] or ZERO,
        "cost": _money(sold["cost"]),
        "returns": back["refunds"] or ZERO,
        "returns_cost": _money(back["cost"]),
    }


def expenses_by_category(
    branch_ids: list[UUID], date_from: date, date_to: date
) -> list[dict[str, Any]]:
    """Expenses dated date_from to date_to (both included) per category, largest first."""
    rows = (
        Expense.objects.filter(
            branch_id__in=branch_ids, expense_date__gte=date_from, expense_date__lte=date_to
        )
        .values("expense_category_id", "expense_category__name")
        .annotate(amount=Sum("amount"))
    )
    out = [
        {
            "id": r["expense_category_id"],
            "name": r["expense_category__name"],
            "amount": r["amount"],
        }
        for r in rows
    ]
    out.sort(key=lambda r: (-r["amount"], r["name"]))
    return out


def vat_sales(branch_ids: list[UUID], start: datetime, end: datetime) -> dict[str, Any]:
    """Sales side of the VAT report (FR-RP-08, D-060): bills completed in [start, end) per tax
    type and rate (value without VAT and SD, SD, the lines' VAT), the bills' VAT as charged
    (rounded once per bill, D-026), and the returns made then with their VAT and SD as recorded
    (never re-rounded, D-103)."""
    sales = _counted(branch_ids, start, end)
    by_type = (
        SaleItem.objects.filter(sale__in=sales)
        .values("tax_type", "tax_rate_percent")
        .annotate(taxable=_revenue(), sd=Sum("sd_amount"), vat=Sum("tax_amount"))
        .order_by("tax_type", "tax_rate_percent")
    )
    bills = sales.aggregate(
        bills=Count("id"),
        sd=Sum("sd_total"),
        vat=Sum("tax_total"),
        total=Sum("grand_total"),
    )
    returns = SaleReturn.objects.filter(
        branch_id__in=branch_ids, created_at__gte=start, created_at__lt=end
    )
    back = SaleReturnItem.objects.filter(sale_return__in=returns).aggregate(
        sd=Sum("sd_amount"), vat=Sum("tax_amount")
    )
    return {
        "by_tax_type": [
            {
                "tax_type": r["tax_type"],
                "rate": r["tax_rate_percent"],
                "taxable": r["taxable"] or ZERO,
                "sd": r["sd"] or ZERO,
                "vat": r["vat"] or ZERO,
            }
            for r in by_type
        ],
        "bills_count": bills["bills"],
        "sd_total": bills["sd"] or ZERO,
        "vat_total": bills["vat"] or ZERO,
        "sales_total": bills["total"] or ZERO,
        "returns_count": returns.count(),
        "returns_total": returns.aggregate(s=Sum("refund_total"))["s"] or ZERO,
        "returns_sd": back["sd"] or ZERO,
        "returns_vat": back["vat"] or ZERO,
    }


def sales_register(branch_ids: list[UUID], start: datetime, end: datetime) -> list[dict[str, Any]]:
    """For the sales register (Mushak 6.2, D-060): every bill completed in [start, end) and every
    return made then, in time order. Returns carry their credit note number when the bill had a
    buyer BIN (Mushak 6.7)."""
    bills = (
        _counted(branch_ids, start, end)
        .annotate(
            taxable=Sum(F("items__line_total") - F("items__tax_amount") - F("items__sd_amount"))
        )
        .values(
            "id",
            "bill_no",
            "sold_at",
            "buyer_name",
            "buyer_bin",
            "taxable",
            "sd_total",
            "tax_total",
            "grand_total",
        )
    )
    rows = [
        {
            "kind": "sale",
            "id": b["id"],
            "document_no": b["bill_no"] or "",
            "credit_note_no": None,
            "bill_no": b["bill_no"] or "",
            "at": b["sold_at"],
            "buyer_name": b["buyer_name"],
            "buyer_bin": b["buyer_bin"],
            "taxable": b["taxable"] or ZERO,
            "sd": b["sd_total"],
            "vat": b["tax_total"],
            "total": b["grand_total"],
        }
        for b in bills
    ]
    returns = (
        SaleReturn.objects.filter(
            branch_id__in=branch_ids, created_at__gte=start, created_at__lt=end
        )
        .annotate(
            taxable=Sum(F("items__refund_amount") - F("items__tax_amount") - F("items__sd_amount")),
            sd=Sum("items__sd_amount"),
            vat=Sum("items__tax_amount"),
        )
        .values(
            "id",
            "return_no",
            "credit_note_no",
            "created_at",
            "sale__bill_no",
            "sale__buyer_name",
            "sale__buyer_bin",
            "taxable",
            "sd",
            "vat",
            "refund_total",
        )
    )
    rows += [
        {
            "kind": "return",
            "id": r["id"],
            "document_no": r["return_no"],
            "credit_note_no": r["credit_note_no"],
            "bill_no": r["sale__bill_no"] or "",
            "at": r["created_at"],
            "buyer_name": r["sale__buyer_name"],
            "buyer_bin": r["sale__buyer_bin"],
            "taxable": r["taxable"] or ZERO,
            "sd": r["sd"] or ZERO,
            "vat": r["vat"] or ZERO,
            "total": r["refund_total"],
        }
        for r in returns
    ]
    rows.sort(key=lambda r: (r["at"], r["kind"], r["document_no"]))
    return rows


def bills_with(
    branch_ids: list[UUID],
    start: datetime,
    end: datetime,
    variant_ids: list[UUID],
    cashier_id: UUID | None = None,
) -> int:
    """How many bills completed in [start, end) sold any of these variants."""
    sales = _counted(branch_ids, start, end, cashier_id)
    return int(sales.filter(items__variant_id__in=variant_ids).values("id").distinct().count())
