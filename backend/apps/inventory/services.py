"""Write operations of the inventory app. Other apps call these, never its models directly.

Every stock change goes through `post_changes`: it locks the `stock_levels` row, writes the
`stock_movements` row and updates the cached level in the caller's transaction (rule 5)."""

from dataclasses import dataclass
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from typing import Any
from uuid import UUID

from django.db import IntegrityError, connection, transaction
from django.utils import timezone

from apps.accounts.selectors import needs_approval, shop_setting
from apps.accounts.services import consume_approval, next_number
from apps.audit.services import record
from apps.catalog.selectors import (
    StockVariant,
    combo_components,
    stock_variants,
    stocked_variant_ids,
    unit_factor,
)
from apps.core.models import uuid7
from apps.inventory.models import (
    StockAdjustment,
    StockAdjustmentItem,
    StockAdjustmentReason,
    StockBatch,
    StockCount,
    StockCountItem,
    StockLevel,
    StockMovement,
)

CENT = Decimal("0.01")
QTY_STEP = Decimal("0.001")


class InvalidInput(Exception):
    """A business validation problem (`VALIDATION_ERROR`); `field` names the input."""

    def __init__(self, field: str, message: str) -> None:
        super().__init__(message)
        self.field = field


class Conflict(Exception):
    """The document is already posted or completed, or a key belongs to something else."""


class OutOfStock(Exception):
    """The shop's policy blocks negative stock (`OUT_OF_STOCK`, D-025)."""

    def __init__(self, variant_id: UUID, available: Decimal) -> None:
        super().__init__("Not enough stock.")
        self.variant_id = variant_id
        self.available = available


@dataclass(frozen=True)
class Who:
    """Who changes stock, and where the request runs (for movements and audit rows)."""

    user_id: UUID
    shop_id: UUID
    membership_id: UUID
    branch_id: UUID | None = None
    ip_address: str = ""


@dataclass(frozen=True)
class StockChange:
    """One line to post. `unit_cost` is given for stock that arrives at a known cost (opening,
    purchase); otherwise the row's average cost is used (D-048)."""

    variant_id: UUID
    quantity_delta: Decimal
    batch_id: UUID | None = None
    unit_cost: Decimal | None = None


def _audit(who: Who, action: str, entity: str, entity_id: UUID, new: Any = None) -> None:
    record(
        action,
        entity,
        entity_id,
        actor_user_id=who.user_id,
        shop_id=who.shop_id,
        branch_id=who.branch_id,
        new_data=new,
        ip_address=who.ip_address,
    )


# ---- Weighted average cost (FR-I-08, D-048) ----------------------------------------------------


def new_average(
    quantity: Decimal, average: Decimal, received: Decimal, unit_cost: Decimal
) -> Decimal:
    """Average cost after receiving stock at a cost. At zero or below, the receipt's cost
    becomes the average; otherwise the weighted average, half up to the paisa (D-048, D-088)."""
    if quantity <= 0:
        return unit_cost.quantize(CENT, rounding=ROUND_HALF_UP)
    total = quantity * average + received * unit_cost
    return (total / (quantity + received)).quantize(CENT, rounding=ROUND_HALF_UP)


def blocks_negative(policy: str, variant: StockVariant) -> bool:
    """`block` refuses stock below zero, unless the product allows it (D-025)."""
    return policy == "block" and not variant.allow_negative_stock


# ---- Posting ------------------------------------------------------------------------------------


def _locked_level(
    shop_id: UUID, branch_id: UUID, variant_id: UUID, batch_id: UUID | None
) -> tuple[StockLevel, bool]:
    """The stock row, locked until the transaction ends; created first if missing. Two first
    postings at once are settled by the unique index (one waits, then finds the row)."""
    with connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO stock_levels (id, shop_id, branch_id, variant_id, batch_id, "
            "quantity_on_hand, avg_cost, created_at, updated_at) "
            "VALUES (%s, %s, %s, %s, %s, 0, 0, now(), now()) "
            "ON CONFLICT (shop_id, branch_id, variant_id, batch_id) DO NOTHING RETURNING id",
            [uuid7(), shop_id, branch_id, variant_id, batch_id],
        )
        created = cursor.fetchone() is not None
    level = StockLevel.objects.select_for_update().get(
        branch_id=branch_id, variant_id=variant_id, batch_id=batch_id
    )
    return level, created


