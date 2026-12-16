"""Customer tables (DATA-DICTIONARY section 5, B2-08). `customer_ledger`, `loyalty_transactions`
and `gift_card_transactions` are append-only ledgers (rule 5); the cached balances on `customers`
and `gift_cards` change in the same transaction as their ledger row. Their `sale_return_id`
columns name the return behind an entry (B1-09, D-039, D-103)."""

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils.translation import gettext_lazy as _

from apps.core.indexes import shop_index
from apps.core.models import TenantModel


def _shop_id_unique(table: str) -> models.UniqueConstraint:
    """Target of the composite "same shop" foreign keys (ER-DIAGRAM)."""
    return models.UniqueConstraint(fields=["shop", "id"], name=f"{table}_shop_id_unique")


class Customer(TenantModel):
    """A customer of the shop, shared by all its branches (FR-C-01)."""

    class Status(models.TextChoices):
        ACTIVE = "active", _("Active")
        INACTIVE = "inactive", _("Inactive")
        DELETED = "deleted", _("Deleted")

    customer_group = models.ForeignKey(
        "catalog.CustomerGroup", on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    name = models.CharField(max_length=200)
    phone = models.CharField(max_length=20, blank=True, default="")
    email = models.CharField(max_length=254, blank=True, default="")
    address = models.CharField(max_length=500, blank=True, default="")
    birthday = models.DateField(null=True, blank=True)
    credit_limit = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    due_balance = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    store_credit_balance = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    loyalty_points = models.IntegerField(default=0)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)

    class Meta:
        db_table = "customers"
        constraints = [
            models.UniqueConstraint(
                fields=["shop", "phone"], condition=~Q(phone=""), name="customers_phone_unique"
            ),
            _shop_id_unique("customers"),
            models.CheckConstraint(
                condition=Q(status__in=["active", "inactive", "deleted"]),
                name="customers_status_valid",
            ),
            # Only an anonymized customer has no phone (D-054).
            models.CheckConstraint(
                condition=Q(status="deleted") | ~Q(phone=""), name="customers_phone_required"
            ),
            models.CheckConstraint(
                condition=Q(credit_limit__gte=0, store_credit_balance__gte=0),
                name="customers_amounts_not_negative",
            ),
        ]
        indexes = [
            shop_index("name", name="customers_shop_name_idx"),
            shop_index("customer_group", name="customers_shop_group_idx"),
        ]

    def __str__(self) -> str:
        return self.name


class DueCollection(TenantModel):
    """A customer paying off their due at the counter (FR-P-06). Created by B1-08."""

    branch = models.ForeignKey("accounts.Branch", on_delete=models.PROTECT, related_name="+")
    shift = models.ForeignKey("accounts.Shift", on_delete=models.PROTECT, related_name="+")
    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name="+")
    payment_method = models.ForeignKey(
        "sales.PaymentMethod", on_delete=models.PROTECT, related_name="+"
    )
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    transaction_ref = models.CharField(max_length=100, blank=True, default="")
    client_request_id = models.CharField(max_length=64)
    received_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )
    received_at = models.DateTimeField()

    class Meta:
        db_table = "due_collections"
        constraints = [
            models.UniqueConstraint(
                fields=["shop", "client_request_id"], name="due_collections_request_unique"
            ),
            _shop_id_unique("due_collections"),
            models.CheckConstraint(
                condition=Q(amount__gt=0), name="due_collections_amount_positive"
            ),
        ]
        indexes = [
            shop_index("customer", "-received_at", name="due_coll_shop_customer_idx"),
            shop_index("shift", name="due_coll_shop_shift_idx"),
        ]


