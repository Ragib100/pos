"""Promotion and coupon tables (DATA-DICTIONARY section 8, B1-11, D-104). `coupon_redemptions` is
append-only (rule 5): a coupon's `used_count` changes in the same transaction as its redemption
row. `sale_promotions`, the offers taken off a sale, belongs to `sales` (D-034)."""

from django.db import models
from django.db.models import Q
from django.utils.translation import gettext_lazy as _

from apps.core.indexes import shop_index
from apps.core.models import TenantModel


def _shop_id_unique(table: str) -> models.UniqueConstraint:
    """Target of the composite "same shop" foreign keys (ER-DIAGRAM)."""
    return models.UniqueConstraint(fields=["shop", "id"], name=f"{table}_shop_id_unique")


class Status(models.TextChoices):
    ACTIVE = "active", _("Active")
    INACTIVE = "inactive", _("Inactive")


class Promotion(TenantModel):
    """An offer (FR-PR). Applied automatically at the counter, or only with one of its coupons
    when it has any (D-104)."""

    class PromoType(models.TextChoices):
        PERCENT = "percent", _("Percent off")
        FIXED = "fixed", _("Amount off")
        BOGO = "bogo", _("Buy X get Y")
        MIN_PURCHASE = "min_purchase", _("Minimum purchase")

    class Scope(models.TextChoices):
        ITEM = "item", _("Items")
        CATEGORY = "category", _("Categories")
        BILL = "bill", _("Whole bill")

    name = models.CharField(max_length=200)
    promo_type = models.CharField(max_length=20, choices=PromoType.choices)
    scope = models.CharField(max_length=10, choices=Scope.choices)
    config = models.JSONField(default=dict)
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField(null=True, blank=True)
    schedule = models.JSONField(null=True, blank=True)
    priority = models.IntegerField(default=0)
    is_stackable = models.BooleanField(default=False)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)

    class Meta:
        db_table = "promotions"
        constraints = [
            _shop_id_unique("promotions"),
            models.CheckConstraint(
                condition=Q(promo_type__in=["percent", "fixed", "bogo", "min_purchase"]),
                name="promotions_type_valid",
            ),
            models.CheckConstraint(
                condition=Q(scope__in=["item", "category", "bill"]), name="promotions_scope_valid"
            ),
            models.CheckConstraint(
                condition=Q(status__in=["active", "inactive"]), name="promotions_status_valid"
            ),
            models.CheckConstraint(
                condition=Q(ends_at__isnull=True) | Q(ends_at__gt=models.F("starts_at")),
                name="promotions_ends_after_start",
            ),
            models.CheckConstraint(
                condition=Q(priority__gte=0), name="promotions_priority_not_negative"
            ),
        ]
        indexes = [
            shop_index("status", "priority", name="promotions_shop_status_idx"),
            shop_index("-created_at", name="promotions_shop_created_idx"),
        ]

    def __str__(self) -> str:
        return self.name


class PromotionTarget(TenantModel):
    """What an offer applies to: a variant (scope `item`) or a category and its subcategories
    (scope `category`), optionally only at one branch. A `bill` offer's targets name branches
    only (D-104)."""

    promotion = models.ForeignKey(Promotion, on_delete=models.CASCADE, related_name="targets")
    variant = models.ForeignKey(
        "catalog.ProductVariant",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="+",
    )
    category = models.ForeignKey(
        "catalog.Category", on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    branch = models.ForeignKey(
        "accounts.Branch", on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )

    class Meta:
        db_table = "promotion_targets"
        constraints = [
            _shop_id_unique("promotion_targets"),
            models.CheckConstraint(
                condition=Q(variant__isnull=True) | Q(category__isnull=True),
                name="promotion_targets_one_kind",
            ),
        ]
        indexes = [shop_index("promotion", name="promo_targets_shop_promo_idx")]


class Coupon(TenantModel):
    """A code that unlocks a promotion, with its limits (FR-PR). Codes are stored upper-case."""

    promotion = models.ForeignKey(Promotion, on_delete=models.PROTECT, related_name="coupons")
    code = models.CharField(max_length=50)
    usage_limit = models.IntegerField(null=True, blank=True)
    per_customer_limit = models.IntegerField(null=True, blank=True)
    used_count = models.IntegerField(default=0)
    valid_from = models.DateTimeField(null=True, blank=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)

    class Meta:
        db_table = "coupons"
        constraints = [
            models.UniqueConstraint(fields=["shop", "code"], name="coupons_code_unique"),
            _shop_id_unique("coupons"),
            models.CheckConstraint(
                condition=Q(status__in=["active", "inactive"]), name="coupons_status_valid"
            ),
            models.CheckConstraint(
                condition=Q(used_count__gte=0)
                & (Q(usage_limit__isnull=True) | Q(usage_limit__gt=0))
                & (Q(per_customer_limit__isnull=True) | Q(per_customer_limit__gt=0)),
                name="coupons_counts_valid",
            ),
            models.CheckConstraint(
                condition=Q(valid_from__isnull=True)
                | Q(expires_at__isnull=True)
                | Q(expires_at__gt=models.F("valid_from")),
                name="coupons_expires_after_start",
            ),
        ]
        indexes = [shop_index("promotion", name="coupons_shop_promotion_idx")]

    def __str__(self) -> str:
        return self.code


class CouponRedemption(TenantModel):
    """One use of a coupon on a completed sale. Never updated or deleted (rule 5); a void keeps
    the use (D-104)."""

    coupon = models.ForeignKey(Coupon, on_delete=models.PROTECT, related_name="+")
    sale = models.ForeignKey("sales.Sale", on_delete=models.PROTECT, related_name="+")
    customer = models.ForeignKey(
        "customers.Customer", on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    redeemed_at = models.DateTimeField()

    class Meta:
        db_table = "coupon_redemptions"
        constraints = [
            models.UniqueConstraint(
                fields=["shop", "coupon", "sale"], name="coupon_redemptions_once_per_sale"
            ),
            _shop_id_unique("coupon_redemptions"),
        ]
        indexes = [
            shop_index("coupon", "-redeemed_at", name="coupon_redeem_shop_coupon_idx"),
            shop_index("coupon", "customer", name="coupon_redeem_shop_cust_idx"),
        ]
