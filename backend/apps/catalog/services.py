"""Write operations of the catalog app. Other apps call these, never its models directly."""

from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Any
from uuid import UUID

from django.conf import settings
from django.db import IntegrityError, models, transaction

from apps.accounts.selectors import shop_type_attributes
from apps.audit.services import record
from apps.catalog.models import (
    AttributeDefinition,
    BranchVariant,
    Category,
    ComboItem,
    CustomerGroup,
    GroupPrice,
    Product,
    ProductVariant,
    TaxRate,
    Unit,
    UnitConversion,
    VariantBarcode,
)
from apps.core import files
from apps.core.models import uuid7

# Names for the unit codes the presets use (D-082). An unknown code gets its code as its name.
KNOWN_UNITS: dict[str, tuple[str, str, bool]] = {
    "pcs": ("Piece", "পিস", False),
    "kg": ("Kilogram", "কেজি", True),
    "g": ("Gram", "গ্রাম", True),
    "litre": ("Litre", "লিটার", True),
    "ml": ("Millilitre", "মিলিলিটার", True),
    "metre": ("Metre", "মিটার", True),
    "dozen": ("Dozen", "ডজন", False),
    "packet": ("Packet", "প্যাকেট", False),
    "box": ("Box", "বক্স", False),
    "strip": ("Strip", "স্ট্রিপ", False),
    "bottle": ("Bottle", "বোতল", False),
    "set": ("Set", "সেট", False),
}

# Preset field types (shop_types.default_attributes) to attribute_definitions.data_type.
PRESET_TYPES = {
    "text": "text",
    "number": "number",
    "date": "date",
    "boolean": "bool",
    "bool": "bool",
    "choice": "select",
    "select": "select",
}


def apply_shop_preset(shop_id: UUID, shop_type_code: str, preset: dict[str, Any]) -> None:
    """The catalog's shop-created step (D-082, registered in settings.SHOP_CREATED_STEPS): give a
    new shop its preset's units, a default VAT rate and its custom product fields. Runs inside
    the shop-creation transaction with the new shop in the context. Safe to run twice."""
    for code in preset.get("units", []):
        name, name_bn, allows_decimal = KNOWN_UNITS.get(code, (code, "", False))
        Unit.objects.get_or_create(
            shop_id=shop_id,
            code=code,
            defaults={"name": name, "name_bn": name_bn, "allows_decimal": allows_decimal},
        )
    tax = preset.get("tax")
    if tax and not TaxRate.objects.filter(shop_id=shop_id).exists():
        rate = Decimal(str(tax.get("default_vat_percent", "15.00")))
        TaxRate.objects.create(
            shop_id=shop_id,
            name=f"VAT {rate.normalize():f}%",
            tax_type=TaxRate.TaxType.STANDARD if rate > 0 else TaxRate.TaxType.ZERO,
            rate_percent=rate,
            is_inclusive=bool(tax.get("prices_include_vat", False)),
        )
    for order, field in enumerate(shop_type_attributes(shop_type_code)):
        AttributeDefinition.objects.get_or_create(
            shop_id=shop_id,
            key=field["key"],
            defaults={
                "label": field.get("label", field["key"]),
                "label_bn": field.get("label_bn", ""),
                "data_type": PRESET_TYPES.get(field.get("type", "text"), "text"),
                "is_required": bool(field.get("required", False)),
                "options": field.get("options"),
                "is_searchable": True,
                "sort_order": order,
            },
        )


# ---- Catalog writes (B2-02 part 2; API.md 4.5) ----------------------------------------------
# Every function runs in the request transaction with the shop in the context (RLS), and writes
# audit rows for price changes and deactivations (API.md 2: "writes to prices are audited").


class Conflict(Exception):
    """A unique value is taken or the record is in use (`CONFLICT`)."""


class InvalidInput(Exception):
    """A business validation problem (`VALIDATION_ERROR`); `field` names the input."""

    def __init__(self, field: str, message: str) -> None:
        super().__init__(message)
        self.field = field


@dataclass(frozen=True)
class Who:
    """Who is changing the catalog, for audit rows."""

    user_id: UUID
    shop_id: UUID
    branch_id: UUID | None = None
    ip_address: str = ""