def post_changes(
    who: Who,
    branch_id: UUID,
    movement_type: str,
    reference_type: str,
    reference_id: UUID | None,
    changes: list[StockChange],
    *,
    check_policy: bool = True,
) -> list[StockMovement]:
    """Write one movement per change and update the cached levels, in the caller's transaction;
    the movements come back in the order of `changes`. Rows are locked in a fixed order (variant,
    then batch) so two postings cannot deadlock. With `check_policy`, a
    change that leaves a row below zero raises OutOfStock when the shop blocks it."""
    if not connection.in_atomic_block:
        raise RuntimeError("post_changes must run inside the document's transaction.")
    variants = stock_variants({c.variant_id for c in changes})
    policy = shop_setting(who.shop_id, "stock_policy")
    order = sorted(
        range(len(changes)),
        key=lambda i: (str(changes[i].variant_id), str(changes[i].batch_id or "")),
    )
    made: dict[int, StockMovement] = {}
    for index in order:
        change = changes[index]
        variant = variants.get(change.variant_id)
        if variant is None or not variant.track_stock:
            raise InvalidInput("variant_id", "This item does not keep stock.")
        if variant.needs_batch and change.batch_id is None:
            raise InvalidInput("batch_id", "This item needs a batch.")
        if not variant.needs_batch and change.batch_id is not None:
            raise InvalidInput("batch_id", "This item has no batches.")
        level, created = _locked_level(who.shop_id, branch_id, change.variant_id, change.batch_id)
        delta = change.quantity_delta
        known_cost = level.avg_cost if not created and level.avg_cost > 0 else variant.cost_price
        if delta > 0 and change.unit_cost is not None:
            unit_cost = change.unit_cost.quantize(CENT, rounding=ROUND_HALF_UP)
            level.avg_cost = new_average(level.quantity_on_hand, level.avg_cost, delta, unit_cost)
        else:
            unit_cost = known_cost
            if created or level.avg_cost == 0:
                level.avg_cost = known_cost
        after = level.quantity_on_hand + delta
        if check_policy and delta < 0 and after < 0 and blocks_negative(policy, variant):
            raise OutOfStock(change.variant_id, level.quantity_on_hand)
        level.quantity_on_hand = after
        level.save(update_fields=["quantity_on_hand", "avg_cost", "updated_at"])
        made[index] = StockMovement.objects.create(
            shop_id=who.shop_id,
            branch_id=branch_id,
            variant_id=change.variant_id,
            batch_id=change.batch_id,
            movement_type=movement_type,
            quantity_delta=delta,
            unit_cost=unit_cost,
            reference_type=reference_type,
            reference_id=reference_id,
            created_by_id=who.user_id,
        )
    return [made[i] for i in range(len(changes))]


# ---- Batches ------------------------------------------------------------------------------------


def batch_for(
    shop_id: UUID,
    variant_id: UUID,
    batch_no: str,
    expiry_date: date | None = None,
    manufactured_date: date | None = None,
    cost_price: Decimal | None = None,
) -> StockBatch:
    """The variant's batch with this number, created on first receipt. A known batch keeps its
    dates; a different expiry for the same number is refused (D-088)."""
    batch = StockBatch.objects.filter(variant_id=variant_id, batch_no=batch_no).first()
    if batch is not None:
        if expiry_date is not None and batch.expiry_date not in (None, expiry_date):
            raise InvalidInput("expiry_date", f"Batch {batch_no} has another expiry date.")
        return batch
    try:
        with transaction.atomic():
            return StockBatch.objects.create(
                shop_id=shop_id,
                variant_id=variant_id,
                batch_no=batch_no,
                expiry_date=expiry_date,
                manufactured_date=manufactured_date,
                cost_price=cost_price or 0,
            )
    except IntegrityError:
        return StockBatch.objects.get(variant_id=variant_id, batch_no=batch_no)


# ---- Opening stock (D-032) ----------------------------------------------------------------------


