"""Read queries of the catalog app, for other apps and views."""

import unicodedata
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal
from typing import Any
from uuid import UUID

from django.conf import settings
from django.db.models import F, Q, QuerySet
from django.utils.module_loading import import_string

from apps.catalog.models import (
    AttributeDefinition,
    BranchVariant,
    Category,
    ComboItem,
    CustomerGroup,
    GroupPrice,
    Product,
    ProductVariant,
    UnitConversion,
    VariantBarcode,
)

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


# ---- Price resolution (B1-02, D-008, D-034, D-087) ----------------------------------------------


@dataclass(frozen=True)
class Price:
    """A variant's price for one base unit, and where it came from."""

    amount: Decimal
    source: str  # "group", "branch" or "default"


def pick_price(group: Decimal | None, branch: Decimal | None, default: Decimal) -> Price:
    """The resolution order (D-008): the customer group's price, then the branch override, then
    the variant's own price. Promotions come after this, in `promotions`."""
    if group is not None:
        return Price(group, "group")
    if branch is not None:
        return Price(branch, "branch")
    return Price(default, "default")


def unit_price(base: Price, factor_to_base: Decimal, pack_price: Decimal | None) -> Decimal:
    """Price of one pack unit (1 carton = 24 pieces): the pack's own price, unless a customer
    group price applies (that price is the customer's, and wins); otherwise the base price times
    the factor, exactly (D-087). Not rounded: the only rounding is the bill's VAT (D-037)."""
    if pack_price is not None and base.source != "group":
        return pack_price
    return base.amount * factor_to_base


def resolve_prices(
    variant_ids: Iterable[UUID], branch_id: UUID | None, customer_group_id: UUID | None = None
) -> dict[UUID, Price]:
    """Base-unit price of each variant at a branch for a customer group (both optional). The
    caller passes the group: `sales` reads the customer's group through `customers` (D-034).
    Unknown variants are left out."""
    ids = list(variant_ids)
    defaults = dict(ProductVariant.objects.filter(id__in=ids).values_list("id", "sale_price"))
    branch: dict[UUID, Decimal] = {}
    if branch_id is not None:
        rows = BranchVariant.objects.filter(
            branch_id=branch_id, variant_id__in=ids, sale_price__isnull=False
        ).values_list("variant_id", "sale_price")
        branch = {vid: price for vid, price in rows if price is not None}
    group: dict[UUID, Decimal] = {}
    if customer_group_id is not None:
        group = dict(
            GroupPrice.objects.filter(
                customer_group_id=customer_group_id, variant_id__in=ids
            ).values_list("variant_id", "price")
        )
    return {
        vid: pick_price(group.get(vid), branch.get(vid), default)
        for vid, default in defaults.items()
    }


def resolve_price(
    variant_id: UUID, branch_id: UUID | None, customer_group_id: UUID | None = None
) -> Price | None:
    return resolve_prices([variant_id], branch_id, customer_group_id).get(variant_id)


# ---- Hooks filled by apps above the catalog (D-087) --------------------------------------------


def _hook(name: str) -> Callable[..., Any] | None:
    path = getattr(settings, name, "")
    return import_string(path) if path else None


def customer_group_of(customer_id: UUID) -> UUID | None:
    """The customer's group, through `settings.VARIANT_LOOKUP_CUSTOMER_GROUP` (set by
    `customers`). None while no app provides it, or for a customer without a group."""
    hook = _hook("VARIANT_LOOKUP_CUSTOMER_GROUP")
    return hook(customer_id) if hook else None


def stock_on_hand(branch_id: UUID, variant_ids: list[UUID]) -> dict[UUID, Decimal] | None:
    """Base-unit stock per variant at a branch, through `settings.VARIANT_LOOKUP_STOCK` (set by
    `inventory`). None while no app provides it."""
    hook = _hook("VARIANT_LOOKUP_STOCK")
    return hook(branch_id, variant_ids) if hook else None


# ---- Weighing-scale barcodes (D-046) -----------------------------------------------------------


@dataclass(frozen=True)
class ScaleCode:
    item_code: str
    value: int  # grams or poisha, as the shop's format says
    value_type: str  # "weight" or "price"


def ean13_valid(code: str) -> bool:
    if len(code) != 13 or not code.isdigit():
        return False
    total = sum(int(d) * (3 if i % 2 else 1) for i, d in enumerate(code[:12]))
    return str((10 - total % 10) % 10) == code[12]


