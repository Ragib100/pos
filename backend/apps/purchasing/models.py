"""Purchasing tables (DATA-DICTIONARY section 6, B2-10). A goods receipt and a purchase return
are posted when created and never edited (rule 6 by analogy, D-094); `supplier_ledger` is an
append-only ledger whose running total is cached in `suppliers.payable_balance` (rule 5)."""

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils.translation import gettext_lazy as _

from apps.core.indexes import shop_index
from apps.core.models import TenantModel


def _shop_id_unique(table: str) -> models.UniqueConstraint:
    """Target of the composite "same shop" foreign keys (ER-DIAGRAM)."""
    return models.UniqueConstraint(fields=["shop", "id"], name=f"{table}_shop_id_unique")


class Supplier(TenantModel):
    """A vendor, shared by all branches (FR-PU-01)."""

    class Status(models.TextChoices):
        ACTIVE = "active", _("Active")
        INACTIVE = "inactive", _("Inactive")

    name = models.CharField(max_length=200)
    contact_person = models.CharField(max_length=200, blank=True, default="")
    phone = models.CharField(max_length=20, blank=True, default="")
    email = models.CharField(max_length=254, blank=True, default="")
    address = models.CharField(max_length=500, blank=True, default="")
    bin_number = models.CharField(max_length=30, blank=True, default="")
    payable_balance = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)

    class Meta:
        db_table = "suppliers"
        constraints = [
            _shop_id_unique("suppliers"),
            models.CheckConstraint(
                condition=Q(status__in=["active", "inactive"]), name="suppliers_status_valid"
            ),
        ]
        indexes = [shop_index("name", name="suppliers_shop_name_idx")]

    def __str__(self) -> str:
        return self.name


class PurchaseOrder(TenantModel):
    """An order to a supplier, received in one or more goods receipts (FR-PU-02, FR-PU-03)."""

    class Status(models.TextChoices):
        DRAFT = "draft", _("Draft")
        SENT = "sent", _("Sent")
        PARTIALLY_RECEIVED = "partially_received", _("Partially received")
        RECEIVED = "received", _("Received")
        CANCELLED = "cancelled", _("Cancelled")

    branch = models.ForeignKey("accounts.Branch", on_delete=models.PROTECT, related_name="+")
    supplier = models.ForeignKey(Supplier, on_delete=models.PROTECT, related_name="+")
    po_no = models.CharField(max_length=64)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.DRAFT)
    order_date = models.DateField()
    expected_date = models.DateField(null=True, blank=True)
    total = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    note = models.TextField(blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )

    class Meta:
        db_table = "purchase_orders"
        constraints = [
            models.UniqueConstraint(fields=["shop", "po_no"], name="purchase_orders_no_unique"),
            _shop_id_unique("purchase_orders"),
            models.CheckConstraint(
                condition=Q(
                    status__in=["draft", "sent", "partially_received", "received", "cancelled"]
                ),
                name="purchase_orders_status_valid",
            ),
        ]
        indexes = [
            shop_index("supplier", "-order_date", name="po_shop_supplier_idx"),
            shop_index("branch", "-created_at", name="po_shop_branch_idx"),
        ]


class PurchaseOrderItem(TenantModel):
    purchase_order = models.ForeignKey(
        PurchaseOrder, on_delete=models.CASCADE, related_name="items"
    )
    variant = models.ForeignKey(
        "catalog.ProductVariant", on_delete=models.PROTECT, related_name="+"
    )
    unit = models.ForeignKey("catalog.Unit", on_delete=models.PROTECT, related_name="+")
    line_no = models.IntegerField()
    qty_ordered = models.DecimalField(max_digits=14, decimal_places=3)
    qty_received = models.DecimalField(max_digits=14, decimal_places=3, default=0)
    unit_cost = models.DecimalField(max_digits=14, decimal_places=2)

    class Meta:
        db_table = "purchase_order_items"
        constraints = [
            _shop_id_unique("purchase_order_items"),
            models.UniqueConstraint(
                fields=["purchase_order", "line_no"], name="po_items_line_unique"
            ),
            models.CheckConstraint(
                condition=Q(qty_ordered__gt=0, qty_received__gte=0, unit_cost__gte=0),
                name="po_items_amounts_valid",
            ),
        ]
        indexes = [shop_index("purchase_order", name="po_items_shop_po_idx")]


