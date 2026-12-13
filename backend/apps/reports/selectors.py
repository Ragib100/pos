"""Read queries of the reports app (B2-07). Reports only combine what the owning apps' selectors
return (D-034)."""

from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from uuid import UUID

from apps.catalog.selectors import combo_components, stock_variants
from apps.inventory.selectors import sale_movement_quantities
from apps.sales.selectors import sold_base_quantities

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