def decode_scale_barcode(code: str, fmt: dict[str, Any] | None) -> ScaleCode | None:
    """Split an EAN-13 scale label into item code and value: prefix, item digits, value digits,
    check digit. None when the shop has no format or the code is not one of its labels."""
    if not fmt or not ean13_valid(code) or not code.startswith(fmt["prefix"]):
        return None
    start = len(fmt["prefix"])
    item_end = start + int(fmt["item_digits"])
    value_end = item_end + int(fmt["value_digits"])
    if value_end != 12:
        return None
    return ScaleCode(code[start:item_end], int(code[item_end:value_end]), fmt["value_type"])


QTY_STEP = Decimal("0.001")


def scale_quantity(scale: ScaleCode, base_unit_code: str, price: Decimal) -> Decimal | None:
    """The quantity a scale label stands for, in the item's base unit (rule 4: 3 decimals).
    Weight labels carry grams (kg items: grams / 1000). Price labels carry poisha: the quantity
    that costs that much at the resolved price, half up to 0.001 (D-087)."""
    if scale.value_type == "weight":
        grams = Decimal(scale.value)
        quantity = grams if base_unit_code == "g" else grams / 1000
    else:
        if price <= 0:
            return None
        quantity = Decimal(scale.value) / 100 / price
    return quantity.quantize(QTY_STEP, rounding=ROUND_HALF_UP)


def variant_by_scale_plu(item_code: str) -> ProductVariant | None:
    """The weighted variant whose `scale_plu` is this item code (leading zeros ignored)."""
    plain = item_code.lstrip("0") or "0"
    return (
        ProductVariant.objects.filter(
            Q(scale_plu=item_code) | Q(scale_plu=plain), product__is_weighted=True
        )
        .select_related("product")
        .first()
    )


# ---- What inventory needs to know about variants (B2-03) ---------------------------------------


@dataclass(frozen=True)
class StockVariant:
    id: UUID
    product_id: UUID
    track_stock: bool
    track_batches: bool
    has_expiry: bool
    allow_negative_stock: bool
    cost_price: Decimal
    is_active: bool
    is_combo: bool = False

    @property
    def needs_batch(self) -> bool:
        """Expiry lives on the batch, so an item with an expiry needs one too (D-088)."""
        return self.track_batches or self.has_expiry


def stock_variants(variant_ids: Iterable[UUID]) -> dict[UUID, StockVariant]:
    rows = ProductVariant.objects.filter(id__in=list(variant_ids)).values(
        "id",
        "product_id",
        "product__track_stock",
        "product__track_batches",
        "product__has_expiry",
        "product__allow_negative_stock",
        "cost_price",
        "status",
        "product__status",
        "product__product_type",
    )
    return {
        r["id"]: StockVariant(
            id=r["id"],
            product_id=r["product_id"],
            track_stock=r["product__track_stock"],
            track_batches=r["product__track_batches"],
            has_expiry=r["product__has_expiry"],
            allow_negative_stock=r["product__allow_negative_stock"],
            cost_price=r["cost_price"],
            is_active=r["status"] == "active" and r["product__status"] == "active",
            is_combo=r["product__product_type"] == "combo",
        )
        for r in rows
    }


def combo_components(variant_ids: Iterable[UUID]) -> dict[UUID, list[tuple[UUID, Decimal]]]:
    """Each combo's components and the quantity of each in one combo (FR-PR-07). Combos cannot
    hold combos (D-085), so one level is all there is."""
    out: dict[UUID, list[tuple[UUID, Decimal]]] = {}
    rows = (
        ComboItem.objects.filter(combo_variant_id__in=list(variant_ids))
        .order_by("created_at", "id")
        .values_list("combo_variant_id", "component_variant_id", "quantity")
    )
    for combo_id, component_id, quantity in rows:
        out.setdefault(combo_id, []).append((component_id, quantity))
    return out


def unit_factor(variant_id: UUID, unit_id: UUID | None) -> Decimal | None:
    """Base units in one `unit_id` of the variant: 1 for its base unit, the conversion's factor
    for a pack unit, None for a unit the variant is not sold in."""
    if unit_id is None:
        return Decimal("1")
    variant = ProductVariant.objects.filter(id=variant_id).select_related("product").first()
    if variant is None:
        return None
    if variant.product.base_unit_id == unit_id:
        return Decimal("1")
    return (
        UnitConversion.objects.filter(variant_id=variant_id, unit_id=unit_id)
        .values_list("factor_to_base", flat=True)
        .first()
    )


