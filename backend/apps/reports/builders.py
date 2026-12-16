"""What each report holds (API.md 4.10 and 4.15), for its view and for its export (B2-12,
FR-RP-02 to FR-RP-08, D-106). Each figure comes from the selectors of the app that owns the data
(D-034). Scope follows the role: without `sale.view_all` only the member's own sales, without
`report.profit` no profit, without `product.cost.view` no cost or stock value."""

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Any
from uuid import UUID

from rest_framework import serializers, status

from apps.accounts.selectors import (
    allowed_branch_ids,
    role_allows,
    shop_setting,
    shop_timezone,
    shop_today,
)
from apps.catalog.selectors import (
    active_variant_ids,
    variant_category,
    variant_ids_matching,
    variant_summaries,
)
from apps.core.errors import ApiError
from apps.customers.selectors import dues_as_of
from apps.inventory.selectors import expiring, stock_report
from apps.purchasing.selectors import payables_as_of, purchase_register, purchase_vat
from apps.reports.selectors import reconcile
from apps.sales.selectors import (
    bill_figures,
    bills_with,
    expenses_by_category,
    line_figures,
    payment_figures,
    profit_figures,
    sales_by_period,
    sales_register,
    vat_sales,
)

CENT = Decimal("0.01")
ZERO = Decimal("0.00")
QZERO = Decimal("0.000")


@dataclass(frozen=True)
class Who:
    """The member asking, as the request gives it."""

    shop_id: UUID
    membership_id: UUID
    user_id: UUID

    def allows(self, code: str) -> bool:
        return role_allows(self.membership_id, code)

    def need(self, code: str) -> None:
        if not self.allows(code):
            raise ApiError(
                "PERMISSION_DENIED", "Your role does not allow this.", status.HTTP_403_FORBIDDEN
            )


def branches(who: Who, branch_id: UUID | None) -> list[UUID]:
    allowed = allowed_branch_ids(who.membership_id)
    if branch_id is None:
        return sorted(allowed, key=str)
    if branch_id not in allowed:
        raise serializers.ValidationError({"branch_id": ["You do not work in this branch."]})
    return [branch_id]


def _range(who: Who, q: dict[str, Any]) -> tuple[datetime, datetime]:
    tz = shop_timezone(who.shop_id)
    start = datetime.combine(q["date_from"], time.min, tz)
    return start, datetime.combine(q["date_to"] + timedelta(days=1), time.min, tz)


