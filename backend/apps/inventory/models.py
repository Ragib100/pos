"""Inventory tables (DATA-DICTIONARY section 3). `stock_movements` is the append-only ledger and
the source of truth; `stock_levels` is its cache, changed in the same transaction (rule 5). The
transfer tables come with their endpoints after launch (D-025, D-088)."""

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils.translation import gettext_lazy as _

from apps.core.indexes import shop_index
from apps.core.models import TenantModel


def _shop_id_unique(table: str) -> models.UniqueConstraint:
    """Target of the composite "same shop" foreign keys (ER-DIAGRAM)."""
    return models.UniqueConstraint(fields=["shop", "id"], name=f"{table}_shop_id_unique")


class StockBatch(TenantModel):
    """A batch or lot with its expiry (FR-I-03); sold first-expiring-first-out."""

    variant = models.ForeignKey(
        "catalog.ProductVariant", on_delete=models.PROTECT, related_name="+"
    )
    batch_no = models.CharField(max_length=64)
    expiry_date = models.DateField(null=True, blank=True)
    manufactured_date = models.DateField(null=True, blank=True)
    cost_price = models.DecimalField(max_digits=14, decimal_places=2, default=0)

    class Meta:
        db_table = "stock_batches"
        constraints = [
            models.UniqueConstraint(
                fields=["shop", "variant", "batch_no"], name="stock_batches_no_unique"
            ),
            _shop_id_unique("stock_batches"),
            models.CheckConstraint(
                condition=Q(cost_price__gte=0), name="stock_batches_cost_not_negative"
            ),
        ]
        indexes = [shop_index("expiry_date", name="stock_batches_shop_expiry_idx")]

    def __str__(self) -> str:
        return self.batch_no


class StockLevel(TenantModel):
    """Quantity on hand and weighted-average cost per branch, variant and batch (a cache of the
    ledger, D-048)."""

    branch = models.ForeignKey("accounts.Branch", on_delete=models.PROTECT, related_name="+")
    variant = models.ForeignKey(
        "catalog.ProductVariant", on_delete=models.PROTECT, related_name="+"
    )
    batch = models.ForeignKey(
        StockBatch, on_delete=models.PROTECT, null=True, blank=True, related_name="levels"
    )
    quantity_on_hand = models.DecimalField(max_digits=14, decimal_places=3, default=0)
    avg_cost = models.DecimalField(max_digits=14, decimal_places=2, default=0)

    class Meta:
        db_table = "stock_levels"
        constraints = [
            models.UniqueConstraint(
                fields=["shop", "branch", "variant", "batch"],
                nulls_distinct=False,
                name="stock_levels_unique",
            ),
            models.CheckConstraint(
                condition=Q(avg_cost__gte=0), name="stock_levels_avg_cost_not_negative"
            ),
        ]
        indexes = [shop_index("branch", "variant", name="stock_levels_shop_branch_idx")]


MOVEMENT_TYPES = [
    "sale",
    "return",
    "purchase",
    "purchase_return",
    "adjustment",
    "transfer_out",
    "transfer_in",
    "count_correction",
    "opening",
]


class StockMovement(TenantModel):
    """One stock change (FR-I-07). Never updated or deleted (rule 5)."""

    class MovementType(models.TextChoices):
        SALE = "sale", _("Sale")
        RETURN = "return", _("Return")
        PURCHASE = "purchase", _("Purchase")
        PURCHASE_RETURN = "purchase_return", _("Purchase return")
        ADJUSTMENT = "adjustment", _("Adjustment")
        TRANSFER_OUT = "transfer_out", _("Transfer out")
        TRANSFER_IN = "transfer_in", _("Transfer in")
        COUNT_CORRECTION = "count_correction", _("Count correction")
        OPENING = "opening", _("Opening stock")

    branch = models.ForeignKey("accounts.Branch", on_delete=models.PROTECT, related_name="+")
    variant = models.ForeignKey(
        "catalog.ProductVariant", on_delete=models.PROTECT, related_name="+"
    )
    batch = models.ForeignKey(
        StockBatch, on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    movement_type = models.CharField(max_length=20, choices=MovementType.choices)
    quantity_delta = models.DecimalField(max_digits=14, decimal_places=3)
    unit_cost = models.DecimalField(max_digits=14, decimal_places=2)
    reference_type = models.CharField(max_length=50)
    reference_id = models.UUIDField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )

    class Meta:
        db_table = "stock_movements"
        constraints = [
            models.CheckConstraint(
                condition=Q(movement_type__in=MOVEMENT_TYPES),
                name="stock_movements_type_valid",
            ),
            models.CheckConstraint(
                condition=~Q(quantity_delta=0), name="stock_movements_delta_not_zero"
            ),
            models.CheckConstraint(
                condition=Q(unit_cost__gte=0), name="stock_movements_cost_not_negative"
            ),
        ]
        indexes = [
            shop_index("variant", "-created_at", name="stock_moves_shop_variant_idx"),
            shop_index("branch", "-created_at", name="stock_moves_shop_branch_idx"),
            shop_index("reference_type", "reference_id", name="stock_moves_shop_ref_idx"),
        ]