def _audit(
    who: Who, action: str, entity: str, entity_id: UUID, old: Any = None, new: Any = None
) -> None:
    record(
        action,
        entity,
        entity_id,
        actor_user_id=who.user_id,
        shop_id=who.shop_id,
        branch_id=who.branch_id,
        old_data=old,
        new_data=new,
        ip_address=who.ip_address,
    )


def _money(value: Any) -> str | None:
    return None if value is None else str(Decimal(value).quantize(Decimal("0.01")))


# Small lists (categories, brands, units, tax rates, custom fields) ----------------------------


def ensure_unique(
    model: type[models.Model],
    fields: dict[str, Any],
    exclude: UUID | None = None,
    message: str = "This value is already used.",
) -> None:
    rows = model._default_manager.filter(**fields)
    if exclude is not None:
        rows = rows.exclude(id=exclude)
    if rows.exists():
        raise Conflict(message)


def check_category_parent(category_id: UUID | None, parent_id: UUID | None) -> None:
    """A category cannot be its own parent or sit under one of its own children."""
    seen: set[UUID] = set()
    current = parent_id
    while current is not None:
        if current == category_id or current in seen:
            raise InvalidInput("parent_id", "A category cannot sit inside itself.")
        seen.add(current)
        parent = Category.objects.filter(id=current).values_list("parent_id", flat=True).first()
        current = parent


def delete_if_unused(obj: models.Model, uses: list[tuple[type[models.Model], str]]) -> None:
    """Delete a small-list row only when nothing points at it (CONTRACTS: never hard-delete a
    referenced record)."""
    for model, field in uses:
        if model._default_manager.filter(**{field: obj.pk}).exists():
            raise Conflict("It is still in use. Change those records first.")
    obj.delete()


def check_attribute_definition(data_type: str, options: Any) -> None:
    if data_type == AttributeDefinition.DataType.SELECT:
        if (
            not isinstance(options, list)
            or not options
            or not all(isinstance(o, str) and o for o in options)
        ):
            raise InvalidInput("options", "A choice field needs a list of choices.")


# Product attributes (rule 11, FR-CFG-03) ------------------------------------------------------


def clean_attributes(
    values: dict[str, Any], definitions: dict[str, AttributeDefinition] | None = None
) -> dict[str, Any]:
    """Check product attributes against the shop's custom fields: no unknown keys, required
    fields present, values of the right type. Numbers are kept as strings (no floats). Pass the
    definitions when checking many products at once."""
    if definitions is None:
        definitions = {d.key: d for d in AttributeDefinition.objects.all()}
    unknown = sorted(set(values) - set(definitions))
    if unknown:
        raise InvalidInput("attributes", f"Unknown fields: {', '.join(unknown)}.")
    cleaned: dict[str, Any] = {}
    for key, definition in definitions.items():
        value = values.get(key)
        if value in (None, ""):
            if definition.is_required:
                raise InvalidInput("attributes", f"{definition.label} is required.")
            continue
        kind = definition.data_type
        try:
            if kind == "number":
                cleaned[key] = str(Decimal(str(value)))
            elif kind == "date":
                cleaned[key] = date.fromisoformat(str(value)).isoformat()
            elif kind == "bool":
                if not isinstance(value, bool):
                    raise ValueError
                cleaned[key] = value
            elif kind == "select":
                if value not in (definition.options or []):
                    raise ValueError
                cleaned[key] = value
            else:
                cleaned[key] = str(value)
        except ValueError, ArithmeticError:
            raise InvalidInput("attributes", f"{definition.label} has a wrong value.") from None
    return cleaned


# Products and variants -------------------------------------------------------------------------


def _check_new_codes(variants: list[dict[str, Any]], exclude_variant: UUID | None = None) -> None:
    skus = [v["sku"] for v in variants]
    barcodes = [b for v in variants for b in v.get("barcodes", [])]
    if len(set(skus)) != len(skus) or len(set(barcodes)) != len(barcodes):
        raise Conflict("A SKU or barcode appears twice.")
    taken = ProductVariant.objects.filter(sku__in=skus)
    if exclude_variant is not None:
        taken = taken.exclude(id=exclude_variant)
    if taken.exists():
        raise Conflict("This SKU is already used.")
    if VariantBarcode.objects.filter(barcode__in=barcodes).exists():
        raise Conflict("This barcode is already used.")