def _money(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _label(summary: dict[str, Any]) -> str:
    name, variant = summary["product_name"], summary["name"] or ""
    return f"{name} {variant}".strip() if variant and variant != name else name


# ---- Sales and stock (B2-07) -------------------------------------------------------------------


def sales(who: Who, q: dict[str, Any]) -> dict[str, Any]:
    """`reports.sales` (FR-RP-02, D-066, D-101)."""
    found_branches = branches(who, q.get("branch_id"))
    tz = shop_timezone(who.shop_id)
    start, end = _range(who, q)
    own_only = not who.allows("sale.view_all")
    rows = sales_by_period(
        found_branches,
        start,
        end,
        tz,
        q["group_by"],
        cashier_id=who.user_id if own_only else q.get("cashier_id"),
        payment_method_id=q.get("payment_method_id"),
    )
    totals = {
        "bills": sum(r["bills"] for r in rows),
        **{
            key: sum((r[key] for r in rows), ZERO)
            for key in ("sales_total", "discount_total", "tax_total", "returns_total", "net_total")
        },
    }
    checks = None
    if not own_only:  # whole branches only: one cashier's bills cannot match the stock
        found = reconcile(found_branches, start, end)
        names = variant_summaries([m.variant_id for m in found])
        checks = {
            "stock_matches_sales": not found,
            "mismatches": [
                {"variant": names[m.variant_id], "sold": m.sold, "stock_out": m.stock_out}
                for m in found
                if m.variant_id in names
            ],
        }
    return {"scope": "own" if own_only else "all", "rows": rows, "totals": totals, "checks": checks}


def stock(who: Who, q: dict[str, Any]) -> dict[str, Any]:
    """`reports.stock` (FR-RP-06)."""
    found_branches = branches(who, q.get("branch_id"))
    tz = shop_timezone(who.shop_id)
    as_of = q.get("as_of")
    end = datetime.combine(as_of + timedelta(days=1), time.min, tz) if as_of else None
    variant_ids = (
        list(variant_ids_matching(category_id=q["category_id"])) if q.get("category_id") else None
    )
    rows = stock_report(found_branches, variant_ids, end)
    names = variant_summaries([r.variant_id for r in rows])
    sees_cost = who.allows("product.cost.view")
    today = shop_today(who.shop_id)
    warn_by = today + timedelta(days=int(shop_setting(who.shop_id, "expiry_warning_days")))
    items = []
    total = ZERO
    for r in rows:
        if r.variant_id not in names:
            continue
        value = _money(r.quantity * r.avg_cost)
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
    return {"as_of": as_of, "items": items, "total_value": total if sees_cost else None}


# ---- Sales breakdown and top products (FR-RP-03, FR-RP-04) -------------------------------------


def sales_breakdown(who: Who, q: dict[str, Any]) -> dict[str, Any]:
    """`reports.sales_breakdown`: bills completed in the range, by product, category, cashier,
    branch or payment method. Returns are not taken off (`reports.sales` and the profit and loss
    show them)."""
    found_branches = branches(who, q.get("branch_id"))
    start, end = _range(who, q)
    own_only = not who.allows("sale.view_all")
    cashier_id = who.user_id if own_only else None
    profit = who.allows("report.profit")
    by = q["by"]
    rows: list[dict[str, Any]] = []
    if by in ("product", "category"):
        lines = line_figures(found_branches, start, end, cashier_id)
        names = variant_summaries([r["variant_id"] for r in lines])
        if by == "product":
            for r in lines:
                summary = names.get(r["variant_id"])
                rows.append(
                    {
                        **r,
                        "key": str(r["variant_id"]),
                        "label": _label(summary) if summary else r["name"],
                        "code": summary["sku"] if summary else "",
                    }
                )
        else:
            categories = variant_category(r["variant_id"] for r in lines)
            grouped: dict[UUID | None, dict[str, Any]] = {}
            members: dict[UUID | None, list[UUID]] = {}
            for r in lines:
                category_id, name = categories.get(r["variant_id"], (None, ""))
                g = grouped.setdefault(
                    category_id,
                    {
                        "key": str(category_id) if category_id else None,
                        "label": name or "No category",
                        "code": "",
                        "quantity": QZERO,
                        "sales_total": ZERO,
                        "discount_total": ZERO,
                        "revenue": ZERO,
                        "cost": ZERO,
                    },
                )
                for key in ("quantity", "sales_total", "discount_total", "revenue", "cost"):
                    g[key] += r[key]
                members.setdefault(category_id, []).append(r["variant_id"])
            for category_id, g in grouped.items():
                count = bills_with(found_branches, start, end, members[category_id], cashier_id)
                rows.append({**g, "bills": count})
    elif by in ("cashier", "branch"):
        for r in bill_figures(found_branches, start, end, by, cashier_id):
            rows.append({**r, "key": str(r["key"]), "code": ""})
    else:
        for r in payment_figures(found_branches, start, end, cashier_id):
            rows.append(
                {
                    "key": str(r["key"]),
                    "label": r["label"],
                    "code": r["code"],
                    "bills": r["bills"],
                    "quantity": None,
                    "sales_total": r["amount"],
                    "discount_total": None,
                    "revenue": None,
                }
            )
    out = []
    for r in rows:
        out.append(
            {
                "key": r["key"],
                "label": r["label"],
                "code": r["code"],
                "bills": r["bills"],
                "quantity": r["quantity"],
                "sales_total": r["sales_total"],
                "discount_total": r["discount_total"],
                "profit": _money(r["revenue"] - r["cost"])
                if profit and r.get("revenue") is not None
                else None,
            }
        )
    out.sort(key=lambda r: (-r["sales_total"], r["label"]))
    by_method = by == "payment_method"
    totals = {
        "quantity": None if by_method else sum((r["quantity"] for r in out), QZERO),
        "sales_total": sum((r["sales_total"] for r in out), ZERO),
        "discount_total": None if by_method else sum((r["discount_total"] for r in out), ZERO),
        "profit": None if by_method or not profit else sum((r["profit"] for r in out), ZERO),
    }
    return {"by": by, "scope": "own" if own_only else "all", "rows": out, "totals": totals}


def top_products(who: Who, q: dict[str, Any]) -> list[dict[str, Any]]:
    """`reports.top_products`: the variants that sold most (best) or least (worst) by base
    quantity in the range. Worst includes active variants that sold nothing."""
    found_branches = branches(who, q.get("branch_id"))
    start, end = _range(who, q)
    cashier_id = None if who.allows("sale.view_all") else who.user_id
    sold = {
        r["variant_id"]: (r["quantity"], r["sales_total"])
        for r in line_figures(found_branches, start, end, cashier_id)
    }
    ids = set(sold)
    if q["order"] == "worst":
        ids |= set(active_variant_ids())
    names = variant_summaries(ids)
    rows = [
        {
            "variant": names[vid],
            "quantity_sold": sold.get(vid, (QZERO, ZERO))[0],
            "sales_total": sold.get(vid, (QZERO, ZERO))[1],
        }
        for vid in ids
        if vid in names
    ]
    if q["order"] == "best":
        rows.sort(key=lambda r: (-r["quantity_sold"], -r["sales_total"], r["variant"]["sku"]))
    else:
        rows.sort(key=lambda r: (r["quantity_sold"], r["sales_total"], r["variant"]["sku"]))
    return rows[: q.get("limit") or 10]


# ---- Profit and loss (FR-RP-05) ----------------------------------------------------------------


def profit_loss(who: Who, q: dict[str, Any]) -> dict[str, Any]:
    """`reports.profit_loss`: sales less returns less the cost of goods, less expenses. Without
    VAT and SD, which are the state's; service charge and the VAT rounding are left out as on the
    dashboard (D-100). Whole branches: expenses are not anyone's own."""
    found_branches = branches(who, q.get("branch_id"))
    start, end = _range(who, q)
    f = profit_figures(found_branches, start, end)
    expenses = expenses_by_category(found_branches, q["date_from"], q["date_to"])
    net_sales = f["sales"] - f["returns"]
    cost = f["cost"] - f["returns_cost"]
    gross = net_sales - cost
    spent = sum((e["amount"] for e in expenses), ZERO)
    return {
        "date_from": q["date_from"],
        "date_to": q["date_to"],
        "sales": f["sales"],
        "returns": f["returns"],
        "net_sales": net_sales,
        "cost_of_goods": cost,
        "gross_profit": gross,
        "expenses_by_category": [
            {"category_id": e["id"], "category": e["name"], "amount": e["amount"]} for e in expenses
        ],
        "expenses_total": spent,
        "net_profit": gross - spent,
    }


# ---- Dues (FR-RP-03) ---------------------------------------------------------------------------


def dues(who: Who, q: dict[str, Any]) -> dict[str, Any]:
    """`reports.dues`: who owes the shop (customers, needs `customer.view` too) or whom the shop
    owes (suppliers, needs `supplier.manage` too) at the end of `as_of`, from the ledgers."""
    kind = q["type"]
    who.need("customer.view" if kind == "customer" else "supplier.manage")
    tz = shop_timezone(who.shop_id)
    as_of = q.get("as_of") or shop_today(who.shop_id)
    end = datetime.combine(as_of + timedelta(days=1), time.min, tz)
    found = dues_as_of(end, tz) if kind == "customer" else payables_as_of(end, tz)
    return {
        "type": kind,
        "as_of": as_of,
        "rows": [
            {
                "party": {"id": r["id"], "name": r["name"]},
                "balance": r["balance"],
                "oldest_date": r["oldest_date"],
            }
            for r in found
        ],
        "total": sum((r["balance"] for r in found), ZERO),
    }


# ---- VAT (FR-RP-08, D-060; the accountant's check is gate G8) ----------------------------------


def _month(who: Who, month: str) -> tuple[datetime, datetime]:
    tz = shop_timezone(who.shop_id)
    first = date.fromisoformat(f"{month}-01")
    after = date(first.year + first.month // 12, first.month % 12 + 1, 1)
    return datetime.combine(first, time.min, tz), datetime.combine(after, time.min, tz)


def vat(who: Who, q: dict[str, Any]) -> dict[str, Any]:
    """`reports.vat`: the month's data for Mushak 9.1 (summary), 6.2 (sales register) or 6.1
    (purchase register), by the shop's VAT regime (D-060)."""
    found_branches = branches(who, q.get("branch_id"))
    start, end = _month(who, q["month"])
    regime = shop_setting(who.shop_id, "vat_regime")
    register = q.get("register") or "summary"
    out: dict[str, Any] = {
        "month": q["month"],
        "register": register,
        "vat_regime": regime,
        "summary": None,
        "sales": None,
        "purchases": None,
    }
    if register == "sales":
        out["sales"] = sales_register(found_branches, start, end)
        return out
    if register == "purchases":
        out["purchases"] = purchase_register(found_branches, start, end)
        return out
    s = vat_sales(found_branches, start, end)
    p = purchase_vat(found_branches, start, end)
    lines_vat = sum((r["vat"] for r in s["by_tax_type"]), ZERO)
    credit = p["vat"] if regime == "standard" else None
    payable = None
    if regime in ("standard", "reduced_no_credit"):
        payable = s["vat_total"] - s["returns_vat"] - (credit or ZERO)
    turnover = s["sales_total"] - s["returns_total"]
    percent = (
        Decimal(str(shop_setting(who.shop_id, "turnover_tax_percent")))
        if regime == "turnover_tax"
        else None
    )
    out["summary"] = {
        "bills_count": s["bills_count"],
        "sales_total": s["sales_total"],
        "sales_by_tax_type": [] if regime == "exempt" else s["by_tax_type"],
        "sd_total": s["sd_total"],
        "sales_vat_total": s["vat_total"],
        "vat_rounding": s["vat_total"] - lines_vat,
        "returns_count": s["returns_count"],
        "returns_total": s["returns_total"],
        "returns_sd": s["returns_sd"],
        "returns_vat": s["returns_vat"],
        "receipts_count": p["receipts_count"],
        "purchase_value": p["value"],
        "purchase_vat_total": p["vat"],
        "input_credit": credit,
        "net_vat_payable": payable,
        "net_sd_payable": s["sd_total"] - s["returns_sd"],
        "turnover": turnover,
        "turnover_tax_percent": percent,
        "turnover_tax": _money(turnover * percent / 100) if percent is not None else None,
    }
    return out


# ---- Expiry (FR-RP-06, FR-I-03) ----------------------------------------------------------------


def expiry(who: Who, q: dict[str, Any]) -> list[dict[str, Any]]:
    """`reports.expiry`: batches with stock that expire within `within_days` (default the
    shop's `expiry_warning_days`), soonest first, with their value at average cost."""
    found_branches = branches(who, q.get("branch_id"))
    days = q.get("within_days")
    if days is None:
        days = int(shop_setting(who.shop_id, "expiry_warning_days"))
    rows = expiring(found_branches, shop_today(who.shop_id), days, q.get("include_expired", True))
    names = variant_summaries({r["variant_id"] for r in rows})
    sees_cost = who.allows("product.cost.view")
    return [
        {
            "branch_id": r["branch_id"],
            "variant": names[r["variant_id"]],
            "batch_no": r["batch_no"],
            "expiry_date": r["expiry_date"],
            "days_to_expiry": r["days_to_expiry"],
            "quantity": r["quantity"],
            "value": r["value"] if sees_cost else None,
        }
        for r in rows
        if r["variant_id"] in names
    ]