class StockAdjustmentReason(TenantModel):
    name = models.CharField(max_length=100)
    name_bn = models.CharField(max_length=100, blank=True, default="")

    class Meta:
        db_table = "stock_adjustment_reasons"
        constraints = [_shop_id_unique("stock_adjustment_reasons")]
        indexes = [shop_index("name", name="adjustment_reasons_shop_idx")]

    def __str__(self) -> str:
        return self.name


class StockAdjustment(TenantModel):
    """A manual correction (draft, then posted) or opening stock (posted at once, D-032)."""

    class AdjustmentType(models.TextChoices):
        ADJUSTMENT = "adjustment", _("Adjustment")
        OPENING = "opening", _("Opening stock")

    class Status(models.TextChoices):
        DRAFT = "draft", _("Draft")
        POSTED = "posted", _("Posted")

    branch = models.ForeignKey("accounts.Branch", on_delete=models.PROTECT, related_name="+")
    adjustment_no = models.CharField(max_length=40)
    adjustment_type = models.CharField(max_length=10, choices=AdjustmentType.choices)
    client_request_id = models.CharField(max_length=64, null=True, blank=True)  # noqa: DJ001
    reason = models.ForeignKey(
        StockAdjustmentReason, on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DRAFT)
    note = models.TextField(blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    posted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "stock_adjustments"
        constraints = [
            models.UniqueConstraint(
                fields=["shop", "adjustment_no"], name="stock_adjustments_no_unique"
            ),
            models.UniqueConstraint(
                fields=["shop", "client_request_id"],
                condition=Q(client_request_id__isnull=False),
                name="stock_adjustments_client_request_unique",
            ),
            _shop_id_unique("stock_adjustments"),
            models.CheckConstraint(
                condition=Q(adjustment_type__in=["adjustment", "opening"]),
                name="stock_adjustments_type_valid",
            ),
            models.CheckConstraint(
                condition=Q(status__in=["draft", "posted"]), name="stock_adjustments_status_valid"
            ),
            models.CheckConstraint(
                condition=Q(adjustment_type="opening") | Q(reason__isnull=False),
                name="stock_adjustments_reason_needed",
            ),
        ]
        indexes = [shop_index("branch", "-created_at", name="stock_adjustments_shop_idx")]


class StockAdjustmentItem(TenantModel):
    adjustment = models.ForeignKey(StockAdjustment, on_delete=models.CASCADE, related_name="items")
    variant = models.ForeignKey(
        "catalog.ProductVariant", on_delete=models.PROTECT, related_name="+"
    )
    batch = models.ForeignKey(
        StockBatch, on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    quantity_delta = models.DecimalField(max_digits=14, decimal_places=3)

    class Meta:
        db_table = "stock_adjustment_items"
        constraints = [
            models.CheckConstraint(
                condition=~Q(quantity_delta=0), name="stock_adjustment_items_delta_not_zero"
            ),
        ]
        indexes = [shop_index("adjustment", name="adjustment_items_shop_idx")]


class StockCount(TenantModel):
    """A stock take (FR-I-05): snapshot, count, then correct the differences."""

    class Status(models.TextChoices):
        IN_PROGRESS = "in_progress", _("In progress")
        COMPLETED = "completed", _("Completed")

    branch = models.ForeignKey("accounts.Branch", on_delete=models.PROTECT, related_name="+")
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.IN_PROGRESS)
    started_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )
    started_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "stock_counts"
        constraints = [
            _shop_id_unique("stock_counts"),
            # Two open counts of one branch would correct the same stock twice (D-088).
            models.UniqueConstraint(
                fields=["shop", "branch"],
                condition=Q(status="in_progress"),
                name="stock_counts_one_open_per_branch",
            ),
            models.CheckConstraint(
                condition=Q(status__in=["in_progress", "completed"]),
                name="stock_counts_status_valid",
            ),
        ]
        indexes = [shop_index("branch", "-started_at", name="stock_counts_shop_idx")]


class StockCountItem(TenantModel):
    stock_count = models.ForeignKey(StockCount, on_delete=models.CASCADE, related_name="items")
    variant = models.ForeignKey(
        "catalog.ProductVariant", on_delete=models.PROTECT, related_name="+"
    )
    batch = models.ForeignKey(
        StockBatch, on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    system_qty = models.DecimalField(max_digits=14, decimal_places=3)
    counted_qty = models.DecimalField(max_digits=14, decimal_places=3, null=True, blank=True)

    class Meta:
        db_table = "stock_count_items"
        constraints = [
            models.UniqueConstraint(
                fields=["shop", "stock_count", "variant", "batch"],
                nulls_distinct=False,
                name="stock_count_items_unique",
            ),
            models.CheckConstraint(
                condition=Q(counted_qty__isnull=True) | Q(counted_qty__gte=0),
                name="stock_count_items_counted_not_negative",
            ),
        ]
        indexes = [shop_index("stock_count", name="count_items_shop_idx")]