def post_opening(
    who: Who, branch_id: UUID, client_request_id: str, items: list[dict[str, Any]]
) -> tuple[StockAdjustment, bool]:
    """`stock.opening`: a posted `opening` adjustment holding the idempotency key. Quantities and
    costs in a pack unit are turned into base units. Returns (adjustment, created)."""
    existing = StockAdjustment.objects.filter(client_request_id=client_request_id).first()
    if existing is not None:
        if existing.adjustment_type != StockAdjustment.AdjustmentType.OPENING:
            raise Conflict("This request ID belongs to another document.")
        return existing, False
    variants = stock_variants({i["variant_id"] for i in items})
    changes = []
    for index, item in enumerate(items):
        variant = variants.get(item["variant_id"])
        if variant is None or not variant.is_active:
            raise InvalidInput(f"items[{index}].variant_id", "Item not found in this shop.")
        factor = unit_factor(variant.id, item.get("unit_id"))
        if factor is None:
            raise InvalidInput(f"items[{index}].unit_id", "The item is not sold in this unit.")
        batch_id = None
        if variant.needs_batch:
            if not item.get("batch_no"):
                raise InvalidInput(f"items[{index}].batch_no", "This item needs a batch number.")
            if variant.has_expiry and not item.get("expiry_date"):
                raise InvalidInput(f"items[{index}].expiry_date", "This item needs an expiry.")
            cost = (item["unit_cost"] / factor).quantize(CENT, rounding=ROUND_HALF_UP)
            batch_id = batch_for(
                who.shop_id,
                variant.id,
                item["batch_no"],
                item.get("expiry_date"),
                item.get("manufactured_date"),
                cost,
            ).id
        changes.append(
            StockChange(
                variant_id=variant.id,
                quantity_delta=(item["quantity"] * factor).quantize(QTY_STEP),
                batch_id=batch_id,
                unit_cost=item["unit_cost"] / factor,
            )
        )
    try:
        with transaction.atomic():
            adjustment = StockAdjustment.objects.create(
                shop_id=who.shop_id,
                branch_id=branch_id,
                adjustment_no=next_number(branch_id, "adjustment").text,
                adjustment_type=StockAdjustment.AdjustmentType.OPENING,
                client_request_id=client_request_id,
                status=StockAdjustment.Status.POSTED,
                created_by_id=who.user_id,
                posted_at=timezone.now(),
            )
    except IntegrityError:  # the same key at the same moment: the other request won
        return StockAdjustment.objects.get(client_request_id=client_request_id), False
    StockAdjustmentItem.objects.bulk_create(
        StockAdjustmentItem(
            shop_id=who.shop_id,
            adjustment=adjustment,
            variant_id=c.variant_id,
            batch_id=c.batch_id,
            quantity_delta=c.quantity_delta,
        )
        for c in changes
    )
    post_changes(
        who,
        branch_id,
        StockMovement.MovementType.OPENING,
        "stock_adjustment",
        adjustment.id,
        changes,
        check_policy=False,
    )
    _audit(who, "stock.opening", "stock_adjustment", adjustment.id, {"items": len(changes)})
    return adjustment, True


# ---- Adjustments (FR-I-04) ----------------------------------------------------------------------


def _check_lines(items: list[dict[str, Any]]) -> None:
    variants = stock_variants({i["variant_id"] for i in items})
    for index, item in enumerate(items):
        variant = variants.get(item["variant_id"])
        if variant is None or not variant.track_stock:
            raise InvalidInput(f"items[{index}].variant_id", "This item does not keep stock.")
        batch_id = item.get("batch_id")
        if variant.needs_batch and batch_id is None:
            raise InvalidInput(f"items[{index}].batch_id", "This item needs a batch.")
        if not variant.needs_batch and batch_id is not None:
            raise InvalidInput(f"items[{index}].batch_id", "This item has no batches.")
        if (
            batch_id is not None
            and not StockBatch.objects.filter(id=batch_id, variant_id=variant.id).exists()
        ):
            raise InvalidInput(f"items[{index}].batch_id", "Batch not found for this item.")


def create_adjustment(
    who: Who, branch_id: UUID, reason_id: UUID, note: str, items: list[dict[str, Any]]
) -> StockAdjustment:
    """`adjustments.create`: a numbered draft; stock changes only when it is posted."""
    if not StockAdjustmentReason.objects.filter(id=reason_id).exists():
        raise InvalidInput("reason_id", "Reason not found in this shop.")
    _check_lines(items)
    adjustment = StockAdjustment.objects.create(
        shop_id=who.shop_id,
        branch_id=branch_id,
        adjustment_no=next_number(branch_id, "adjustment").text,
        adjustment_type=StockAdjustment.AdjustmentType.ADJUSTMENT,
        reason_id=reason_id,
        note=note,
        created_by_id=who.user_id,
    )
    StockAdjustmentItem.objects.bulk_create(
        StockAdjustmentItem(
            shop_id=who.shop_id,
            adjustment=adjustment,
            variant_id=i["variant_id"],
            batch_id=i.get("batch_id"),
            quantity_delta=i["quantity_delta"],
        )
        for i in items
    )
    return adjustment


