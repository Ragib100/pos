"""Read queries of the inventory app, for other apps and views."""

from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from django.db.models import F, Q, QuerySet, Sum

from apps.catalog.selectors import min_stocks
from apps.inventory.models import StockBatch, StockLevel, StockMovement

ZERO = Decimal("0")
CENT = Decimal("0.01")


def on_hand_by_variant(branch_id: UUID, variant_ids: list[UUID]) -> dict[UUID, Decimal]:
    """Base-unit stock per variant at a branch, all batches together. The catalog's
    `variants.lookup` reads it through `settings.VARIANT_LOOKUP_STOCK` (D-087)."""
    rows = (
        StockLevel.objects.filter(branch_id=branch_id, variant_id__in=variant_ids)
        .values("variant_id")
        .annotate(total=Sum("quantity_on_hand"))
    )
    return {r["variant_id"]: r["total"] for r in rows}


@dataclass(frozen=True)
class BatchStock:
    batch_id: UUID
    batch_no: str
    expiry_date: date | None
    quantity: Decimal


def fefo_batches(branch_id: UUID, variant_id: UUID) -> list[BatchStock]:
    """The variant's batches with stock at a branch, first-expiring first (no expiry last, then
    oldest batch first). Sales take from the front (FR-I-03)."""
    rows = (
        StockLevel.objects.filter(
            branch_id=branch_id, variant_id=variant_id, batch__isnull=False, quantity_on_hand__gt=0
        )
        .select_related("batch")
        .order_by(F("batch__expiry_date").asc(nulls_last=True), "batch__created_at", "batch_id")
    )
    return [
        BatchStock(r.batch_id, r.batch.batch_no, r.batch.expiry_date, r.quantity_on_hand)
        for r in rows
        if r.batch is not None and r.batch_id is not None
    ]


def levels(
    branch_id: UUID,
    variant_ids: QuerySet[Any] | list[UUID] | None = None,
    *,
    include_zero: bool = False,
    low_stock: bool = False,
    expiring_by: date | None = None,
) -> QuerySet[StockLevel]:
    """Stock rows of a branch for `stock.levels`. `low_stock` keeps variants whose total is at or
    below their branch threshold (FR-I-02); `expiring_by` keeps batches expiring by that day."""
    rows = StockLevel.objects.filter(branch_id=branch_id).select_related("batch")
    if variant_ids is not None:
        rows = rows.filter(variant_id__in=variant_ids)
    if not include_zero:
        rows = rows.exclude(quantity_on_hand=0)
    if expiring_by is not None:
        rows = rows.filter(batch__expiry_date__lte=expiring_by)
    if low_stock:
        rows = rows.filter(variant_id__in=low_stock_variant_ids(branch_id))
    return rows.order_by("variant_id", F("batch__expiry_date").asc(nulls_last=True), "id")


def low_stock_variant_ids(branch_id: UUID) -> list[UUID]:
    """Variants whose stock at the branch is at or below their `min_stock` (FR-I-02)."""
    thresholds = min_stocks(branch_id)
    totals = on_hand_by_variant(branch_id, list(thresholds))
    return [vid for vid, minimum in thresholds.items() if totals.get(vid, ZERO) <= minimum]


def batches(
    branch_id: UUID,
    today: date,
    variant_id: UUID | None = None,
    expiring_within_days: int | None = None,
    expired: bool | None = None,
) -> list[dict[str, Any]]:
    """Batches with stock at a branch and their days to expiry (FR-I-03, `stock.batches`)."""
    rows = StockLevel.objects.filter(
        branch_id=branch_id, batch__isnull=False, quantity_on_hand__gt=0
    ).select_related("batch")
    if variant_id is not None:
        rows = rows.filter(variant_id=variant_id)
    if expiring_within_days is not None:
        rows = rows.filter(batch__expiry_date__lte=today + timedelta(days=expiring_within_days))
    if expired is True:
        rows = rows.filter(batch__expiry_date__lt=today)
    elif expired is False:
        rows = rows.filter(Q(batch__expiry_date__gte=today) | Q(batch__expiry_date__isnull=True))
    rows = rows.order_by(F("batch__expiry_date").asc(nulls_last=True), "batch__batch_no")
    out = []
    for r in rows:
        batch: StockBatch = r.batch  # type: ignore[assignment]
        out.append(
            {
                "batch_id": batch.id,
                "variant_id": r.variant_id,
                "batch_no": batch.batch_no,
                "expiry_date": batch.expiry_date,
                "quantity": r.quantity_on_hand,
                "days_to_expiry": (batch.expiry_date - today).days if batch.expiry_date else None,
            }
        )
    return out


