"""Shift totals and the expected-cash formula (D-038, D-042, D-083). Pure functions, no database:
the services gather the numbers and these turn them into the summary and the expected cash."""

from decimal import Decimal
from typing import Any

ZERO = Decimal("0.00")

# Keys a totals step may return. The first group is shown in the summary and frozen in the
# Z-report (D-038 plus failed_payments, D-042); the cash_* keys feed only the expected cash.
SUMMARY_MONEY_KEYS = (
    "sales_total",
    "returns_total",
    "voids_total",
    "cash_in",
    "cash_out",
    "drawer_expenses",
    "drawer_supplier_payments",
    "due_collections",
    "failed_payments",
    "tax_total",
)
SUMMARY_COUNT_KEYS = ("sales_count", "voids_count")
CASH_KEYS = ("cash_payments_in", "cash_refunds_out", "cash_due_collections")
COUNT_ONLY_KEYS = ("pending_payments",)  # payments still pending; a shift cannot close (D-042)
TOTAL_KEYS = (*SUMMARY_MONEY_KEYS, *SUMMARY_COUNT_KEYS, *CASH_KEYS, *COUNT_ONLY_KEYS)


def empty_totals() -> dict[str, Any]:
    totals: dict[str, Any] = {key: ZERO for key in (*SUMMARY_MONEY_KEYS, *CASH_KEYS)}
    totals.update({key: 0 for key in (*SUMMARY_COUNT_KEYS, *COUNT_ONLY_KEYS)})
    totals["by_payment_method"] = {}
    return totals


def add_totals(totals: dict[str, Any], part: dict[str, Any]) -> dict[str, Any]:
    """Add one step's numbers into the totals. Unknown keys are refused, so a typo in a step
    cannot silently drop money from the Z-report."""
    for key, value in part.items():
        if key == "by_payment_method":
            for method, amount in value.items():
                totals["by_payment_method"][method] = totals["by_payment_method"].get(
                    method, ZERO
                ) + Decimal(amount)
        elif key in SUMMARY_COUNT_KEYS or key in COUNT_ONLY_KEYS:
            totals[key] += int(value)
        elif key in TOTAL_KEYS:
            totals[key] += Decimal(value)
        else:
            raise ValueError(f"Unknown shift total: {key}")
    return totals


def expected_cash(opening_cash: Decimal, totals: dict[str, Any]) -> Decimal:
    """D-038: opening cash + cash payments in − cash refunds out + cash due collections + cash
    movements in − cash movements out − expenses paid from the drawer − supplier payments paid
    from the drawer."""
    total: Decimal = (
        opening_cash
        + totals["cash_payments_in"]
        - totals["cash_refunds_out"]
        + totals["cash_due_collections"]
        + totals["cash_in"]
        - totals["cash_out"]
        - totals["drawer_expenses"]
        - totals["drawer_supplier_payments"]
    )
    return total.quantize(ZERO)


def summary(opening_cash: Decimal, totals: dict[str, Any]) -> dict[str, Any]:
    """The `shifts.summary` keys (API.md 4.7), amounts as two-decimal strings (rule 4)."""
    money = {key: str(totals[key].quantize(ZERO)) for key in SUMMARY_MONEY_KEYS}
    return {
        "opening_cash": str(opening_cash.quantize(ZERO)),
        **{key: totals[key] for key in SUMMARY_COUNT_KEYS},
        **money,
        "by_payment_method": [
            {"method": method, "amount": str(amount.quantize(ZERO))}
            for method, amount in sorted(totals["by_payment_method"].items())
        ],
    }