def post_adjustment(
    who: Who, adjustment: StockAdjustment, approval_id: UUID | None = None
) -> StockAdjustment:
    """`adjustments.post`: write the movements. Needs a manager's approval when the actor's role
    has `stock.adjust` marked as needing one (D-083, D-088)."""
    adjustment = StockAdjustment.objects.select_for_update().get(id=adjustment.id)
    if adjustment.status == StockAdjustment.Status.POSTED:
        raise Conflict("This adjustment is already posted.")
    if needs_approval(who.membership_id, "stock.adjust"):
        approval = consume_approval(
            approval_id,
            "stock_adjustment",
            requested_by=who.user_id,
            branch_id=adjustment.branch_id,
            entity_id=adjustment.id,
        )
        adjustment.approved_by_id = approval.approved_by_id
    changes = [
        StockChange(i.variant_id, i.quantity_delta, i.batch_id) for i in adjustment.items.all()
    ]
    post_changes(
        who,
        adjustment.branch_id,
        StockMovement.MovementType.ADJUSTMENT,
        "stock_adjustment",
        adjustment.id,
        changes,
    )
    adjustment.status = StockAdjustment.Status.POSTED
    adjustment.posted_at = timezone.now()
    adjustment.save(update_fields=["status", "posted_at", "approved_by", "updated_at"])
    _audit(
        who,
        "stock.adjustment_post",
        "stock_adjustment",
        adjustment.id,
        {"items": len(changes), "reason_id": str(adjustment.reason_id)},
    )
    return adjustment


# ---- Counts (FR-I-05) ---------------------------------------------------------------------------


def start_count(who: Who, branch_id: UUID, category_id: UUID | None = None) -> StockCount:
    """`counts.create`: snapshot what the system holds for the scope. Items without batches get
    one line (0 if never stocked); batch items get a line per batch with stock (D-088)."""
    try:
        with transaction.atomic():
            count = StockCount.objects.create(
                shop_id=who.shop_id, branch_id=branch_id, started_by_id=who.user_id
            )
    except IntegrityError:
        raise Conflict("This branch already has a count in progress.") from None
    ids: list[UUID] = list(stocked_variant_ids(category_id))
    variants = stock_variants(ids)
    levels: dict[tuple[UUID, UUID | None], Decimal] = {
        (vid, bid): qty
        for vid, bid, qty in StockLevel.objects.filter(
            branch_id=branch_id, variant_id__in=ids
        ).values_list("variant_id", "batch_id", "quantity_on_hand")
    }
    lines: list[tuple[UUID, UUID | None, Decimal]] = []
    for vid in ids:
        if variants[vid].needs_batch:
            lines += [(v, b, q) for (v, b), q in levels.items() if v == vid and b and q != 0]
        else:
            lines.append((vid, None, levels.get((vid, None), Decimal("0"))))
    StockCountItem.objects.bulk_create(
        StockCountItem(
            shop_id=who.shop_id, stock_count=count, variant_id=v, batch_id=b, system_qty=q
        )
        for v, b, q in lines
    )
    return count


def set_counted(count: StockCount, items: list[dict[str, Any]]) -> StockCount:
    """`counts.items_put`: record shelf quantities while the count is open."""
    count = StockCount.objects.select_for_update().get(id=count.id)
    if count.status != StockCount.Status.IN_PROGRESS:
        raise Conflict("This count is completed.")
    rows = {i.id: i for i in count.items.filter(id__in=[i["item_id"] for i in items])}
    for index, item in enumerate(items):
        row = rows.get(item["item_id"])
        if row is None:
            raise InvalidInput(f"items[{index}].item_id", "Not a line of this count.")
        row.counted_qty = item["counted_qty"]
    StockCountItem.objects.bulk_update(rows.values(), ["counted_qty", "updated_at"])
    return count