def stocked_variant_ids(category_id: UUID | None = None) -> QuerySet[ProductVariant, UUID]:
    """Active variants of active, stock-tracked products (optionally of one category)."""
    rows = ProductVariant.objects.filter(
        status="active", product__status="active", product__track_stock=True
    )
    if category_id is not None:
        rows = rows.filter(product__category_id=category_id)
    return rows.values_list("id", flat=True)


def variant_ids_matching(
    product_id: UUID | None = None, category_id: UUID | None = None, q: str = ""
) -> QuerySet[ProductVariant, UUID]:
    """Variant ids for the stock filters (product, category, search text)."""
    rows = ProductVariant.objects.all()
    if product_id is not None:
        rows = rows.filter(product_id=product_id)
    if category_id is not None:
        rows = rows.filter(product__category_id=category_id)
    if q:
        rows = search_variants(rows, q)
    return rows.values_list("id", flat=True)


def variant_summaries(variant_ids: Iterable[UUID]) -> dict[UUID, dict[str, Any]]:
    """`{id, sku, name, product_id, product_name, product_name_bn, unit_code}` per variant."""
    rows = ProductVariant.objects.filter(id__in=list(variant_ids)).values(
        "id",
        "sku",
        "name",
        "product_id",
        "product__name",
        "product__name_bn",
        "product__base_unit__code",
    )
    return {
        r["id"]: {
            "id": r["id"],
            "sku": r["sku"],
            "name": r["name"],
            "product_id": r["product_id"],
            "product_name": r["product__name"],
            "product_name_bn": r["product__name_bn"],
            "unit_code": r["product__base_unit__code"],
        }
        for r in rows
    }


def min_stocks(branch_id: UUID, variant_ids: Iterable[UUID] | None = None) -> dict[UUID, Decimal]:
    """Each variant's low-stock threshold at a branch (`branch_variants.min_stock`, FR-I-02);
    variants without a threshold are left out."""
    rows = BranchVariant.objects.filter(branch_id=branch_id, min_stock__gt=0)
    if variant_ids is not None:
        rows = rows.filter(variant_id__in=list(variant_ids))
    return dict(rows.values_list("variant_id", "min_stock"))


# ---- What a sale needs to know about a variant (B1-05; rule 7, D-039, D-060) ---------------


@dataclass(frozen=True)
class SaleUnit:
    """A unit a variant is sold in: its factor to the base unit and the pack's own price."""

    id: UUID
    code: str
    allows_decimal: bool
    factor_to_base: Decimal
    pack_price: Decimal | None = None


@dataclass(frozen=True)
class SaleTax:
    """The variant's tax rate at the time of sale (D-060). No rate means zero-rated."""

    tax_type: str
    rate_percent: Decimal
    sd_percent: Decimal
    is_inclusive: bool


NO_TAX = SaleTax("zero", Decimal("0"), Decimal("0"), False)


@dataclass(frozen=True)
class SaleVariant:
    """The facts a sale line snapshots (rule 7): name, SKU, units, tax and price."""

    id: UUID
    name: str
    name_bn: str
    sku: str
    sellable: bool  # variant and product active, and not switched off at the branch
    base_unit_id: UUID
    units: dict[UUID, SaleUnit]
    tax: SaleTax
    price: Price  # per base unit, for the branch and customer group (D-008)


def sale_variants(
    variant_ids: Iterable[UUID], branch_id: UUID, customer_group_id: UUID | None = None
) -> dict[UUID, SaleVariant]:
    """Each variant as a sale at `branch_id` sees it. Unknown variants are left out."""
    ids = list(set(variant_ids))
    variants = (
        ProductVariant.objects.filter(id__in=ids)
        .select_related("product__base_unit", "product__tax_rate")
        .prefetch_related("conversions__unit")
    )
    off = set(
        BranchVariant.objects.filter(
            branch_id=branch_id, variant_id__in=ids, is_active=False
        ).values_list("variant_id", flat=True)
    )
    prices = resolve_prices(ids, branch_id, customer_group_id)
    out: dict[UUID, SaleVariant] = {}
    for v in variants:
        product, base = v.product, v.product.base_unit
        units = {base.id: SaleUnit(base.id, base.code, base.allows_decimal, Decimal("1"))}
        for c in v.conversions.all():
            units[c.unit_id] = SaleUnit(
                c.unit_id, c.unit.code, c.unit.allows_decimal, c.factor_to_base, c.sale_price
            )
        rate = product.tax_rate
        tax = (
            SaleTax(rate.tax_type, rate.rate_percent, rate.sd_percent, rate.is_inclusive)
            if rate is not None
            else NO_TAX
        )
        out[v.id] = SaleVariant(
            id=v.id,
            name=f"{product.name} - {v.name}" if v.name else product.name,
            name_bn=product.name_bn,
            sku=v.sku,
            sellable=v.status == "active" and product.status == "active" and v.id not in off,
            base_unit_id=base.id,
            units=units,
            tax=tax,
            price=prices[v.id],
        )
    return out


