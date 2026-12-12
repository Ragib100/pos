"""Catalog tables (DATA-DICTIONARY section 2, plus `customer_groups` and `group_prices`, which the
catalog owns, D-034). Every table is a tenant table with RLS. The sellable unit is the product
variant (rule 12); shop types differ only by data (rule 11: custom fields live in
`attribute_definitions` and `products.attributes`)."""

from django.db import models
from django.db.models import Q
from django.utils.translation import gettext_lazy as _

from apps.core.indexes import shop_index
from apps.core.models import TenantModel

ACTIVE_INACTIVE = [("active", _("Active")), ("inactive", _("Inactive"))]


def _status_check(table: str) -> models.CheckConstraint:
    return models.CheckConstraint(
        condition=Q(status__in=["active", "inactive"]), name=f"{table}_status_valid"
    )


def _shop_id_unique(table: str) -> models.UniqueConstraint:
    """Target of the composite "same shop" foreign keys (ER-DIAGRAM)."""
    return models.UniqueConstraint(fields=["shop", "id"], name=f"{table}_shop_id_unique")


class Category(TenantModel):
    parent = models.ForeignKey(
        "self", on_delete=models.PROTECT, null=True, blank=True, related_name="children"
    )
    name = models.CharField(max_length=200)
    name_bn = models.CharField(max_length=200, blank=True, default="")
    sort_order = models.IntegerField(default=0)

    class Meta:
        db_table = "categories"
        constraints = [_shop_id_unique("categories")]
        indexes = [shop_index("parent", "sort_order", name="categories_shop_parent_idx")]

    def __str__(self) -> str:
        return self.name


class Brand(TenantModel):
    name = models.CharField(max_length=200)

    class Meta:
        db_table = "brands"
        constraints = [_shop_id_unique("brands")]
        indexes = [shop_index("name", name="brands_shop_name_idx")]

    def __str__(self) -> str:
        return self.name


class Unit(TenantModel):
    code = models.CharField(max_length=20)
    name = models.CharField(max_length=100)
    name_bn = models.CharField(max_length=100, blank=True, default="")
    allows_decimal = models.BooleanField(default=False)

    class Meta:
        db_table = "units"
        constraints = [
            models.UniqueConstraint(fields=["shop", "code"], name="units_shop_code_unique"),
            _shop_id_unique("units"),
        ]

    def __str__(self) -> str:
        return self.code


class TaxRate(TenantModel):
    """VAT and supplementary duty (D-060). SD is charged per line before VAT."""

    class TaxType(models.TextChoices):
        STANDARD = "standard", _("Standard")
        REDUCED = "reduced", _("Reduced")
        ZERO = "zero", _("Zero-rated")
        EXEMPT = "exempt", _("Exempt")

    name = models.CharField(max_length=100)
    tax_type = models.CharField(max_length=10, choices=TaxType.choices)
    rate_percent = models.DecimalField(max_digits=7, decimal_places=4)
    sd_percent = models.DecimalField(max_digits=7, decimal_places=4, default=0)
    is_inclusive = models.BooleanField(default=False)
    status = models.CharField(max_length=10, choices=ACTIVE_INACTIVE, default="active")

    class Meta:
        db_table = "tax_rates"
        constraints = [
            _shop_id_unique("tax_rates"),
            _status_check("tax_rates"),
            models.CheckConstraint(
                condition=Q(tax_type__in=["standard", "reduced", "zero", "exempt"]),
                name="tax_rates_tax_type_valid",
            ),
            models.CheckConstraint(
                condition=Q(
                    rate_percent__gte=0,
                    rate_percent__lte=100,
                    sd_percent__gte=0,
                    sd_percent__lte=1000,
                ),
                name="tax_rates_percent_range",
            ),
            # Zero-rated and exempt goods carry no VAT (D-060).
            models.CheckConstraint(
                condition=~Q(tax_type__in=["zero", "exempt"]) | Q(rate_percent=0),
                name="tax_rates_zero_exempt_no_vat",
            ),
        ]
        indexes = [shop_index("status", name="tax_rates_shop_status_idx")]

    def __str__(self) -> str:
        return self.name