class CustomerLedger(TenantModel):
    """One change to what a customer owes (`due`) or holds (`store_credit`) (D-039). Never
    updated or deleted (rule 5)."""

    class BalanceType(models.TextChoices):
        DUE = "due", _("Due")
        STORE_CREDIT = "store_credit", _("Store credit")

    class EntryType(models.TextChoices):
        CREDIT_SALE = "credit_sale", _("Credit sale")
        DUE_PAYMENT = "due_payment", _("Due payment")
        RETURN_CREDIT = "return_credit", _("Return credit")
        ADJUSTMENT = "adjustment", _("Adjustment")
        STORE_CREDIT_USED = "store_credit_used", _("Store credit used")
        FAILED_PAYMENT = "failed_payment", _("Failed payment")

    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name="+")
    balance_type = models.CharField(max_length=15, choices=BalanceType.choices)
    entry_type = models.CharField(max_length=20, choices=EntryType.choices)
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    balance_after = models.DecimalField(max_digits=14, decimal_places=2)
    sale = models.ForeignKey(
        "sales.Sale", on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    sale_return = models.ForeignKey(
        "sales.SaleReturn", on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    due_collection = models.ForeignKey(
        DueCollection, on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    note = models.CharField(max_length=500, blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )

    class Meta:
        db_table = "customer_ledger"
        constraints = [
            models.CheckConstraint(
                condition=Q(balance_type__in=["due", "store_credit"]),
                name="customer_ledger_balance_type_valid",
            ),
            models.CheckConstraint(
                condition=Q(
                    entry_type__in=[
                        "credit_sale",
                        "due_payment",
                        "return_credit",
                        "adjustment",
                        "store_credit_used",
                        "failed_payment",
                    ]
                ),
                name="customer_ledger_entry_type_valid",
            ),
            models.CheckConstraint(condition=~Q(amount=0), name="customer_ledger_amount_not_zero"),
        ]
        indexes = [shop_index("customer", "-created_at", name="cust_ledger_shop_customer_idx")]


class LoyaltyTransaction(TenantModel):
    """Points earned, redeemed or adjusted (D-050). Never updated or deleted (rule 5)."""

    class EntryType(models.TextChoices):
        EARN = "earn", _("Earn")
        REDEEM = "redeem", _("Redeem")
        ADJUST = "adjust", _("Adjust")
        EXPIRE = "expire", _("Expire")

    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name="+")
    sale = models.ForeignKey(
        "sales.Sale", on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    sale_return = models.ForeignKey(
        "sales.SaleReturn", on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    entry_type = models.CharField(max_length=10, choices=EntryType.choices)
    points_delta = models.IntegerField()
    balance_after = models.IntegerField()
    note = models.CharField(max_length=500, blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )

    class Meta:
        db_table = "loyalty_transactions"
        constraints = [
            models.CheckConstraint(
                condition=Q(entry_type__in=["earn", "redeem", "adjust", "expire"]),
                name="loyalty_transactions_type_valid",
            ),
            models.CheckConstraint(
                condition=~Q(points_delta=0), name="loyalty_transactions_delta_not_zero"
            ),
        ]
        indexes = [shop_index("customer", "-created_at", name="loyalty_shop_customer_idx")]


class GiftCard(TenantModel):
    """A prepaid card, spent as a payment (FR-P-05)."""

    class Status(models.TextChoices):
        ACTIVE = "active", _("Active")
        USED = "used", _("Used")
        EXPIRED = "expired", _("Expired")
        CANCELLED = "cancelled", _("Cancelled")

    code = models.CharField(max_length=32)
    customer = models.ForeignKey(
        Customer, on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    initial_value = models.DecimalField(max_digits=14, decimal_places=2)
    balance = models.DecimalField(max_digits=14, decimal_places=2)
    expires_at = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )

    class Meta:
        db_table = "gift_cards"
        constraints = [
            models.UniqueConstraint(fields=["shop", "code"], name="gift_cards_code_unique"),
            _shop_id_unique("gift_cards"),
            models.CheckConstraint(
                condition=Q(status__in=["active", "used", "expired", "cancelled"]),
                name="gift_cards_status_valid",
            ),
            models.CheckConstraint(
                condition=Q(initial_value__gt=0, balance__gte=0)
                & Q(balance__lte=models.F("initial_value")),
                name="gift_cards_balance_valid",
            ),
        ]
        indexes = [shop_index("customer", name="gift_cards_shop_customer_idx")]

    def __str__(self) -> str:
        return self.code


class GiftCardTransaction(TenantModel):
    """Issue, redemption or refund of a gift card (D-039). Never updated or deleted (rule 5)."""

    class EntryType(models.TextChoices):
        ISSUE = "issue", _("Issue")
        REDEEM = "redeem", _("Redeem")
        REFUND = "refund", _("Refund")

    gift_card = models.ForeignKey(GiftCard, on_delete=models.PROTECT, related_name="transactions")
    sale = models.ForeignKey(
        "sales.Sale", on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    sale_return = models.ForeignKey(
        "sales.SaleReturn", on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    entry_type = models.CharField(max_length=10, choices=EntryType.choices)
    amount_delta = models.DecimalField(max_digits=14, decimal_places=2)
    balance_after = models.DecimalField(max_digits=14, decimal_places=2)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )

    class Meta:
        db_table = "gift_card_transactions"
        constraints = [
            models.CheckConstraint(
                condition=Q(entry_type__in=["issue", "redeem", "refund"]),
                name="gift_card_txns_type_valid",
            ),
            models.CheckConstraint(
                condition=~Q(amount_delta=0), name="gift_card_txns_delta_not_zero"
            ),
        ]
        indexes = [shop_index("gift_card", "-created_at", name="gift_txns_shop_card_idx")]