class GoodsReceipt(TenantModel):
    """Goods received, posted on create: stock, average cost and the supplier ledger move in one
    transaction (FR-PU-03, FR-PU-06, D-032)."""

    branch = models.ForeignKey("accounts.Branch", on_delete=models.PROTECT, related_name="+")
    supplier = models.ForeignKey(Supplier, on_delete=models.PROTECT, related_name="+")
    purchase_order = models.ForeignKey(
        PurchaseOrder, on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    receipt_no = models.CharField(max_length=64)
    client_request_id = models.CharField(max_length=64)
    supplier_invoice_no = models.CharField(max_length=64, blank=True, default="")
    subtotal = models.DecimalField(max_digits=14, decimal_places=2)
    discount_total = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    sd_total = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    vat_total = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    total = models.DecimalField(max_digits=14, decimal_places=2)
    received_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )
    received_at = models.DateTimeField()

    class Meta:
        db_table = "goods_receipts"
        constraints = [
            models.UniqueConstraint(fields=["shop", "receipt_no"], name="goods_receipts_no_unique"),
            models.UniqueConstraint(
                fields=["shop", "client_request_id"], name="goods_receipts_request_unique"
            ),
            _shop_id_unique("goods_receipts"),
            models.CheckConstraint(
                condition=Q(
                    subtotal__gte=0, discount_total__gte=0, sd_total__gte=0, vat_total__gte=0
                )
                & Q(discount_total__lte=models.F("subtotal")),
                name="goods_receipts_amounts_valid",
            ),
        ]
        indexes = [
            shop_index("supplier", "-received_at", name="gr_shop_supplier_idx"),
            shop_index("branch", "-received_at", name="gr_shop_branch_idx"),
            shop_index("purchase_order", name="gr_shop_po_idx"),
        ]