def _new_variant(product: Product, fields: dict[str, Any], is_default: bool) -> ProductVariant:
    barcodes = fields.pop("barcodes", [])
    if fields.get("scale_plu") and not product.is_weighted:
        raise InvalidInput("scale_plu", "Only weighted items have a scale code (D-046).")
    variant = ProductVariant.objects.create(
        shop_id=product.shop_id, product=product, is_default=is_default, **fields
    )
    VariantBarcode.objects.bulk_create(
        VariantBarcode(shop_id=product.shop_id, variant=variant, barcode=b) for b in barcodes
    )
    return variant


SINGLE_VARIANT_TYPES = ("simple", "combo", "service")


def create_product(who: Who, fields: dict[str, Any], variants: list[dict[str, Any]]) -> Product:
    """`products.create` with its variants and their barcodes. A simple, combo or service product
    has exactly one variant (its default); a variable product has one or more."""
    kind = fields["product_type"]
    if kind in SINGLE_VARIANT_TYPES and len(variants) != 1:
        raise InvalidInput("variants", "This kind of product has exactly one variant.")
    if not variants:
        raise InvalidInput("variants", "Add at least one variant.")
    _check_new_codes(variants)
    fields["attributes"] = clean_attributes(fields.get("attributes") or {})
    product = Product.objects.create(shop_id=who.shop_id, **fields)
    for v in variants:
        _new_variant(product, dict(v), is_default=kind in SINGLE_VARIANT_TYPES)
    _audit(
        who,
        "product.create",
        "product",
        product.id,
        new={"name": product.name, "skus": [v["sku"] for v in variants]},
    )
    return product


def update_product(who: Who, product: Product, changes: dict[str, Any]) -> Product:
    if "product_type" in changes and changes["product_type"] != product.product_type:
        raise InvalidInput("product_type", "The kind of a product cannot change.")
    if "attributes" in changes:
        changes["attributes"] = clean_attributes(changes["attributes"] or {})
    for key, value in changes.items():
        setattr(product, key, value)
    product.save()
    if changes.get("status") == "inactive":
        _audit(who, "product.deactivate", "product", product.id)
    return product


def deactivate_product(who: Who, product: Product) -> None:
    """`products.delete`: the product and its variants become inactive (never deleted)."""
    product.status = "inactive"
    product.save(update_fields=["status", "updated_at"])
    ProductVariant.objects.filter(product=product).update(status="inactive")
    _audit(who, "product.deactivate", "product", product.id)


def create_variant(who: Who, product: Product, fields: dict[str, Any]) -> ProductVariant:
    """`variants.create`: only a variable product takes more variants."""
    if product.product_type != "variable":
        raise InvalidInput("product_id", "Only a product with variants can have more of them.")
    _check_new_codes([fields])
    variant = _new_variant(product, dict(fields), is_default=False)
    _audit(
        who,
        "variant.create",
        "variant",
        variant.id,
        new={"sku": variant.sku, "sale_price": _money(variant.sale_price)},
    )
    return variant


def update_variant(who: Who, variant: ProductVariant, changes: dict[str, Any]) -> ProductVariant:
    if "sku" in changes:
        ensure_unique(
            ProductVariant, {"sku": changes["sku"]}, variant.id, "This SKU is already used."
        )
    if changes.get("scale_plu"):
        if not variant.product.is_weighted:
            raise InvalidInput("scale_plu", "Only weighted items have a scale code (D-046).")
        ensure_unique(
            ProductVariant,
            {"scale_plu": changes["scale_plu"]},
            variant.id,
            "This scale code is already used.",
        )
    old = {k: _money(getattr(variant, k)) for k in ("cost_price", "sale_price") if k in changes}
    for key, value in changes.items():
        setattr(variant, key, value)
    variant.save()
    new = {k: _money(changes[k]) for k in old}
    if old != new:
        _audit(who, "variant.price_update", "variant", variant.id, old, new)
    return variant


# Barcodes (D-046) -------------------------------------------------------------------------------

IN_STORE_PREFIX = "20"