def complete_count(who: Who, count: StockCount, approval_id: UUID | None = None) -> StockCount:
    """`counts.complete`: one `count_correction` movement per counted line that differs from its
    snapshot (counted minus system quantity, so sales during the count still count, D-088).
    Lines left uncounted change nothing."""
    count = StockCount.objects.select_for_update().get(id=count.id)
    if count.status != StockCount.Status.IN_PROGRESS:
        raise Conflict("This count is completed.")
    if needs_approval(who.membership_id, "stock.count"):
        consume_approval(
            approval_id,
            "stock_count",
            requested_by=who.user_id,
            branch_id=count.branch_id,
            entity_id=count.id,
        )
    changes = [
        StockChange(i.variant_id, i.counted_qty - i.system_qty, i.batch_id)
        for i in count.items.all()
        if i.counted_qty is not None and i.counted_qty != i.system_qty
    ]
    if changes:
        post_changes(
            who,
            count.branch_id,
            StockMovement.MovementType.COUNT_CORRECTION,
            "stock_count",
            count.id,
            changes,
            check_policy=False,
        )
    count.status = StockCount.Status.COMPLETED
    count.completed_at = timezone.now()
    count.save(update_fields=["status", "completed_at", "updated_at"])
    _audit(who, "stock.count_complete", "stock_count", count.id, {"corrections": len(changes)})
    return count


# ---- Shop setup (D-082) -------------------------------------------------------------------------

DEFAULT_REASONS = [
    ("Damaged", "ক্ষতিগ্রস্ত"),
    ("Lost", "হারানো"),
    ("Stolen", "চুরি"),
    ("Expired", "মেয়াদোত্তীর্ণ"),
    ("Other", "অন্যান্য"),
]


def add_default_reasons(shop_id: UUID, shop_type_code: str, preset: dict[str, Any]) -> None:
    """The inventory's shop-created step (settings.SHOP_CREATED_STEPS): standard adjustment
    reasons, so loss reports mean something from day one (FR-I-04). Safe to run twice."""
    if StockAdjustmentReason.objects.filter(shop_id=shop_id).exists():
        return
    StockAdjustmentReason.objects.bulk_create(
        StockAdjustmentReason(shop_id=shop_id, name=name, name_bn=name_bn)
        for name, name_bn in DEFAULT_REASONS
    )


# ---- Sales (B1-03): the stock side of a sale and of its void (D-089) ---------------------------


@dataclass(frozen=True)
class SaleLine:
    """One sold line. `line_ref` is the caller's own key (the sale item) to match costs back;
    `base_quantity` is in base units (sale_items.base_quantity, D-039). A `batch_id` sells from
    that batch; without one, batch items are taken first-expiring-first-out."""

    line_ref: Any
    variant_id: UUID
    base_quantity: Decimal
    batch_id: UUID | None = None


@dataclass(frozen=True)
class Allocation:
    """The stock one line took: a variant (a combo's component, or the item itself), its batch,
    the quantity and the cost per base unit of that movement."""

    variant_id: UUID
    batch_id: UUID | None
    quantity: Decimal
    unit_cost: Decimal


@dataclass(frozen=True)
class LineCost:
    """Cost of one sold line for the `sale_items` snapshot (rule 7): per base unit of the sold
    variant, half up to the paisa, and the movements behind it."""

    line_ref: Any
    unit_cost: Decimal
    allocations: list[Allocation]


SALE_REF = "sale"
VOID_REF = "sale_void"


def _locked_rows(shop_id: UUID, branch_id: UUID, variant_id: UUID) -> list[StockLevel]:
    """All batch rows of a variant at a branch, locked in batch order (the order post_changes
    uses), so two sales cannot both take the same batch stock."""
    rows = list(
        StockLevel.objects.select_for_update(of=("self",))
        .filter(branch_id=branch_id, variant_id=variant_id, batch__isnull=False)
        .select_related("batch")
        .order_by("batch_id")
    )
    return sorted(
        rows,
        key=lambda r: (
            r.batch.expiry_date is None if r.batch else True,
            r.batch.expiry_date or date.max if r.batch else date.max,
            r.batch.created_at if r.batch else None,
            str(r.batch_id),
        ),
    )