def stock_value(branch_id: UUID | None = None, variant_ids: Any = None) -> Decimal:
    """Value of the stock on hand at average cost (FR-RP-06): quantity x `avg_cost` over rows
    with stock above zero, for one branch or the whole shop."""
    rows = StockLevel.objects.filter(quantity_on_hand__gt=0)
    if branch_id is not None:
        rows = rows.filter(branch_id=branch_id)
    if variant_ids is not None:
        rows = rows.filter(variant_id__in=variant_ids)
    total = rows.aggregate(v=Sum(F("quantity_on_hand") * F("avg_cost")))["v"]
    return (total or ZERO).quantize(Decimal("0.01"))


def movements(
    branch_id: UUID | None = None,
    variant_id: UUID | None = None,
    movement_type: str | None = None,
    date_from: Any = None,
    date_to: Any = None,
) -> QuerySet[StockMovement]:
    rows = StockMovement.objects.select_related("batch")
    if branch_id is not None:
        rows = rows.filter(branch_id=branch_id)
    if variant_id is not None:
        rows = rows.filter(variant_id=variant_id)
    if movement_type:
        rows = rows.filter(movement_type=movement_type)
    if date_from is not None:
        rows = rows.filter(created_at__gte=date_from)
    if date_to is not None:
        rows = rows.filter(created_at__lt=date_to)
    return rows


def ledger_mismatches() -> list[tuple[UUID, UUID, UUID | None, Decimal, Decimal]]:
    """Rows whose cached quantity differs from the sum of their movements (M3 exit criterion:
    rebuilding `stock_levels` from `stock_movements` gives the same numbers). Empty when sound."""
    sums = {
        (r["branch_id"], r["variant_id"], r["batch_id"]): r["total"]
        for r in StockMovement.objects.values("branch_id", "variant_id", "batch_id").annotate(
            total=Sum("quantity_delta")
        )
    }
    cached = {
        (r["branch_id"], r["variant_id"], r["batch_id"]): r["quantity_on_hand"]
        for r in StockLevel.objects.values(
            "branch_id", "variant_id", "batch_id", "quantity_on_hand"
        )
    }
    out: list[tuple[UUID, UUID, UUID | None, Decimal, Decimal]] = []
    for key in sums.keys() | cached.keys():
        ledger, cache = sums.get(key, ZERO), cached.get(key, ZERO)
        if ledger != cache:
            out.append((*key, ledger, cache))
    return out


def batch_owners(batch_ids: list[UUID]) -> dict[UUID, UUID]:
    """The variant each batch belongs to (B2-05: a sale line's chosen batch must be its item's).
    Unknown batches, other shops' included (RLS), are left out."""
    return dict(StockBatch.objects.filter(id__in=batch_ids).values_list("id", "variant_id"))


@dataclass(frozen=True)
class LowStock:
    branch_id: UUID
    variant_id: UUID
    quantity: Decimal
    min_stock: Decimal


def low_stock(branch_ids: list[UUID], limit: int = 20) -> list[LowStock]:
    """Items at or below their branch threshold (FR-I-02), lowest against the threshold first,
    across the given branches (B1-07, the dashboard)."""
    rows: list[LowStock] = []
    for branch_id in branch_ids:
        thresholds = min_stocks(branch_id)
        totals = on_hand_by_variant(branch_id, list(thresholds))
        for variant_id, minimum in thresholds.items():
            quantity = totals.get(variant_id, ZERO)
            if quantity <= minimum:
                rows.append(LowStock(branch_id, variant_id, quantity, minimum))
    rows.sort(key=lambda r: (r.quantity - r.min_stock, str(r.variant_id)))
    return rows[:limit]


# ---- Stock report and reconciliation (B2-07, FR-RP-06, D-101) ---------------------------------


@dataclass(frozen=True)
class StockRow:
    variant_id: UUID
    quantity: Decimal
    avg_cost: Decimal  # weighted over the item's batches and branches, today's
    earliest_expiry: date | None  # of the batches that hold stock today