def ean13_check_digit(first12: str) -> str:
    """EAN-13 check digit: weights 1 and 3 from the left."""
    total = sum(int(d) * (3 if i % 2 else 1) for i, d in enumerate(first12))
    return str((10 - total % 10) % 10)


def add_barcode(variant: ProductVariant, barcode: str, unit_id: UUID | None) -> VariantBarcode:
    ensure_unique(VariantBarcode, {"barcode": barcode}, message="This barcode is already used.")
    return VariantBarcode.objects.create(
        shop_id=variant.shop_id, variant=variant, barcode=barcode, unit_id=unit_id
    )


def generate_barcode(variant: ProductVariant) -> VariantBarcode:
    """`barcodes.generate`: the shop's next in-store EAN-13 code with prefix 20 (D-046)."""
    for _attempt in range(5):
        latest = (
            VariantBarcode.objects.filter(barcode__regex=rf"^{IN_STORE_PREFIX}[0-9]{{11}}$")
            .order_by("-barcode")
            .values_list("barcode", flat=True)
            .first()
        )
        number = int(latest[2:12]) + 1 if latest else 1
        first12 = f"{IN_STORE_PREFIX}{number:010d}"
        try:
            with transaction.atomic():  # another request may take the same number first
                return VariantBarcode.objects.create(
                    shop_id=variant.shop_id,
                    variant=variant,
                    barcode=first12 + ean13_check_digit(first12),
                )
        except IntegrityError:
            continue
    raise Conflict("Could not make a new barcode. Try again.")


# Unit conversions and combos --------------------------------------------------------------------


def add_conversion(
    variant: ProductVariant, unit_id: UUID, factor: Decimal, price: Decimal | None
) -> UnitConversion:
    if unit_id == variant.product.base_unit_id:
        raise InvalidInput("unit_id", "This is already the base unit.")
    ensure_unique(
        UnitConversion,
        {"variant": variant, "unit_id": unit_id},
        message="This variant already has this unit.",
    )
    return UnitConversion.objects.create(
        shop_id=variant.shop_id,
        variant=variant,
        unit_id=unit_id,
        factor_to_base=factor,
        sale_price=price,
    )


def set_combo_items(variant: ProductVariant, items: list[dict[str, Any]]) -> list[ComboItem]:
    """`variants.combo_items_put`: replace a combo's components. A component cannot be a combo
    itself (D-085), which also rules out a combo inside itself."""
    if variant.product.product_type != "combo":
        raise InvalidInput("items", "Only a combo has components.")
    ids = [i["component_variant_id"] for i in items]
    if len(set(ids)) != len(ids):
        raise InvalidInput("items", "A component appears twice.")
    components = {
        c.id: c for c in ProductVariant.objects.select_related("product").filter(id__in=ids)
    }
    for component_id in ids:
        component = components.get(component_id)
        if component is None:
            raise InvalidInput("items", "Unknown component.")
        if component.id == variant.id or component.product.product_type == "combo":
            raise InvalidInput("items", "A combo cannot contain a combo.")
    ComboItem.objects.filter(combo_variant=variant).delete()
    return ComboItem.objects.bulk_create(
        ComboItem(
            shop_id=variant.shop_id,
            combo_variant=variant,
            component_variant_id=i["component_variant_id"],
            quantity=i["quantity"],
        )
        for i in items
    )


# Product images (D-036) -------------------------------------------------------------------------

_IMAGE_KINDS = {b"\x89PNG\r\n\x1a\n": "png", b"\xff\xd8\xff": "jpg"}


def image_kind(content: bytes) -> str | None:
    """ "png" or "jpg" from the file's first bytes (not its name or declared type), else None."""
    for magic, kind in _IMAGE_KINDS.items():
        if content.startswith(magic):
            return kind
    return None


def set_product_image(who: Who, product: Product, content: bytes) -> str:
    """`products.image`: store a PNG or JPEG of up to 2 MB under the shop's folder and replace
    the old one. Returns the storage path."""
    if len(content) > settings.UPLOAD_MAX_BYTES:
        raise InvalidInput("file", "The picture is larger than 2 MB.")
    kind = image_kind(content)
    if kind is None:
        raise InvalidInput("file", "Upload a PNG or JPEG picture.")
    path = files.save(f"{product.shop_id}/products/{product.id}/{uuid7()}.{kind}", content)
    old = product.image_path
    product.image_path = path
    product.save(update_fields=["image_path", "updated_at"])
    transaction.on_commit(lambda: files.delete(old))
    _audit(who, "product.image_update", "product", product.id, {"path": old}, {"path": path})
    return path


