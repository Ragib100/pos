"""Request and response shapes of the catalog operations (API.md 4.5). Money and quantities are
decimal strings (rule 4)."""

from decimal import Decimal
from uuid import UUID

from rest_framework import serializers

from apps.catalog.models import ACTIVE_INACTIVE, AttributeDefinition, Product, TaxRate

MONEY = {"max_digits": 14, "decimal_places": 2}
QTY = {"max_digits": 14, "decimal_places": 3}
PERCENT = {"max_digits": 7, "decimal_places": 4}


# Small lists -----------------------------------------------------------------------------------


class CategoryIn(serializers.Serializer):
    parent_id = serializers.UUIDField(required=False, allow_null=True)
    name = serializers.CharField(max_length=200)
    name_bn = serializers.CharField(max_length=200, required=False, allow_blank=True)
    sort_order = serializers.IntegerField(required=False)


class CategoryOut(serializers.Serializer):
    id = serializers.UUIDField()
    parent_id = serializers.UUIDField(allow_null=True)
    name = serializers.CharField()
    name_bn = serializers.CharField()
    sort_order = serializers.IntegerField()


class CategoryTreeOut(CategoryOut):
    children = serializers.ListField(child=serializers.DictField())


class CategoryQuery(serializers.Serializer):
    parent_id = serializers.UUIDField(required=False)
    q = serializers.CharField(required=False, allow_blank=True)
    tree = serializers.BooleanField(required=False, default=False, help_text="Nested output")


class BrandIn(serializers.Serializer):
    name = serializers.CharField(max_length=200)


