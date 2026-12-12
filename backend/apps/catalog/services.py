"""Write operations of the catalog app. Other apps call these, never its models directly."""

from decimal import Decimal
from typing import Any
from uuid import UUID

from apps.accounts.selectors import shop_type_attributes
from apps.catalog.models import AttributeDefinition, TaxRate, Unit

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
