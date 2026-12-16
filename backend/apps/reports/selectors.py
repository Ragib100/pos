"""Read queries of the reports app (B2-07). Reports only combine what the owning apps' selectors
return (D-034)."""

from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from uuid import UUID

from apps.catalog.selectors import combo_components, stock_variants
from apps.inventory.selectors import sale_movement_quantities
from apps.promotions.selectors import coupon_promotions, promotion_summaries
from apps.sales.selectors import promotion_figures, sold_base_quantities

ZERO = Decimal("0")


@dataclass(frozen=True)
class Mismatch:
    variant_id: UUID
    sold: Decimal  # what the bills say left the shelf
    stock_out: Decimal  # what the stock ledger says left for sales


def reconcile(branch_ids: list[UUID], start: datetime, end: datetime) -> list[Mismatch]:
    """Sales against stock for [start, end) (M7 exit criterion, D-101): per stocked item, the
    base quantity on the bills completed then (combos as their components, services left out),
    less bills voided then, must equal what the stock ledger moved for sales and voids then.
    Empty when they agree."""
    sold = sold_base_quantities(branch_ids, start, end)
    kinds = stock_variants(sold)
    combos = combo_components(v.id for v in kinds.values() if v.is_combo)
    parts = stock_variants({c for items in combos.values() for c, _ in items})
    kinds.update(parts)
    expected: dict[UUID, Decimal] = {}
    for variant_id, quantity in sold.items():
        kind = kinds.get(variant_id)
        if kind is None:
            continue
        if kind.is_combo:
            for component_id, per_combo in combos.get(variant_id, []):
                expected[component_id] = expected.get(component_id, ZERO) + quantity * per_combo
        elif kind.track_stock:
            expected[variant_id] = expected.get(variant_id, ZERO) + quantity
    moved = sale_movement_quantities(branch_ids, start, end)
    return [
        Mismatch(variant_id, expected.get(variant_id, ZERO), moved.get(variant_id, ZERO))
        for variant_id in sorted(set(expected) | set(moved), key=str)
        if kinds.get(variant_id) is None or kinds[variant_id].track_stock
        if expected.get(variant_id, ZERO) != moved.get(variant_id, ZERO)
    ]


# ---- Promotion report data (B2-11, D-105). No endpoint yet: issue #59 asks for the data only. ----


@dataclass(frozen=True)
class PromotionLine:
    promotion_id: UUID
    name: str
    promo_type: str
    scope: str
    is_automatic: bool
    bills: int  # bills it took something off
    lines: int  # bill lines it took something off (0 for a bill offer)
    discount_total: Decimal  # what it took off
    sales_total: Decimal  # the grand totals of those bills, after every discount


@dataclass(frozen=True)
class CouponLine:
    coupon_id: UUID
    code: str
    promotion_id: UUID
    bills: int  # bills that used it
    discount_total: Decimal  # what its offer took off those bills


@dataclass(frozen=True)
class PromotionReport:
    bills: int
    bills_with_offers: int
    sales_total: Decimal
    discount_total: Decimal  # every discount: offers, coupons and manual ones
    promotion_total: Decimal  # the part of discount_total that offers and coupons took off
    manual_total: Decimal  # the rest: discounts the cashier typed
    promotions: list[PromotionLine]
    coupons: list[CouponLine]


def promotion_report(
    branch_ids: list[UUID], start: datetime, end: datetime, *, cashier_id: UUID | None = None
) -> PromotionReport:
    """What offers and coupons took off bills completed in [start, end) at these branches
    (optionally one cashier's): the same bills as `reports.sales`, voided and held ones left
    out and returns not taken off (D-105)."""
    figures = promotion_figures(branch_ids, start, end, cashier_id=cashier_id)
    summaries = promotion_summaries(row["promotion_id"] for row in figures["by_promotion"])
    coupons_of = coupon_promotions(row["coupon_id"] for row in figures["by_coupon"])
    promotions = [
        PromotionLine(
            row["promotion_id"],
            summaries[row["promotion_id"]].name,
            summaries[row["promotion_id"]].promo_type,
            summaries[row["promotion_id"]].scope,
            summaries[row["promotion_id"]].is_automatic,
            row["bills"],
            row["lines"],
            row["discount_total"],
            row["sales_total"],
        )
        for row in figures["by_promotion"]
    ]
    coupons = []
    for row in figures["by_coupon"]:
        code, promotion_id = coupons_of[row["coupon_id"]]
        coupons.append(
            CouponLine(
                row["coupon_id"],
                code,
                promotion_id,
                row["bills"],
                row["taken"].get(promotion_id, ZERO),  # its own offer, not the automatic ones
            )
        )
    return PromotionReport(
        figures["bills"],
        figures["bills_with_offers"],
        figures["sales_total"],
        figures["discount_total"],
        figures["promotion_total"],
        figures["discount_total"] - figures["promotion_total"],
        promotions,
        coupons,
    )
