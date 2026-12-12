"""Request and response shapes of the catalog operations (API.md 4.5). Money and quantities are
decimal strings (rule 4)."""

from decimal import Decimal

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