def record_import(who: Who, created: int, updated: int) -> None:
    """One audit row per applied product import (rows are not audited one by one)."""
    _audit(who, "product.import", "shop", who.shop_id, new={"created": created, "updated": updated})


# Branch overrides and customer groups (B1-02; API.md 4.5, 4.11; D-087) --------------------------


def put_branch_variant(
    who: Who, branch_id: UUID, variant: ProductVariant, changes: dict[str, Any]
) -> BranchVariant:
    """Create or change a variant's settings at one branch. A null `sale_price` means "use the
    default price". Price changes are audited."""
    row = BranchVariant.objects.select_for_update().filter(branch_id=branch_id, variant=variant)
    current = row.first()
    if current is None:
        current = BranchVariant(shop_id=variant.shop_id, branch_id=branch_id, variant=variant)
    old_price = _money(current.sale_price) if current.pk else None
    for key, value in changes.items():
        setattr(current, key, value)
    current.save()
    new_price = _money(current.sale_price)
    if "sale_price" in changes and old_price != new_price:
        _audit(
            who,
            "branch_variant.price_update",
            "variant",
            variant.id,
            {"branch_id": str(branch_id), "sale_price": old_price},
            {"branch_id": str(branch_id), "sale_price": new_price},
        )
    return current


def save_customer_group(
    who: Who, fields: dict[str, Any], group: CustomerGroup | None = None
) -> CustomerGroup:
    name = fields.get("name", group.name if group else "")
    others = CustomerGroup.objects.filter(name__iexact=name)
    if group is not None:
        others = others.exclude(id=group.id)
    if others.exists():
        raise Conflict("A group with this name exists.")
    if group is None:
        group = CustomerGroup(shop_id=who.shop_id)
    old = {"discount_percent": str(group.discount_percent)} if group.pk else None
    for key, value in fields.items():
        setattr(group, key, value)
    group.save()
    new = {"discount_percent": str(group.discount_percent)}
    if old is not None and old != new:
        _audit(who, "customer_group.discount_update", "customer_group", group.id, old, new)
    return group


def delete_customer_group(who: Who, group: CustomerGroup) -> None:
    """Delete a group nobody is in; its price list goes with it. Customers point at groups from
    a higher layer, so "in use" shows up as the database refusing the delete."""
    group_id, name = group.id, group.name
    try:
        with transaction.atomic():
            group.delete()
    except IntegrityError, models.ProtectedError:
        raise Conflict("Customers are still in this group.") from None
    _audit(who, "customer_group.delete", "customer_group", group_id, {"name": name})


def set_group_prices(
    who: Who, group: CustomerGroup, prices: list[dict[str, Any]]
) -> list[GroupPrice]:
    """Replace the group's price list (`customer_groups.prices_put`). Audited as one change."""
    ids = [p["variant_id"] for p in prices]
    if len(set(ids)) != len(ids):
        raise InvalidInput("prices", "A variant is listed twice.")
    known = set(ProductVariant.objects.filter(id__in=ids).values_list("id", flat=True))
    missing = [str(i) for i in ids if i not in known]
    if missing:
        raise InvalidInput("prices", f"Variants not found in this shop: {', '.join(missing)}.")
    old = {
        str(vid): _money(price)
        for vid, price in GroupPrice.objects.filter(customer_group=group).values_list(
            "variant_id", "price"
        )
    }
    GroupPrice.objects.filter(customer_group=group).delete()
    rows = GroupPrice.objects.bulk_create(
        GroupPrice(
            shop_id=group.shop_id,
            customer_group=group,
            variant_id=p["variant_id"],
            price=p["price"],
        )
        for p in prices
    )
    new = {str(p["variant_id"]): _money(p["price"]) for p in prices}
    if old != new:
        _audit(who, "customer_group.prices_update", "customer_group", group.id, old, new)
    return rows