def _fefo(
    rows: list[StockLevel], taken: dict[UUID, Decimal], quantity: Decimal
) -> list[tuple[UUID, Decimal]]:
    """Split `quantity` over batches first-expiring first, counting what earlier lines of the
    same sale already took. What stock cannot cover goes on the last batch used (or the first
    batch) and drives it below zero, where the shop's policy decides (D-025, D-089)."""
    parts: list[tuple[UUID, Decimal]] = []
    left = quantity
    for row in rows:
        assert row.batch_id is not None
        free = row.quantity_on_hand - taken.get(row.batch_id, Decimal("0"))
        if free <= 0 or left <= 0:
            continue
        part = min(free, left)
        parts.append((row.batch_id, part))
        taken[row.batch_id] = taken.get(row.batch_id, Decimal("0")) + part
        left -= part
    if left > 0:
        batch_id = parts[-1][0] if parts else rows[0].batch_id
        assert batch_id is not None
        if parts and parts[-1][0] == batch_id:
            parts[-1] = (batch_id, parts[-1][1] + left)
        else:
            parts.append((batch_id, left))
        taken[batch_id] = taken.get(batch_id, Decimal("0")) + left
    return parts


def post_sale(
    who: Who, branch_id: UUID, sale_id: UUID, lines: list[SaleLine]
) -> dict[Any, LineCost]:
    """Take a completed sale's stock, in the sale's transaction (FR-I-01). Combos take their
    components (FR-PR-07); batch items go first-expiring-first-out; items without stock
    (services) take nothing and cost their `cost_price`. Raises OutOfStock when the shop's
    policy blocks the sale, and Conflict if this sale already took stock."""
    if StockMovement.objects.filter(reference_type=SALE_REF, reference_id=sale_id).exists():
        raise Conflict("This sale has already taken its stock.")
    sold = stock_variants({line.variant_id for line in lines})
    combos = combo_components(v.id for v in sold.values() if v.is_combo)
    parts = stock_variants({c for items in combos.values() for c, _ in items})
    variants = {**sold, **parts}

    # What each line needs: (line index, variant, quantity, chosen batch).
    needs: list[tuple[int, UUID, Decimal, UUID | None]] = []
    for index, line in enumerate(lines):
        if line.base_quantity <= 0:
            raise InvalidInput(f"lines[{index}].base_quantity", "Must be above zero.")
        variant = variants.get(line.variant_id)
        if variant is None:
            raise InvalidInput(f"lines[{index}].variant_id", "Item not found in this shop.")
        if variant.is_combo:
            for component_id, per_combo in combos.get(variant.id, []):
                needs.append((index, component_id, line.base_quantity * per_combo, None))
        elif variant.track_stock:
            needs.append((index, variant.id, line.base_quantity, line.batch_id))

    # Lock every row this sale touches in one global order, then allocate batches.
    changes: list[StockChange] = []
    owners: list[int] = []
    taken: dict[UUID, Decimal] = {}
    for variant_id in sorted({n[1] for n in needs}, key=str):
        variant = variants[variant_id]
        if not variant.track_stock:
            raise InvalidInput("variant_id", "A combo component does not keep stock.")
        mine = [n for n in needs if n[1] == variant_id]
        if not variant.needs_batch:
            _locked_level(who.shop_id, branch_id, variant_id, None)
            for index, _, quantity, batch_id in mine:
                if batch_id is not None:
                    raise InvalidInput(f"lines[{index}].batch_id", "This item has no batches.")
                changes.append(StockChange(variant_id, -quantity))
                owners.append(index)
            continue
        rows = _locked_rows(who.shop_id, branch_id, variant_id)
        if not rows:  # never received here: there is no batch to sell from
            raise OutOfStock(variant_id, Decimal("0"))
        for index, _, quantity, batch_id in mine:
            if batch_id is not None:
                if all(r.batch_id != batch_id for r in rows):
                    raise InvalidInput(f"lines[{index}].batch_id", "No stock of this batch here.")
                split = [(batch_id, quantity)]
                taken[batch_id] = taken.get(batch_id, Decimal("0")) + quantity
            else:
                split = _fefo(rows, taken, quantity)
            for part_batch, part in split:
                changes.append(StockChange(variant_id, -part, part_batch))
                owners.append(index)

    movements = post_changes(who, branch_id, "sale", SALE_REF, sale_id, changes) if changes else []
    allocations: dict[int, list[Allocation]] = {}
    for owner, movement in zip(owners, movements, strict=True):
        allocations.setdefault(owner, []).append(
            Allocation(
                movement.variant_id,
                movement.batch_id,
                -movement.quantity_delta,
                movement.unit_cost,
            )
        )
    out: dict[Any, LineCost] = {}
    for index, line in enumerate(lines):
        took = allocations.get(index, [])
        if took:
            total = sum((a.quantity * a.unit_cost for a in took), Decimal("0"))
            cost = (total / line.base_quantity).quantize(CENT, rounding=ROUND_HALF_UP)
        else:
            cost = variants[line.variant_id].cost_price
        out[line.line_ref] = LineCost(line.line_ref, cost, took)
    return out