class GoodsReceiptItem(TenantModel):
    goods_receipt = models.ForeignKey(GoodsReceipt, on_delete=models.PROTECT, related_name="items")
    purchase_order_item = models.ForeignKey(
        PurchaseOrderItem, on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    variant = models.ForeignKey(
        "catalog.ProductVariant", on_delete=models.PROTECT, related_name="+"
    )
    unit = models.ForeignKey("catalog.Unit", on_delete=models.PROTECT, related_name="+")
    batch = models.ForeignKey(
        "inventory.StockBatch", on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    line_no = models.IntegerField()
    batch_no = models.CharField(max_length=64, blank=True, default="")
    expiry_date = models.DateField(null=True, blank=True)
    quantity = models.DecimalField(max_digits=14, decimal_places=3)
    unit_factor = models.DecimalField(max_digits=14, decimal_places=3)
    base_quantity = models.DecimalField(max_digits=14, decimal_places=3)
    unit_cost = models.DecimalField(max_digits=14, decimal_places=2)
    line_total = models.DecimalField(max_digits=14, decimal_places=2)
    landed_unit_cost = models.DecimalField(max_digits=14, decimal_places=4)

    class Meta:
        db_table = "goods_receipt_items"
        constraints = [
            _shop_id_unique("goods_receipt_items"),
            models.UniqueConstraint(
                fields=["goods_receipt", "line_no"], name="gr_items_line_unique"
            ),
            models.CheckConstraint(
                condition=Q(quantity__gt=0, unit_factor__gt=0, base_quantity__gt=0)
                & Q(unit_cost__gte=0, line_total__gte=0, landed_unit_cost__gte=0),
                name="gr_items_amounts_valid",
            ),
        ]
        indexes = [
            shop_index("goods_receipt", name="gr_items_shop_gr_idx"),
            shop_index("variant", name="gr_items_shop_variant_idx"),
        ]


class PurchaseReturn(TenantModel):
    """Goods sent back to a supplier, posted on create (FR-PU-04)."""

    branch = models.ForeignKey("accounts.Branch", on_delete=models.PROTECT, related_name="+")
    supplier = models.ForeignKey(Supplier, on_delete=models.PROTECT, related_name="+")
    goods_receipt = models.ForeignKey(
        GoodsReceipt, on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    return_no = models.CharField(max_length=64)
    total = models.DecimalField(max_digits=14, decimal_places=2)
    reason = models.TextField(blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )

    class Meta:
        db_table = "purchase_returns"
        constraints = [
            models.UniqueConstraint(
                fields=["shop", "return_no"], name="purchase_returns_no_unique"
            ),
            _shop_id_unique("purchase_returns"),
            models.CheckConstraint(condition=Q(total__gte=0), name="purchase_returns_total_valid"),
        ]
        indexes = [shop_index("supplier", "-created_at", name="pr_shop_supplier_idx")]


class PurchaseReturnItem(TenantModel):
    purchase_return = models.ForeignKey(
        PurchaseReturn, on_delete=models.PROTECT, related_name="items"
    )
    variant = models.ForeignKey(
        "catalog.ProductVariant", on_delete=models.PROTECT, related_name="+"
    )
    batch = models.ForeignKey(
        "inventory.StockBatch", on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    line_no = models.IntegerField()
    quantity = models.DecimalField(max_digits=14, decimal_places=3)
    unit_cost = models.DecimalField(max_digits=14, decimal_places=2)

    class Meta:
        db_table = "purchase_return_items"
        constraints = [
            _shop_id_unique("purchase_return_items"),
            models.CheckConstraint(
                condition=Q(quantity__gt=0, unit_cost__gte=0), name="pr_items_amounts_valid"
            ),
        ]
        indexes = [shop_index("purchase_return", name="pr_items_shop_pr_idx")]


class SupplierPayment(TenantModel):
    """A payment to a supplier (FR-PU-05). Created by B1-10; from the drawer it is tied to the
    open shift (D-038)."""

    supplier = models.ForeignKey(Supplier, on_delete=models.PROTECT, related_name="+")
    branch = models.ForeignKey("accounts.Branch", on_delete=models.PROTECT, related_name="+")
    shift = models.ForeignKey(
        "accounts.Shift", on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    payment_method = models.ForeignKey(
        "sales.PaymentMethod", on_delete=models.PROTECT, related_name="+"
    )
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    reference = models.CharField(max_length=100, blank=True, default="")
    client_request_id = models.CharField(max_length=64)
    paid_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )
    paid_at = models.DateTimeField()

    class Meta:
        db_table = "supplier_payments"
        constraints = [
            models.UniqueConstraint(
                fields=["shop", "client_request_id"], name="supplier_payments_request_unique"
            ),
            _shop_id_unique("supplier_payments"),
            models.CheckConstraint(
                condition=Q(amount__gt=0), name="supplier_payments_amount_positive"
            ),
        ]
        indexes = [
            shop_index("supplier", "-paid_at", name="sp_shop_supplier_idx"),
            shop_index("shift", name="sp_shop_shift_idx"),
        ]


class SupplierLedger(TenantModel):
    """What the shop owes a supplier: receipts add, returns and payments reduce. Never updated or
    deleted (rule 5)."""

    class EntryType(models.TextChoices):
        RECEIPT = "receipt", _("Receipt")
        RETURN = "return", _("Return")
        PAYMENT = "payment", _("Payment")
        ADJUSTMENT = "adjustment", _("Adjustment")

    supplier = models.ForeignKey(Supplier, on_delete=models.PROTECT, related_name="+")
    entry_type = models.CharField(max_length=12, choices=EntryType.choices)
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    balance_after = models.DecimalField(max_digits=14, decimal_places=2)
    goods_receipt = models.ForeignKey(
        GoodsReceipt, on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    supplier_payment = models.ForeignKey(
        SupplierPayment, on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    purchase_return = models.ForeignKey(
        PurchaseReturn, on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )

    class Meta:
        db_table = "supplier_ledger"
        constraints = [
            models.CheckConstraint(
                condition=Q(entry_type__in=["receipt", "return", "payment", "adjustment"]),
                name="supplier_ledger_type_valid",
            ),
            models.CheckConstraint(condition=~Q(amount=0), name="supplier_ledger_amount_not_zero"),
        ]
        indexes = [shop_index("supplier", "-created_at", name="sup_ledger_shop_supplier_idx")]
