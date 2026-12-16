"""Sales tables (DATA-DICTIONARY 4.1, 4.2, 4.4 to 4.7). A completed sale is never edited (rule 6):
mistakes are fixed with a void or a return. Lines snapshot name, price, cost and tax (rule 7).

`sales.customer_id` points at `customers` since B2-08 (D-093), and `sales.coupon_id` at `coupons`
since B1-11 (D-104), which also adds `sale_promotions`. Returns and `payments.sale_return_id`
come with B1-09 (D-103)."""

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils.translation import gettext_lazy as _

from apps.core.indexes import shop_index
from apps.core.models import TenantModel


def _shop_id_unique(table: str) -> models.UniqueConstraint:
    """Target of the composite "same shop" foreign keys (ER-DIAGRAM)."""
    return models.UniqueConstraint(fields=["shop", "id"], name=f"{table}_shop_id_unique")


METHOD_CODES = [
    "cash",
    "card",
    "bkash",
    "nagad",
    "rocket",
    "credit",
    "gift_card",
    "loyalty",
    "store_credit",
]


class PaymentMethod(TenantModel):
    """A way the shop takes money (FR-P-01). Card and MFS methods need a transaction ID."""

    code = models.CharField(max_length=20)
    name = models.CharField(max_length=100)
    name_bn = models.CharField(max_length=100, blank=True, default="")
    requires_reference = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = "payment_methods"
        constraints = [
            models.UniqueConstraint(fields=["shop", "code"], name="payment_methods_code_unique"),
            _shop_id_unique("payment_methods"),
            models.CheckConstraint(
                condition=Q(code__in=METHOD_CODES), name="payment_methods_code_valid"
            ),
        ]
        indexes = [shop_index("is_active", name="pay_methods_shop_active_idx")]

    def __str__(self) -> str:
        return self.name


class Sale(TenantModel):
    """One bill, held or completed (FR-S-01)."""

    class Status(models.TextChoices):
        HELD = "held", _("Held")
        COMPLETED = "completed", _("Completed")
        VOIDED = "voided", _("Voided")
        PARTIALLY_RETURNED = "partially_returned", _("Partially returned")
        RETURNED = "returned", _("Returned")

    branch = models.ForeignKey("accounts.Branch", on_delete=models.PROTECT, related_name="+")
    register = models.ForeignKey("accounts.Register", on_delete=models.PROTECT, related_name="+")
    shift = models.ForeignKey("accounts.Shift", on_delete=models.PROTECT, related_name="+")
    cashier = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )
    customer = models.ForeignKey(
        "customers.Customer",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="+",
        db_constraint=False,  # enforced by the composite "same shop" key (sales 0002)
    )
    bill_no = models.CharField(max_length=64, null=True, blank=True)  # noqa: DJ001 - set on completion
    client_request_id = models.CharField(max_length=64)
    status = models.CharField(max_length=20, choices=Status.choices)
    subtotal = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    discount_total = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    sd_total = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    tax_total = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    service_charge = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    grand_total = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    paid_total = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    change_given = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    due_amount = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    coupon = models.ForeignKey(
        "promotions.Coupon",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="+",
        db_constraint=False,  # enforced by the composite "same shop" key (sales 0007)
    )
    buyer_name = models.CharField(max_length=200, blank=True, default="")
    buyer_address = models.CharField(max_length=500, blank=True, default="")
    buyer_bin = models.CharField(max_length=30, blank=True, default="")
    print_count = models.IntegerField(default=0)
    note = models.TextField(blank=True, default="")
    sold_at = models.DateTimeField(null=True, blank=True)
    voided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    voided_at = models.DateTimeField(null=True, blank=True)
    void_reason = models.TextField(blank=True, default="")

    class Meta:
        db_table = "sales"
        constraints = [
            models.UniqueConstraint(
                fields=["shop", "client_request_id"], name="sales_shop_client_request_unique"
            ),
            models.UniqueConstraint(
                fields=["shop", "branch", "bill_no"],
                condition=Q(bill_no__isnull=False),
                name="sales_bill_no_unique",
            ),
            _shop_id_unique("sales"),
            models.CheckConstraint(
                condition=Q(
                    status__in=["held", "completed", "voided", "partially_returned", "returned"]
                ),
                name="sales_status_valid",
            ),
            # A held bill has no number and no sale time; every other one has both (D-049).
            models.CheckConstraint(
                condition=Q(status="held", bill_no__isnull=True, sold_at__isnull=True)
                | (~Q(status="held") & Q(bill_no__isnull=False, sold_at__isnull=False)),
                name="sales_held_unnumbered",
            ),
            models.CheckConstraint(
                condition=Q(
                    subtotal__gte=0,
                    discount_total__gte=0,
                    sd_total__gte=0,
                    tax_total__gte=0,
                    service_charge__gte=0,
                    grand_total__gte=0,
                    paid_total__gte=0,
                    change_given__gte=0,
                    due_amount__gte=0,
                ),
                name="sales_amounts_not_negative",
            ),
            models.CheckConstraint(
                condition=Q(status="voided", voided_at__isnull=False)
                | (~Q(status="voided") & Q(voided_at__isnull=True)),
                name="sales_void_fields",
            ),
        ]
        indexes = [
            shop_index("branch", "-sold_at", name="sales_shop_branch_sold_idx"),
            shop_index("shift", name="sales_shop_shift_idx"),
            shop_index("status", "-created_at", name="sales_shop_status_idx"),
            shop_index("customer", "-sold_at", name="sales_shop_customer_idx"),
        ]

    def __str__(self) -> str:
        return self.bill_no or f"held {self.id}"


