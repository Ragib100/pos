"""Read queries of the catalog app, for other apps and views."""

import unicodedata

from django.db.models import Q, QuerySet

from apps.catalog.models import AttributeDefinition, Product, ProductVariant, VariantBarcode

SEARCH_MAX_LENGTH = 100


def normalize_query(q: str) -> str:
    """Bangla text can arrive in different Unicode forms (a vowel sign typed as one code point or
    two); NFC makes them compare equal to what was stored (NFR-09, D-086)."""
    return unicodedata.normalize("NFC", q.strip())[:SEARCH_MAX_LENGTH]


def _searchable_keys() -> list[str]:
    return list(
        AttributeDefinition.objects.filter(is_searchable=True).values_list("key", flat=True)
    )


def _variant_ids_matching(q: str) -> QuerySet[ProductVariant]:
    """Variants whose SKU or name contains `q`, or with `q` as one of their barcodes. Each part
    uses an index (trigram on SKU and name, unique on barcode), so the union stays fast."""
    by_code = ProductVariant.objects.filter(Q(sku__icontains=q) | Q(name__icontains=q))
    by_barcode = VariantBarcode.objects.filter(barcode=q).values("variant_id")
    return ProductVariant.objects.filter(Q(id__in=by_code.values("id")) | Q(id__in=by_barcode))


def _product_match(q: str) -> Q:
    match = Q(name__icontains=q) | Q(name_bn__icontains=q)
    for key in _searchable_keys():
        match |= Q(**{f"attributes__{key}__icontains": q})
    return match


def search_products(rows: QuerySet[Product], q: str) -> QuerySet[Product]:
    """Product search (FR-S-01, NFR-02): name in English or Bangla, a searchable custom field, or
    a variant's SKU, name or barcode."""
    q = normalize_query(q)
    if not q:
        return rows
    variant_products = _variant_ids_matching(q).values("product_id")
    return rows.filter(_product_match(q) | Q(id__in=variant_products))


def search_variants(rows: QuerySet[ProductVariant], q: str) -> QuerySet[ProductVariant]:
    """Variant search: the variant matches itself (SKU, name, barcode) or through its product."""
    q = normalize_query(q)
    if not q:
        return rows
    products = Product.objects.filter(_product_match(q)).values("id")
    return rows.filter(Q(id__in=_variant_ids_matching(q).values("id")) | Q(product_id__in=products))
