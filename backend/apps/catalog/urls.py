from django.urls import path

from . import views as v

urlpatterns = [
    path("categories", v.CategoryList.as_view(), name="categories"),
    path("categories/<uuid:obj_id>", v.CategoryDetail.as_view(), name="category"),
    path("brands", v.BrandList.as_view(), name="brands"),
    path("brands/<uuid:obj_id>", v.BrandDetail.as_view(), name="brand"),
    path("units", v.UnitList.as_view(), name="units"),
    path("units/<uuid:obj_id>", v.UnitDetail.as_view(), name="unit"),
    path("tax-rates", v.TaxRateList.as_view(), name="tax-rates"),
    path("tax-rates/<uuid:obj_id>", v.TaxRateDetail.as_view(), name="tax-rate"),
    path("attribute-definitions", v.AttributeList.as_view(), name="attribute-definitions"),
    path(
        "attribute-definitions/<uuid:obj_id>",
        v.AttributeDetail.as_view(),
        name="attribute-definition",
    ),
    path("products", v.ProductsView.as_view(), name="products"),
    path("products/import-template", v.ImportTemplateView.as_view(), name="import-template"),
    path("products/import", v.ImportView.as_view(), name="products-import"),
    path("products/export", v.ExportView.as_view(), name="products-export"),
    path("products/<uuid:product_id>", v.ProductView.as_view(), name="product"),
    path("products/<uuid:product_id>/image", v.ProductImageView.as_view(), name="product-image"),
    path(
        "products/<uuid:product_id>/variants",
        v.ProductVariantsView.as_view(),
        name="product-variants",
    ),
    path("variants", v.VariantsView.as_view(), name="variants"),
    path("variants/lookup", v.VariantLookupView.as_view(), name="variants-lookup"),
    path("variants/<uuid:variant_id>", v.VariantView.as_view(), name="variant"),
    path(
        "variants/<uuid:variant_id>/barcodes",
        v.VariantBarcodesView.as_view(),
        name="variant-barcodes",
    ),
    path(
        "variants/<uuid:variant_id>/barcodes/generate",
        v.GenerateBarcodeView.as_view(),
        name="variant-barcode-generate",
    ),
    path("barcodes/<uuid:barcode_id>", v.BarcodeView.as_view(), name="barcode"),
    path(
        "variants/<uuid:variant_id>/conversions",
        v.VariantConversionsView.as_view(),
        name="variant-conversions",
    ),
    path("conversions/<uuid:conversion_id>", v.ConversionView.as_view(), name="conversion"),
    path("variants/<uuid:variant_id>/combo-items", v.ComboItemsView.as_view(), name="combo-items"),
    path("branch-variants", v.BranchVariantsView.as_view(), name="branch-variants"),
    path("labels", v.LabelsView.as_view(), name="labels"),
    path("customer-groups", v.CustomerGroupsView.as_view(), name="customer-groups"),
    path("customer-groups/<uuid:group_id>", v.CustomerGroupView.as_view(), name="customer-group"),
    path(
        "customer-groups/<uuid:group_id>/prices",
        v.CustomerGroupPricesView.as_view(),
        name="customer-group-prices",
    ),
]