class BrandOut(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()


class SearchQuery(serializers.Serializer):
    q = serializers.CharField(required=False, allow_blank=True)


class UnitIn(serializers.Serializer):
    code = serializers.CharField(max_length=20)
    name = serializers.CharField(max_length=100)
    name_bn = serializers.CharField(max_length=100, required=False, allow_blank=True)
    allows_decimal = serializers.BooleanField(required=False)


class UnitOut(serializers.Serializer):
    id = serializers.UUIDField()
    code = serializers.CharField()
    name = serializers.CharField()
    name_bn = serializers.CharField()
    allows_decimal = serializers.BooleanField()


class TaxRateIn(serializers.Serializer):
    name = serializers.CharField(max_length=100)
    tax_type = serializers.ChoiceField(choices=TaxRate.TaxType.choices)
    rate_percent = serializers.DecimalField(
        **PERCENT, min_value=Decimal("0"), max_value=Decimal("100")
    )
    sd_percent = serializers.DecimalField(**PERCENT, min_value=Decimal("0"), required=False)
    is_inclusive = serializers.BooleanField(required=False)
    status = serializers.ChoiceField(choices=ACTIVE_INACTIVE, required=False)

    def validate(self, data: dict) -> dict:
        if data.get("tax_type") in ("zero", "exempt") and data.get("rate_percent", 0) != 0:
            raise serializers.ValidationError({"rate_percent": ["Zero-rated and exempt are 0%."]})
        return data


class TaxRateOut(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()
    tax_type = serializers.CharField()
    rate_percent = serializers.DecimalField(**PERCENT)
    sd_percent = serializers.DecimalField(**PERCENT)
    is_inclusive = serializers.BooleanField()
    status = serializers.CharField()


class TaxRateQuery(serializers.Serializer):
    status = serializers.ChoiceField(choices=ACTIVE_INACTIVE, required=False)
    tax_type = serializers.ChoiceField(choices=TaxRate.TaxType.choices, required=False)


class AttributeIn(serializers.Serializer):
    key = serializers.SlugField(max_length=50)
    label = serializers.CharField(max_length=100)
    label_bn = serializers.CharField(max_length=100, required=False, allow_blank=True)
    data_type = serializers.ChoiceField(choices=AttributeDefinition.DataType.choices)
    is_required = serializers.BooleanField(required=False)
    options = serializers.ListField(child=serializers.CharField(), required=False, allow_null=True)
    is_searchable = serializers.BooleanField(required=False)
    sort_order = serializers.IntegerField(required=False)


class AttributeOut(serializers.Serializer):
    id = serializers.UUIDField()
    key = serializers.CharField()
    label = serializers.CharField()
    label_bn = serializers.CharField()
    data_type = serializers.CharField()
    is_required = serializers.BooleanField()
    options = serializers.ListField(child=serializers.CharField(), allow_null=True)
    is_searchable = serializers.BooleanField()
    sort_order = serializers.IntegerField()


# Products and variants -------------------------------------------------------------------------


class VariantIn(serializers.Serializer):
    sku = serializers.CharField(max_length=64)
    name = serializers.CharField(max_length=255, required=False, allow_blank=True)
    option_values = serializers.DictField(child=serializers.CharField(), required=False)
    cost_price = serializers.DecimalField(**MONEY, min_value=Decimal("0"), required=False)
    sale_price = serializers.DecimalField(**MONEY, min_value=Decimal("0"))
    scale_plu = serializers.RegexField(r"^\d{1,7}$", required=False, allow_null=True)
    barcodes = serializers.ListField(
        child=serializers.CharField(max_length=64), required=False, default=list
    )


class VariantUpdate(serializers.Serializer):
    sku = serializers.CharField(max_length=64, required=False)
    name = serializers.CharField(max_length=255, required=False, allow_blank=True)
    option_values = serializers.DictField(child=serializers.CharField(), required=False)
    cost_price = serializers.DecimalField(**MONEY, min_value=Decimal("0"), required=False)
    sale_price = serializers.DecimalField(**MONEY, min_value=Decimal("0"), required=False)
    scale_plu = serializers.RegexField(r"^\d{1,7}$", required=False, allow_null=True)
    status = serializers.ChoiceField(choices=ACTIVE_INACTIVE, required=False)


class _ProductFields(serializers.Serializer):
    category_id = serializers.UUIDField(required=False, allow_null=True)
    brand_id = serializers.UUIDField(required=False, allow_null=True)
    tax_rate_id = serializers.UUIDField(required=False, allow_null=True)
    name_bn = serializers.CharField(max_length=255, required=False, allow_blank=True)
    description = serializers.CharField(required=False, allow_blank=True)
    is_weighted = serializers.BooleanField(required=False)
    track_stock = serializers.BooleanField(required=False)
    track_batches = serializers.BooleanField(required=False)
    has_expiry = serializers.BooleanField(required=False)
    allow_negative_stock = serializers.BooleanField(required=False)
    attributes = serializers.DictField(required=False)
    status = serializers.ChoiceField(choices=ACTIVE_INACTIVE, required=False)


class ProductCreate(_ProductFields):
    base_unit_id = serializers.UUIDField()
    name = serializers.CharField(max_length=255)
    product_type = serializers.ChoiceField(choices=Product.ProductType.choices)
    variants = VariantIn(many=True)


class ProductUpdate(_ProductFields):
    base_unit_id = serializers.UUIDField(required=False)
    name = serializers.CharField(max_length=255, required=False)
    product_type = serializers.ChoiceField(choices=Product.ProductType.choices, required=False)


class ProductQuery(serializers.Serializer):
    q = serializers.CharField(required=False, allow_blank=True)
    category_id = serializers.UUIDField(required=False)
    brand_id = serializers.UUIDField(required=False)
    product_type = serializers.ChoiceField(choices=Product.ProductType.choices, required=False)
    status = serializers.ChoiceField(choices=ACTIVE_INACTIVE, required=False)
    track_batches = serializers.BooleanField(required=False, allow_null=True, default=None)
    has_expiry = serializers.BooleanField(required=False, allow_null=True, default=None)


class VariantQuery(serializers.Serializer):
    product_id = serializers.UUIDField(required=False)
    q = serializers.CharField(required=False, allow_blank=True)
    status = serializers.ChoiceField(choices=ACTIVE_INACTIVE, required=False)
    barcode = serializers.CharField(required=False)


class BarcodeIn(serializers.Serializer):
    barcode = serializers.CharField(max_length=64)
    unit_id = serializers.UUIDField(required=False, allow_null=True)


class BarcodeOut(serializers.Serializer):
    id = serializers.UUIDField()
    barcode = serializers.CharField()
    unit_id = serializers.UUIDField(allow_null=True)


class _UnitRef(serializers.Serializer):
    id = serializers.UUIDField()
    code = serializers.CharField()
    allows_decimal = serializers.BooleanField()


class ConversionIn(serializers.Serializer):
    unit_id = serializers.UUIDField()
    factor_to_base = serializers.DecimalField(**QTY, min_value=Decimal("0.001"))
    sale_price = serializers.DecimalField(
        **MONEY, min_value=Decimal("0"), required=False, allow_null=True
    )


class ConversionUpdate(serializers.Serializer):
    factor_to_base = serializers.DecimalField(**QTY, min_value=Decimal("0.001"), required=False)
    sale_price = serializers.DecimalField(
        **MONEY, min_value=Decimal("0"), required=False, allow_null=True
    )


class ConversionOut(serializers.Serializer):
    id = serializers.UUIDField()
    unit = _UnitRef()
    factor_to_base = serializers.DecimalField(**QTY)
    sale_price = serializers.DecimalField(**MONEY, allow_null=True)


class ComboItemIn(serializers.Serializer):
    component_variant_id = serializers.UUIDField()
    quantity = serializers.DecimalField(**QTY, min_value=Decimal("0.001"))


class ComboItemsIn(serializers.Serializer):
    items = ComboItemIn(many=True)


class ComboItemOut(serializers.Serializer):
    component_variant_id = serializers.UUIDField()
    quantity = serializers.DecimalField(**QTY)


class ComboItemsOut(serializers.Serializer):
    items = ComboItemOut(many=True)


class VariantOut(serializers.Serializer):
    id = serializers.UUIDField()
    product_id = serializers.UUIDField()
    sku = serializers.CharField()
    scale_plu = serializers.CharField(allow_null=True)
    name = serializers.CharField()
    option_values = serializers.DictField()
    cost_price = serializers.DecimalField(
        **MONEY, allow_null=True, help_text="Only for roles with product.cost.view (D-085)"
    )
    sale_price = serializers.DecimalField(**MONEY)
    is_default = serializers.BooleanField()
    status = serializers.CharField()
    barcodes = BarcodeOut(many=True)
    conversions = ConversionOut(many=True)
    combo_items = ComboItemOut(many=True)


class ProductOut(serializers.Serializer):
    id = serializers.UUIDField()
    category_id = serializers.UUIDField(allow_null=True)
    brand_id = serializers.UUIDField(allow_null=True)
    base_unit = _UnitRef()
    tax_rate_id = serializers.UUIDField(allow_null=True)
    name = serializers.CharField()
    name_bn = serializers.CharField()
    description = serializers.CharField()
    product_type = serializers.CharField()
    is_weighted = serializers.BooleanField()
    track_stock = serializers.BooleanField()
    track_batches = serializers.BooleanField()
    has_expiry = serializers.BooleanField()
    allow_negative_stock = serializers.BooleanField()
    attributes = serializers.DictField()
    image_url = serializers.CharField(allow_null=True)
    status = serializers.CharField()
    created_at = serializers.DateTimeField()
    variants = VariantOut(many=True)


class GeneratedBarcodeOut(serializers.Serializer):
    barcode = serializers.CharField()


class ImageIn(serializers.Serializer):
    file = serializers.FileField(help_text="PNG or JPEG, up to 2 MB")


class ImageOut(serializers.Serializer):
    image_url = serializers.CharField(help_text="Signed URL, valid for a few minutes (D-036)")


FILE_FORMATS = [("csv", "CSV"), ("xlsx", "Excel")]


class FileFormatQuery(serializers.Serializer):
    format = serializers.ChoiceField(choices=FILE_FORMATS)


class ExportQuery(ProductQuery):
    format = serializers.ChoiceField(choices=FILE_FORMATS)


class ImportIn(serializers.Serializer):
    file = serializers.FileField(help_text="CSV (UTF-8) or Excel (.xlsx), up to 5,000 rows")
    mode = serializers.ChoiceField(choices=[("dry_run", "Check only"), ("apply", "Import")])


class ImportErrorOut(serializers.Serializer):
    row = serializers.IntegerField(help_text="Row number in the file; 1 is the header")
    field = serializers.CharField()
    message = serializers.CharField()


class ImportOut(serializers.Serializer):
    rows_total = serializers.IntegerField()
    rows_ok = serializers.IntegerField(required=False, help_text="dry_run only")
    rows_created = serializers.IntegerField(required=False, help_text="apply only")
    rows_updated = serializers.IntegerField(required=False, help_text="apply only")
    errors = ImportErrorOut(many=True)


# Variant lookup, branch overrides, customer groups (B1-02) --------------------------------------


class LookupQuery(serializers.Serializer):
    q = serializers.CharField(required=False, allow_blank=False, max_length=100)
    barcode = serializers.CharField(required=False, allow_blank=False, max_length=64)
    variant_id = serializers.UUIDField(required=False)
    customer_id = serializers.UUIDField(
        required=False, help_text="Prices use this customer's group (customer group price first)"
    )
    limit = serializers.IntegerField(required=False, default=20, min_value=1, max_value=50)

    def validate(self, data: dict) -> dict:
        given = [k for k in ("q", "barcode", "variant_id") if data.get(k)]
        if len(given) != 1:
            raise serializers.ValidationError(
                {"q": ["Send exactly one of q, barcode or variant_id."]}
            )
        return data


class LookupUnitOut(serializers.Serializer):
    id = serializers.UUIDField()
    code = serializers.CharField()
    allows_decimal = serializers.BooleanField()


class LookupPackOut(serializers.Serializer):
    unit_id = serializers.UUIDField()
    code = serializers.CharField()
    allows_decimal = serializers.BooleanField()
    factor_to_base = serializers.DecimalField(**QTY)
    price = serializers.CharField(
        help_text="Decimal string: the pack's own price, or the base price times the factor"
    )


class LookupTaxOut(serializers.Serializer):
    rate_percent = serializers.DecimalField(**PERCENT)
    is_inclusive = serializers.BooleanField()


class LookupOut(serializers.Serializer):
    variant_id = serializers.UUIDField()
    product_id = serializers.UUIDField()
    name = serializers.CharField()
    name_bn = serializers.CharField()
    sku = serializers.CharField()
    option_values = serializers.DictField(child=serializers.CharField())
    unit = LookupUnitOut()
    units = LookupPackOut(many=True)
    price = serializers.DecimalField(
        **MONEY, help_text="Resolved base-unit price: customer group, then branch, then default"
    )
    price_source = serializers.ChoiceField(choices=["group", "branch", "default"])
    tax = LookupTaxOut()
    is_weighted = serializers.BooleanField()
    track_batches = serializers.BooleanField()
    has_expiry = serializers.BooleanField()
    stock_on_hand = serializers.DecimalField(
        **QTY, allow_null=True, help_text="This branch, base units; null when not tracked"
    )
    image_url = serializers.CharField(allow_null=True)
    barcode_unit_id = serializers.UUIDField(
        required=False, allow_null=True, help_text="Barcode match: the unit it stands for"
    )
    scale_quantity = serializers.DecimalField(
        **QTY, required=False, allow_null=True, help_text="Scale barcode: decoded quantity"
    )


class BranchVariantQuery(serializers.Serializer):
    branch_id = serializers.UUIDField()
    variant_id = serializers.UUIDField(required=False)
    product_id = serializers.UUIDField(required=False)


class BranchVariantIn(serializers.Serializer):
    branch_id = serializers.UUIDField()
    variant_id = serializers.UUIDField()
    sale_price = serializers.DecimalField(
        **MONEY,
        required=False,
        allow_null=True,
        min_value=Decimal("0"),
        help_text="Null = use the default price",
    )
    min_stock = serializers.DecimalField(**QTY, required=False, min_value=Decimal("0"))
    is_active = serializers.BooleanField(required=False)


class BranchVariantOut(serializers.Serializer):
    variant_id = serializers.UUIDField()
    branch_id = serializers.UUIDField()
    sale_price = serializers.DecimalField(**MONEY, allow_null=True)
    min_stock = serializers.DecimalField(**QTY)
    is_active = serializers.BooleanField()


class CustomerGroupIn(serializers.Serializer):
    name = serializers.CharField(max_length=100)
    discount_percent = serializers.DecimalField(
        **PERCENT, required=False, min_value=Decimal("0"), max_value=Decimal("100")
    )


class CustomerGroupOut(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()
    discount_percent = serializers.DecimalField(**PERCENT)


class GroupPriceIn(serializers.Serializer):
    variant_id = serializers.UUIDField()
    price = serializers.DecimalField(**MONEY, min_value=Decimal("0"))


class GroupPricesIn(serializers.Serializer):
    prices = GroupPriceIn(many=True, allow_empty=True)


class GroupPriceVariantOut(serializers.Serializer):
    id = serializers.UUIDField()
    sku = serializers.CharField()
    name = serializers.CharField()
    product_id = serializers.UUIDField()
    product_name = serializers.CharField()


class GroupPriceOut(serializers.Serializer):
    variant = GroupPriceVariantOut()
    price = serializers.DecimalField(**MONEY)


class GroupPricesOut(serializers.Serializer):
    prices = GroupPriceOut(many=True)


# Labels (B2-06) ---------------------------------------------------------------------------------

MAX_LABEL_VARIANTS = 200
MAX_LABELS = 1000


class LabelsQuery(serializers.Serializer):
    variant_ids = serializers.CharField(help_text="Comma-separated variant ids, at most 200")
    copies = serializers.IntegerField(required=False, default=1, min_value=1, max_value=100)

    def validate_variant_ids(self, value: str) -> list[UUID]:
        ids: list[UUID] = []
        for part in value.split(","):
            try:
                variant_id = UUID(part.strip())
            except ValueError:
                raise serializers.ValidationError(f"Not a valid id: {part.strip()}") from None
            if variant_id not in ids:
                ids.append(variant_id)
        if len(ids) > MAX_LABEL_VARIANTS:
            raise serializers.ValidationError(f"At most {MAX_LABEL_VARIANTS} variants.")
        return ids

    def validate(self, data: dict) -> dict:
        if len(data["variant_ids"]) * data["copies"] > MAX_LABELS:
            raise serializers.ValidationError({"copies": [f"At most {MAX_LABELS} labels at once."]})
        return data


class LabelOut(serializers.Serializer):
    variant_id = serializers.UUIDField()
    name = serializers.CharField()
    name_bn = serializers.CharField()
    sku = serializers.CharField()
    barcode = serializers.CharField(allow_null=True, help_text="Null when the item has none")
    barcode_format = serializers.ChoiceField(
        choices=["ean13", "code128"], allow_null=True, help_text="How to draw the barcode"
    )
    price = serializers.DecimalField(**MONEY, help_text="The session branch's price")