def reverse_sale(who: Who, branch_id: UUID, sale_id: UUID) -> list[StockMovement]:
    """Put a voided sale's stock back (rule 6): one opposite movement per movement of the sale,
    at the cost it left with, to the same batch. Never deletes; Conflict if already reversed."""
    if StockMovement.objects.filter(reference_type=VOID_REF, reference_id=sale_id).exists():
        raise Conflict("This sale's stock is already back.")
    taken = StockMovement.objects.filter(
        branch_id=branch_id, reference_type=SALE_REF, reference_id=sale_id
    ).order_by("created_at", "id")
    changes = [StockChange(m.variant_id, -m.quantity_delta, m.batch_id, m.unit_cost) for m in taken]
    if not changes:
        return []
    return post_changes(who, branch_id, "sale", VOID_REF, sale_id, changes, check_policy=False)


# ---- Customer returns (B2-09): the stock side of `returns.create` (D-096) ---------------------

RETURN_REF = "sale_return"
GOOD, DAMAGED = "good", "damaged"


@dataclass(frozen=True)
class ReturnLine:
    """One returned line. `line_ref` is the caller's key (the return item); `base_quantity` is in
    base units of the sold variant (D-039); `batch_id` is the sale line's batch when it had one;
    `condition` is `good` (back to sellable stock) or `damaged` (a loss)."""

    line_ref: Any
    variant_id: UUID
    base_quantity: Decimal
    condition: str
    batch_id: UUID | None = None


@dataclass(frozen=True)
class ReturnedLine:
    """What one line put back: per base unit of the sold variant, the cost it came back at (the
    cost it left with, half up to the paisa), and the movements behind it."""

    line_ref: Any
    unit_cost: Decimal
    allocations: list[Allocation]
    damaged: bool


def _returnable(sale_id: UUID) -> dict[UUID, list[list[Any]]]:
    """Per variant, what the sale took and is still returnable: [batch, quantity left, cost] in
    the order the sale took it, less what the sale's earlier returns put back."""
    left: dict[UUID, list[list[Any]]] = {}
    taken = StockMovement.objects.filter(reference_type=SALE_REF, reference_id=sale_id).order_by(
        "created_at", "id"
    )
    for m in taken:
        rows = left.setdefault(m.variant_id, [])
        for row in rows:
            if row[0] == m.batch_id and row[2] == m.unit_cost:
                row[1] += -m.quantity_delta
                break
        else:
            rows.append([m.batch_id, -m.quantity_delta, m.unit_cost])
    for m in StockMovement.objects.filter(reference_type=RETURN_REF, reference_id=sale_id):
        remaining = m.quantity_delta
        for row in left.get(m.variant_id, []):
            if row[0] == m.batch_id and row[2] == m.unit_cost and remaining > 0:
                used = min(row[1], remaining)
                row[1] -= used
                remaining -= used
    return left