# ---- Label data (B2-06; FR-PR-03, D-065) -------------------------------------------------------


@dataclass(frozen=True)
class LabelItem:
    variant_id: UUID
    name: str
    name_bn: str
    sku: str
    barcode: str | None  # the base-unit barcode, oldest first; None when the variant has none
    barcode_format: str | None  # "ean13" for a valid EAN-13, otherwise "code128"
    price: Decimal  # the branch's price per base unit (D-008, no customer group)


def label_items(variant_ids: Iterable[UUID], branch_id: UUID | None) -> dict[UUID, LabelItem]:
    """What a barcode label prints for each variant at a branch. Pack-unit barcodes are left
    out: a shelf label is for the base unit. Unknown variants are left out."""
    ids = list(set(variant_ids))
    variants = ProductVariant.objects.filter(id__in=ids).select_related("product")
    barcodes: dict[UUID, str] = {}
    rows = (
        VariantBarcode.objects.filter(variant_id__in=ids)
        .filter(Q(unit__isnull=True) | Q(unit_id=F("variant__product__base_unit_id")))
        .order_by("created_at", "id")
        .values_list("variant_id", "barcode")
    )
    for variant_id, barcode in rows:
        barcodes.setdefault(variant_id, barcode)
    prices = resolve_prices(ids, branch_id)
    out: dict[UUID, LabelItem] = {}
    for v in variants:
        code = barcodes.get(v.id)
        out[v.id] = LabelItem(
            variant_id=v.id,
            name=f"{v.product.name} - {v.name}" if v.name else v.product.name,
            name_bn=v.product.name_bn,
            sku=v.sku,
            barcode=code,
            barcode_format=None if code is None else ("ean13" if ean13_valid(code) else "code128"),
            price=prices[v.id].amount,
        )
    return out


def customer_group_exists(group_id: UUID) -> bool:
    """For `customers` (B2-08): whether a customer group of this shop exists."""
    return CustomerGroup.objects.filter(id=group_id).exists()


def variant_categories(variant_ids: Iterable[UUID]) -> dict[UUID, frozenset[UUID]]:
    """For `promotions` (B1-11): each variant's category and every category above it, so a
    category offer also covers its subcategories. A variant with no category maps to an empty
    set."""
    ids = set(variant_ids)
    if not ids:
        return {}
    own = dict(ProductVariant.objects.filter(id__in=ids).values_list("id", "product__category_id"))
    parents = dict(Category.objects.values_list("id", "parent_id"))
    out: dict[UUID, frozenset[UUID]] = {}
    for variant_id, first in own.items():
        chain: set[UUID] = set()
        category_id: UUID | None = first
        while category_id is not None and category_id not in chain:
            chain.add(category_id)
            category_id = parents.get(category_id)
        out[variant_id] = frozenset(chain)
    return out


def existing_variant_ids(variant_ids: Iterable[UUID]) -> set[UUID]:
    """For `promotions` (B1-11): which of these variants exist in the shop."""
    return set(ProductVariant.objects.filter(id__in=set(variant_ids)).values_list("id", flat=True))


def existing_category_ids(category_ids: Iterable[UUID]) -> set[UUID]:
    """For `promotions` (B1-11): which of these categories exist in the shop."""
    return set(Category.objects.filter(id__in=set(category_ids)).values_list("id", flat=True))


def variant_category(variant_ids: Iterable[UUID]) -> dict[UUID, tuple[UUID | None, str]]:
    """For `reports.sales_breakdown` (B2-12): each variant's own category, id and name, or
    (None, "") when its product has none."""
    rows = ProductVariant.objects.filter(id__in=set(variant_ids)).values_list(
        "id", "product__category_id", "product__category__name"
    )
    return {vid: (cid, name or "") for vid, cid, name in rows}


def active_variant_ids() -> list[UUID]:
    """Active variants of active products, for `reports.top_products` (B2-12): the worst sellers
    include what sold nothing."""
    return list(
        ProductVariant.objects.filter(status="active", product__status="active")
        .order_by("sku")
        .values_list("id", flat=True)
    )