class AttributeDefinition(TenantModel):
    """A shop's own product field (FR-CFG-03), stored by `key` in `products.attributes`."""

    class DataType(models.TextChoices):
        TEXT = "text", _("Text")
        NUMBER = "number", _("Number")
        DATE = "date", _("Date")
        BOOL = "bool", _("Yes or no")
        SELECT = "select", _("Choice")

    key = models.SlugField(max_length=50)
    label = models.CharField(max_length=100)
    label_bn = models.CharField(max_length=100, blank=True, default="")
    data_type = models.CharField(max_length=10, choices=DataType.choices)
    is_required = models.BooleanField(default=False)
    options = models.JSONField(null=True, blank=True)
    is_searchable = models.BooleanField(default=False)
    sort_order = models.IntegerField(default=0)

    class Meta:
        db_table = "attribute_definitions"
        constraints = [
            models.UniqueConstraint(
                fields=["shop", "key"], name="attribute_definitions_key_unique"
            ),
            models.CheckConstraint(
                condition=Q(data_type__in=["text", "number", "date", "bool", "select"]),
                name="attribute_definitions_data_type_valid",
            ),
        ]

    def __str__(self) -> str:
        return self.key


class Product(TenantModel):
    class ProductType(models.TextChoices):
        SIMPLE = "simple", _("Simple")
        VARIABLE = "variable", _("With variants")
        COMBO = "combo", _("Combo")
        SERVICE = "service", _("Service")

    category = models.ForeignKey(
        Category, on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    brand = models.ForeignKey(
        Brand, on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    base_unit = models.ForeignKey(Unit, on_delete=models.PROTECT, related_name="+")
    tax_rate = models.ForeignKey(
        TaxRate, on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    name = models.CharField(max_length=255)
    name_bn = models.CharField(max_length=255, blank=True, default="")
    description = models.TextField(blank=True, default="")
    product_type = models.CharField(max_length=10, choices=ProductType.choices)
    is_weighted = models.BooleanField(default=False)
    track_stock = models.BooleanField(default=True)
    track_batches = models.BooleanField(default=False)
    has_expiry = models.BooleanField(default=False)
    allow_negative_stock = models.BooleanField(default=False)
    attributes = models.JSONField(default=dict, blank=True)
    image_path = models.CharField(max_length=300, blank=True, default="")
    status = models.CharField(max_length=10, choices=ACTIVE_INACTIVE, default="active")

    class Meta:
        db_table = "products"
        constraints = [
            _shop_id_unique("products"),
            _status_check("products"),
            models.CheckConstraint(
                condition=Q(product_type__in=["simple", "variable", "combo", "service"]),
                name="products_product_type_valid",
            ),
        ]
        indexes = [
            shop_index("category", name="products_shop_category_idx"),
            shop_index("status", "-created_at", name="products_shop_status_idx"),
        ]

    def __str__(self) -> str:
        return self.name


class ProductVariant(TenantModel):
    """The sellable and stockable unit (rule 12)."""

    product = models.ForeignKey(Product, on_delete=models.PROTECT, related_name="variants")
    sku = models.CharField(max_length=64)
    scale_plu = models.CharField(max_length=10, null=True, blank=True)  # noqa: DJ001 - unique when set
    name = models.CharField(max_length=255, blank=True, default="")
    option_values = models.JSONField(default=dict, blank=True)
    cost_price = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    sale_price = models.DecimalField(max_digits=14, decimal_places=2)
    is_default = models.BooleanField(default=False)
    status = models.CharField(max_length=10, choices=ACTIVE_INACTIVE, default="active")

    class Meta:
        db_table = "product_variants"
        constraints = [
            models.UniqueConstraint(fields=["shop", "sku"], name="product_variants_sku_unique"),
            models.UniqueConstraint(
                fields=["shop", "scale_plu"],
                condition=Q(scale_plu__isnull=False),
                name="product_variants_scale_plu_unique",
            ),
            _shop_id_unique("product_variants"),
            _status_check("product_variants"),
            models.CheckConstraint(
                condition=Q(cost_price__gte=0, sale_price__gte=0),
                name="product_variants_prices_not_negative",
            ),
        ]
        indexes = [shop_index("product", name="variants_shop_product_idx")]

    def __str__(self) -> str:
        return self.sku


class VariantBarcode(TenantModel):
    variant = models.ForeignKey(ProductVariant, on_delete=models.CASCADE, related_name="barcodes")
    barcode = models.CharField(max_length=64)
    unit = models.ForeignKey(
        Unit, on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )

    class Meta:
        db_table = "variant_barcodes"
        constraints = [
            models.UniqueConstraint(fields=["shop", "barcode"], name="variant_barcodes_unique"),
        ]
        indexes = [shop_index("variant", name="barcodes_shop_variant_idx")]


class UnitConversion(TenantModel):
    """Sell or buy a variant in another unit (1 carton = 24 pieces), optionally at a pack price."""

    variant = models.ForeignKey(
        ProductVariant, on_delete=models.CASCADE, related_name="conversions"
    )
    unit = models.ForeignKey(Unit, on_delete=models.PROTECT, related_name="+")
    factor_to_base = models.DecimalField(max_digits=14, decimal_places=3)
    sale_price = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)

    class Meta:
        db_table = "unit_conversions"
        constraints = [
            models.UniqueConstraint(
                fields=["shop", "variant", "unit"], name="unit_conversions_unique"
            ),
            models.CheckConstraint(
                condition=Q(factor_to_base__gt=0), name="unit_conversions_factor_positive"
            ),
            models.CheckConstraint(
                condition=Q(sale_price__isnull=True) | Q(sale_price__gte=0),
                name="unit_conversions_price_not_negative",
            ),
        ]


class ComboItem(TenantModel):
    """A component of a combo; selling the combo deducts each component's stock."""

    combo_variant = models.ForeignKey(
        ProductVariant, on_delete=models.CASCADE, related_name="combo_items"
    )
    component_variant = models.ForeignKey(
        ProductVariant, on_delete=models.PROTECT, related_name="+"
    )
    quantity = models.DecimalField(max_digits=14, decimal_places=3)

    class Meta:
        db_table = "combo_items"
        constraints = [
            models.UniqueConstraint(
                fields=["shop", "combo_variant", "component_variant"], name="combo_items_unique"
            ),
            models.CheckConstraint(
                condition=Q(quantity__gt=0), name="combo_items_quantity_positive"
            ),
            models.CheckConstraint(
                condition=~Q(combo_variant=models.F("component_variant")),
                name="combo_items_not_itself",
            ),
        ]


class BranchVariant(TenantModel):
    """Branch-level price override, low-stock threshold and whether it is sold there."""

    branch = models.ForeignKey("accounts.Branch", on_delete=models.PROTECT, related_name="+")
    variant = models.ForeignKey(
        ProductVariant, on_delete=models.CASCADE, related_name="branch_settings"
    )
    sale_price = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    min_stock = models.DecimalField(max_digits=14, decimal_places=3, default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = "branch_variants"
        constraints = [
            models.UniqueConstraint(
                fields=["shop", "branch", "variant"], name="branch_variants_unique"
            ),
            models.CheckConstraint(
                condition=(Q(sale_price__isnull=True) | Q(sale_price__gte=0)) & Q(min_stock__gte=0),
                name="branch_variants_values_not_negative",
            ),
        ]


class CustomerGroup(TenantModel):
    """Retail, wholesale, VIP...: group discount and group prices (owned by catalog, D-034)."""

    name = models.CharField(max_length=100)
    discount_percent = models.DecimalField(max_digits=7, decimal_places=4, default=0)

    class Meta:
        db_table = "customer_groups"
        constraints = [
            _shop_id_unique("customer_groups"),
            models.CheckConstraint(
                condition=Q(discount_percent__gte=0, discount_percent__lte=100),
                name="customer_groups_discount_range",
            ),
        ]
        indexes = [shop_index("name", name="customer_groups_shop_name_idx")]

    def __str__(self) -> str:
        return self.name


class GroupPrice(TenantModel):
    customer_group = models.ForeignKey(
        CustomerGroup, on_delete=models.CASCADE, related_name="prices"
    )
    variant = models.ForeignKey(ProductVariant, on_delete=models.CASCADE, related_name="+")
    price = models.DecimalField(max_digits=14, decimal_places=2)

    class Meta:
        db_table = "group_prices"
        constraints = [
            models.UniqueConstraint(
                fields=["shop", "customer_group", "variant"], name="group_prices_unique"
            ),
            models.CheckConstraint(condition=Q(price__gte=0), name="group_prices_not_negative"),
        ]