def post_return(
    who: Who, branch_id: UUID, sale_id: UUID, lines: list[ReturnLine]
) -> tuple[dict[Any, ReturnedLine], StockAdjustment | None]:
    """Put a customer return's stock back, in the return's transaction (FR-R-01, FR-I-01).

    Every item comes back into the batch and at the cost it left the sale with; a combo brings
    back its components. Good items stay in sellable stock. Damaged items then go straight out
    again through one posted `Damaged` adjustment, so they never become sellable and their loss
    shows in the adjustments (M9 exit criterion). Return movements point at the sale
    (`reference_type = sale_return`), so a batch never gets back more than the sale took from it,
    across all the sale's returns; returns of one sale are serialized by a lock. Items without
    stock (services) bring nothing back. Call it once per return (the caller is idempotent,
    D-032). Raises InvalidInput when a line asks for more than the sale took. Returns (lines,
    the loss adjustment or None)."""
    if not connection.in_atomic_block:
        raise RuntimeError("post_return must run inside the return's transaction.")
    with connection.cursor() as cursor:  # one return of a sale at a time
        cursor.execute(
            "SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))", [f"return:{sale_id}"]
        )
    sold = stock_variants({line.variant_id for line in lines})
    combos = combo_components(v.id for v in sold.values() if v.is_combo)
    parts = stock_variants({c for items in combos.values() for c, _ in items})
    variants = {**sold, **parts}
    available = _returnable(sale_id)

    changes: list[StockChange] = []
    owners: list[int] = []
    for index, line in enumerate(lines):
        where = f"lines[{index}]"
        if line.base_quantity <= 0:
            raise InvalidInput(f"{where}.base_quantity", "Must be above zero.")
        if line.condition not in (GOOD, DAMAGED):
            raise InvalidInput(f"{where}.condition", "Use good or damaged.")
        variant = variants.get(line.variant_id)
        if variant is None:
            raise InvalidInput(f"{where}.variant_id", "Item not found in this shop.")
        wanted: list[tuple[UUID, Decimal, UUID | None]]
        if variant.is_combo:
            wanted = [(c, line.base_quantity * q, None) for c, q in combos.get(variant.id, [])]
        else:
            wanted = [(variant.id, line.base_quantity, line.batch_id)]
        for variant_id, quantity, batch_id in wanted:
            if not variants[variant_id].track_stock:
                continue
            rows = available.get(variant_id, [])
            if batch_id is not None:  # the sale line's own batch first
                rows = sorted(rows, key=lambda r: r[0] != batch_id)
            need = quantity
            for row in rows:
                if need <= 0:
                    break
                part = min(row[1], need)
                if part <= 0:
                    continue
                row[1] -= part
                need -= part
                changes.append(StockChange(variant_id, part, row[0], row[2]))
                owners.append(index)
            if need > 0:
                raise InvalidInput(f"{where}.base_quantity", "More than this sale took.")

    movements = (
        post_changes(who, branch_id, "return", RETURN_REF, sale_id, changes, check_policy=False)
        if changes
        else []
    )
    allocations: dict[int, list[Allocation]] = {}
    for owner, movement in zip(owners, movements, strict=True):
        allocations.setdefault(owner, []).append(
            Allocation(
                movement.variant_id, movement.batch_id, movement.quantity_delta, movement.unit_cost
            )
        )
    out: dict[Any, ReturnedLine] = {}
    for index, line in enumerate(lines):
        back = allocations.get(index, [])
        if back:
            total = sum((a.quantity * a.unit_cost for a in back), Decimal("0"))
            cost = (total / line.base_quantity).quantize(CENT, rounding=ROUND_HALF_UP)
        else:
            cost = variants[line.variant_id].cost_price
        out[line.line_ref] = ReturnedLine(line.line_ref, cost, back, line.condition == DAMAGED)

    damaged = [
        a
        for i, line in enumerate(lines)
        if line.condition == DAMAGED
        for a in allocations.get(i, [])
    ]
    adjustment = _damaged_loss(who, branch_id, sale_id, damaged) if damaged else None
    return out, adjustment


def _damaged_loss(
    who: Who, branch_id: UUID, sale_id: UUID, damaged: list[Allocation]
) -> StockAdjustment:
    """One posted `Damaged` adjustment that takes the damaged returned items out again."""
    reason = StockAdjustmentReason.objects.filter(name="Damaged").first()
    if reason is None:  # a shop that deleted its default reasons
        reason = StockAdjustmentReason.objects.create(
            shop_id=who.shop_id, name="Damaged", name_bn="ক্ষতিগ্রস্ত"
        )
    adjustment = StockAdjustment.objects.create(
        shop_id=who.shop_id,
        branch_id=branch_id,
        adjustment_no=next_number(branch_id, "adjustment").text,
        adjustment_type=StockAdjustment.AdjustmentType.ADJUSTMENT,
        reason=reason,
        status=StockAdjustment.Status.POSTED,
        note=f"Damaged items returned from sale {sale_id}",
        created_by_id=who.user_id,
        posted_at=timezone.now(),
    )
    StockAdjustmentItem.objects.bulk_create(
        StockAdjustmentItem(
            shop_id=who.shop_id,
            adjustment=adjustment,
            variant_id=a.variant_id,
            batch_id=a.batch_id,
            quantity_delta=-a.quantity,
        )
        for a in damaged
    )
    post_changes(
        who,
        branch_id,
        StockMovement.MovementType.ADJUSTMENT,
        "stock_adjustment",
        adjustment.id,
        [StockChange(a.variant_id, -a.quantity, a.batch_id) for a in damaged],
        check_policy=False,
    )
    _audit(who, "stock.return_damaged", "stock_adjustment", adjustment.id, {"items": len(damaged)})
    return adjustment