class SaleItem(TenantModel):
    """A line of a sale, with what it was at the time of sale (rule 7, D-039)."""

    sale = models.ForeignKey(Sale, on_delete=models.PROTECT, related_name="items")
    variant = models.ForeignKey(
        "catalog.ProductVariant", on_delete=models.PROTECT, related_name="+"
    )
    batch = models.ForeignKey(
        "inventory.StockBatch", on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    line_no = models.IntegerField()
    name_snapshot = models.CharField(max_length=300)
    name_bn_snapshot = models.CharField(max_length=300, blank=True, default="")
    sku_snapshot = models.CharField(max_length=64)
    unit = models.ForeignKey("catalog.Unit", on_delete=models.PROTECT, related_name="+")
    quantity = models.DecimalField(max_digits=14, decimal_places=3)
    unit_factor = models.DecimalField(max_digits=14, decimal_places=3)
    base_quantity = models.DecimalField(max_digits=14, decimal_places=3)
    unit_price = models.DecimalField(max_digits=14, decimal_places=2)
    cost_snapshot = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    discount_amount = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    tax_type = models.CharField(max_length=10)
    sd_percent = models.DecimalField(max_digits=7, decimal_places=4, default=0)
    sd_amount = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    tax_rate_percent = models.DecimalField(max_digits=7, decimal_places=4, default=0)
    tax_amount = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    line_total = models.DecimalField(max_digits=14, decimal_places=2)
    price_overridden = models.BooleanField(default=False)

    class Meta:
        db_table = "sale_items"
        constraints = [
            models.UniqueConstraint(fields=["sale", "line_no"], name="sale_items_line_unique"),
            _shop_id_unique("sale_items"),
            models.CheckConstraint(
                condition=Q(quantity__gt=0, unit_factor__gt=0, base_quantity__gt=0),
                name="sale_items_quantity_positive",
            ),
            models.CheckConstraint(
                condition=Q(
                    unit_price__gte=0,
                    cost_snapshot__gte=0,
                    discount_amount__gte=0,
                    sd_amount__gte=0,
                    tax_amount__gte=0,
                    line_total__gte=0,
                ),
                name="sale_items_amounts_not_negative",
            ),
        ]
        indexes = [
            shop_index("sale", name="sale_items_shop_sale_idx"),
            shop_index("variant", name="sale_items_shop_variant_idx"),
        ]


class SalePromotion(TenantModel):
    """An offer taken off a sale (DATA-DICTIONARY 4.3, D-104): per line for `item` and `category`
    offers, once with no line for `bill` offers. Written with the lines; a held bill's rows are
    replaced with its lines."""

    sale = models.ForeignKey(Sale, on_delete=models.PROTECT, related_name="promotions")
    sale_item = models.ForeignKey(
        SaleItem, on_delete=models.PROTECT, null=True, blank=True, related_name="promotions"
    )
    promotion = models.ForeignKey(
        "promotions.Promotion", on_delete=models.PROTECT, related_name="+"
    )
    discount_amount = models.DecimalField(max_digits=14, decimal_places=2)

    class Meta:
        db_table = "sale_promotions"
        constraints = [
            _shop_id_unique("sale_promotions"),
            models.CheckConstraint(
                condition=Q(discount_amount__gt=0), name="sale_promotions_amount_positive"
            ),
        ]
        indexes = [
            shop_index("sale", name="sale_promos_shop_sale_idx"),
            shop_index("promotion", name="sale_promos_shop_promo_idx"),
        ]


class SaleReturn(TenantModel):
    """A customer return of some or all of a sale's lines (FR-R-01, DATA-DICTIONARY 4.6, D-103).
    Written once, in one transaction with its lines, refund, ledgers and stock; never edited."""

    class RefundType(models.TextChoices):
        CASH_BACK = "cash_back", _("Cash back")
        STORE_CREDIT = "store_credit", _("Store credit")
        EXCHANGE = "exchange", _("Exchange")

    branch = models.ForeignKey("accounts.Branch", on_delete=models.PROTECT, related_name="+")
    return_no = models.CharField(max_length=64)
    credit_note_no = models.CharField(max_length=64, null=True, blank=True)  # noqa: DJ001 - buyer BIN only
    sale = models.ForeignKey(Sale, on_delete=models.PROTECT, related_name="returns")
    shift = models.ForeignKey("accounts.Shift", on_delete=models.PROTECT, related_name="+")
    processed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    refund_type = models.CharField(max_length=15, choices=RefundType.choices)
    exchange_sale = models.ForeignKey(
        Sale, on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    refund_total = models.DecimalField(max_digits=14, decimal_places=2)
    client_request_id = models.CharField(max_length=64)
    reason = models.TextField(blank=True, default="")

    class Meta:
        db_table = "sale_returns"
        constraints = [
            models.UniqueConstraint(
                fields=["shop", "client_request_id"], name="sale_returns_client_request_unique"
            ),
            models.UniqueConstraint(
                fields=["shop", "branch", "return_no"], name="sale_returns_return_no_unique"
            ),
            models.UniqueConstraint(
                fields=["shop", "branch", "credit_note_no"],
                condition=Q(credit_note_no__isnull=False),
                name="sale_returns_credit_note_unique",
            ),
            _shop_id_unique("sale_returns"),
            models.CheckConstraint(
                condition=Q(refund_type__in=["cash_back", "store_credit", "exchange"]),
                name="sale_returns_refund_type_valid",
            ),
            models.CheckConstraint(
                condition=Q(refund_total__gte=0), name="sale_returns_refund_not_negative"
            ),
            models.CheckConstraint(
                condition=Q(exchange_sale__isnull=True) | Q(refund_type="exchange"),
                name="sale_returns_exchange_sale",
            ),
        ]
        indexes = [
            shop_index("sale", name="sale_returns_shop_sale_idx"),
            shop_index("branch", "-created_at", name="sale_returns_shop_branch_idx"),
            shop_index("shift", name="sale_returns_shop_shift_idx"),
        ]

    def __str__(self) -> str:
        return self.return_no


class SaleReturnItem(TenantModel):
    """One returned line: how much of a sale line came back, in what condition, and what it
    refunds. Amounts are shares of the sale line's recorded amounts, never re-rounded (D-026)."""

    class Condition(models.TextChoices):
        GOOD = "good", _("Good")
        DAMAGED = "damaged", _("Damaged")

    sale_return = models.ForeignKey(SaleReturn, on_delete=models.PROTECT, related_name="items")
    sale_item = models.ForeignKey(SaleItem, on_delete=models.PROTECT, related_name="+")
    variant = models.ForeignKey(
        "catalog.ProductVariant", on_delete=models.PROTECT, related_name="+"
    )
    batch = models.ForeignKey(
        "inventory.StockBatch", on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    quantity = models.DecimalField(max_digits=14, decimal_places=3)
    refund_amount = models.DecimalField(max_digits=14, decimal_places=2)
    sd_amount = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    tax_amount = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    item_condition = models.CharField(max_length=10, choices=Condition.choices)

    class Meta:
        db_table = "sale_return_items"
        constraints = [
            models.UniqueConstraint(
                fields=["sale_return", "sale_item"], name="sale_return_items_line_unique"
            ),
            _shop_id_unique("sale_return_items"),
            models.CheckConstraint(
                condition=Q(quantity__gt=0), name="sale_return_items_quantity_positive"
            ),
            models.CheckConstraint(
                condition=Q(refund_amount__gte=0, sd_amount__gte=0, tax_amount__gte=0),
                name="sale_return_items_amounts_not_negative",
            ),
            models.CheckConstraint(
                condition=Q(item_condition__in=["good", "damaged"]),
                name="sale_return_items_condition_valid",
            ),
        ]
        indexes = [
            shop_index("sale_return", name="sale_ret_items_shop_ret_idx"),
            shop_index("sale_item", name="sale_ret_items_shop_item_idx"),
        ]


class Payment(TenantModel):
    """Money in (a sale) or out (a void or a return's refund) on a shift (FR-P-02, D-042). A
    refund (out) keeps the sale it gives money back for and names its return; an exchange's
    bill paid with that refund has a cash payment in that names the same return (D-103)."""

    class Direction(models.TextChoices):
        IN = "in", _("In")
        OUT = "out", _("Out")

    class Verification(models.TextChoices):
        NONE = "none", _("Not needed")
        VERIFIED = "verified", _("Verified")
        FAILED = "failed", _("Failed")
        PENDING = "pending", _("Pending")

    branch = models.ForeignKey("accounts.Branch", on_delete=models.PROTECT, related_name="+")
    shift = models.ForeignKey("accounts.Shift", on_delete=models.PROTECT, related_name="+")
    sale = models.ForeignKey(
        Sale, on_delete=models.PROTECT, null=True, blank=True, related_name="payments"
    )
    sale_return = models.ForeignKey(
        SaleReturn, on_delete=models.PROTECT, null=True, blank=True, related_name="payments"
    )
    payment_method = models.ForeignKey(PaymentMethod, on_delete=models.PROTECT, related_name="+")
    direction = models.CharField(max_length=3, choices=Direction.choices)
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    tendered = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    transaction_ref = models.CharField(max_length=100, blank=True, default="")
    verification_status = models.CharField(max_length=10, choices=Verification.choices)
    failed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    failed_at = models.DateTimeField(null=True, blank=True)
    failure_reason = models.TextField(blank=True, default="")
    paid_at = models.DateTimeField()

    class Meta:
        db_table = "payments"
        constraints = [
            _shop_id_unique("payments"),
            models.CheckConstraint(
                condition=Q(direction__in=["in", "out"]), name="payments_direction_valid"
            ),
            models.CheckConstraint(
                condition=Q(verification_status__in=["none", "verified", "failed", "pending"]),
                name="payments_verification_valid",
            ),
            models.CheckConstraint(condition=Q(amount__gt=0), name="payments_amount_positive"),
            models.CheckConstraint(
                condition=Q(tendered__isnull=True) | Q(tendered__gte=models.F("amount")),
                name="payments_tendered_covers_amount",
            ),
            # A confirmed card or MFS payment carries its transaction ID (D-042).
            models.CheckConstraint(
                condition=~Q(verification_status="verified") | ~Q(transaction_ref=""),
                name="payments_verified_has_ref",
            ),
        ]
        indexes = [
            shop_index("shift", name="payments_shop_shift_idx"),
            shop_index("sale", name="payments_shop_sale_idx"),
            shop_index("sale_return", name="payments_shop_return_idx"),
        ]


class ExpenseCategory(TenantModel):
    """Groups expenses (rent, electricity, salary) for profit and loss (DATA-DICTIONARY 7.3)."""

    name = models.CharField(max_length=100)
    name_bn = models.CharField(max_length=100, blank=True, default="")

    class Meta:
        db_table = "expense_categories"
        constraints = [
            models.UniqueConstraint(fields=["shop", "name"], name="expense_categories_name_unique"),
            _shop_id_unique("expense_categories"),
        ]
        indexes = [shop_index("name", name="expense_cats_shop_name_idx")]

    def __str__(self) -> str:
        return self.name


class Expense(TenantModel):
    """An operating cost of a branch (FR-SH-04, DATA-DICTIONARY 7.4). Paid from the drawer it
    carries the shift and counts in the expected cash; it is never also a cash movement (D-038)."""

    branch = models.ForeignKey("accounts.Branch", on_delete=models.PROTECT, related_name="+")
    expense_category = models.ForeignKey(
        ExpenseCategory, on_delete=models.PROTECT, related_name="+"
    )
    shift = models.ForeignKey(
        "accounts.Shift", on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    payment_method = models.ForeignKey(PaymentMethod, on_delete=models.PROTECT, related_name="+")
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    expense_date = models.DateField()
    note = models.TextField(blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )

    class Meta:
        db_table = "expenses"
        constraints = [
            _shop_id_unique("expenses"),
            models.CheckConstraint(condition=Q(amount__gt=0), name="expenses_amount_positive"),
        ]
        indexes = [
            shop_index("branch", "-expense_date", name="expenses_shop_branch_idx"),
            shop_index("shift", name="expenses_shop_shift_idx"),
        ]


class ReceiptTemplate(TenantModel):
    """How receipts look, for the shop (`branch` empty) or one branch (DATA-DICTIONARY 9.3,
    FR-S-08, D-040, D-099). A branch without its own template uses the shop's."""

    branch = models.ForeignKey(
        "accounts.Branch", on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    paper_width = models.CharField(max_length=2, default="80")
    language = models.CharField(max_length=4, default="en")
    header_text = models.TextField(blank=True, default="")
    footer_text = models.TextField(blank=True, default="")
    logo_path = models.CharField(max_length=300, blank=True, default="")
    show_qr = models.BooleanField(default=True)
    layout = models.JSONField(default=dict, blank=True)

    class Meta:
        db_table = "receipt_templates"
        constraints = [
            models.UniqueConstraint(
                fields=["shop", "branch"],
                nulls_distinct=False,
                name="receipt_templates_one_per_level",
            ),
            models.CheckConstraint(
                condition=Q(paper_width__in=["58", "80"]), name="receipt_templates_width_valid"
            ),
            models.CheckConstraint(
                condition=Q(language__in=["en", "bn", "both"]),
                name="receipt_templates_language_valid",
            ),
        ]
        indexes = [shop_index("branch", name="receipt_templates_shop_idx")]
