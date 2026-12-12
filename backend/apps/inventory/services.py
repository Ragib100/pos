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
from apps.catalog.selectors import StockVariant, stock_variants, stocked_variant_ids, unit_factor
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
    """Write one movement per change and update the cached levels, in the caller's transaction.
    Rows are locked in a fixed order so two postings cannot deadlock. With `check_policy`, a
    change that leaves a row below zero raises OutOfStock when the shop blocks it."""
    if not connection.in_atomic_block:
        raise RuntimeError("post_changes must run inside the document's transaction.")
    variants = stock_variants({c.variant_id for c in changes})
    policy = shop_setting(who.shop_id, "stock_policy")
    ordered = sorted(changes, key=lambda c: (str(c.variant_id), str(c.batch_id or "")))
    movements = []
    for change in ordered:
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
        movements.append(
            StockMovement.objects.create(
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
        )
    return movements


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