def stock_report(
    branch_ids: list[UUID], variant_ids: Any = None, as_of_end: datetime | None = None
) -> list[StockRow]:
    """Stock per item at these branches: today's, or at `as_of_end` from the ledger (the
    movements before it, rule 5). The cost is today's average either way."""
    levels = StockLevel.objects.filter(branch_id__in=branch_ids)
    if variant_ids is not None:
        levels = levels.filter(variant_id__in=variant_ids)
    cost: dict[UUID, list[Decimal]] = {}
    expiry: dict[UUID, date] = {}
    today_qty: dict[UUID, Decimal] = {}
    for level in levels.select_related("batch"):
        pair = cost.setdefault(level.variant_id, [ZERO, ZERO])
        if level.quantity_on_hand > 0:
            pair[0] += level.quantity_on_hand * level.avg_cost
            pair[1] += level.quantity_on_hand
            if level.batch is not None and level.batch.expiry_date is not None:
                known = expiry.get(level.variant_id)
                if known is None or level.batch.expiry_date < known:
                    expiry[level.variant_id] = level.batch.expiry_date
        today_qty[level.variant_id] = today_qty.get(level.variant_id, ZERO) + level.quantity_on_hand
    quantities = today_qty
    if as_of_end is not None:
        moves = StockMovement.objects.filter(branch_id__in=branch_ids, created_at__lt=as_of_end)
        if variant_ids is not None:
            moves = moves.filter(variant_id__in=variant_ids)
        quantities = dict(
            moves.values("variant_id")
            .annotate(q=Sum("quantity_delta"))
            .values_list("variant_id", "q")
        )
    rows = []
    for variant_id in sorted(set(quantities) | set(today_qty), key=str):
        value, held = cost.get(variant_id, [ZERO, ZERO])
        average = (value / held).quantize(CENT) if held > 0 else ZERO
        rows.append(
            StockRow(variant_id, quantities.get(variant_id, ZERO), average, expiry.get(variant_id))
        )
    return rows


def sale_movement_quantities(
    branch_ids: list[UUID], start: datetime, end: datetime
) -> dict[UUID, Decimal]:
    """Base quantity per variant that sales took in [start, end), less what voids put back."""
    rows = (
        StockMovement.objects.filter(
            branch_id__in=branch_ids,
            reference_type__in=("sale", "sale_void"),
            created_at__gte=start,
            created_at__lt=end,
        )
        .values("variant_id")
        .annotate(q=Sum("quantity_delta"))
        .values_list("variant_id", "q")
    )
    return {variant_id: -quantity for variant_id, quantity in rows if quantity}


def expiring(
    branch_ids: list[UUID], today: date, within_days: int, include_expired: bool = True
) -> list[dict[str, Any]]:
    """For `reports.expiry` (FR-RP-06, FR-I-03): batches with stock at these branches that expire
    within `within_days` of `today` (and those already past it unless `include_expired` is
    false), soonest first, with the stock's value at average cost."""
    rows = StockLevel.objects.filter(
        branch_id__in=branch_ids,
        batch__isnull=False,
        quantity_on_hand__gt=0,
        batch__expiry_date__lte=today + timedelta(days=within_days),
    )
    if not include_expired:
        rows = rows.filter(batch__expiry_date__gte=today)
    found = rows.order_by("batch__expiry_date", "batch__batch_no", "branch_id").values(
        "branch_id",
        "variant_id",
        "batch_id",
        "batch__batch_no",
        "batch__expiry_date",
        "quantity_on_hand",
        "avg_cost",
    )
    out = []
    for r in found:
        expiry_date = r["batch__expiry_date"]
        if expiry_date is None:  # the filter leaves none, but the type allows it
            continue
        out.append(
            {
                "branch_id": r["branch_id"],
                "variant_id": r["variant_id"],
                "batch_id": r["batch_id"],
                "batch_no": r["batch__batch_no"],
                "expiry_date": expiry_date,
                "days_to_expiry": (expiry_date - today).days,
                "quantity": r["quantity_on_hand"],
                "value": (r["quantity_on_hand"] * r["avg_cost"]).quantize(Decimal("0.01")),
            }
        )
    return out
