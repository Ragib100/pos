"""Starting data for presets (FR-CFG-01, rule 11, D-082): the permission catalog, the four shop
types and the default roles. Shop types differ only by this data, never by code.

The permission catalog and shop types are written to the database by migrations
(`sync_presets`), only where missing: after that the database is the source, and platform admins
edit shop types through `platform.shop_types.update`. B2-13 finalizes the preset contents.
"""

from typing import Any

# API.md, section 3. (code, description). Owners hold every code.
PERMISSIONS: list[tuple[str, str]] = [
    ("shop.settings.update", "Change shop details and settings"),
    ("branch.manage", "Add and change branches"),
    ("register.manage", "Add and change registers and their device codes"),
    ("role.manage", "Add and change roles"),
    ("member.manage", "Add and change members"),
    ("member.unlock_pin", "Unlock a member's PIN"),
    ("audit.view", "See the audit log"),
    ("catalog.view", "See products"),
    ("catalog.manage", "Add and change products"),
    ("product.price.update", "Change prices"),
    ("product.cost.view", "See cost prices"),
    ("stock.view", "See stock"),
    ("stock.opening", "Enter opening stock"),
    ("stock.adjust", "Adjust stock"),
    ("stock.adjust.approve", "Approve stock adjustments"),
    ("stock.count", "Count stock"),
    ("stock.transfer", "Transfer stock between branches"),
    ("shift.use", "Open and close your own shift"),
    ("shift.view_all", "See every shift"),
    ("cash.move", "Put cash in or take it out of the drawer"),
    ("cash.move.approve", "Approve cash movements"),
    ("sale.create", "Sell"),
    ("sale.discount", "Give manual discounts"),
    ("sale.price_override", "Change a price at the counter"),
    ("sale.void", "Void a sale"),
    ("sale.view_all", "See every sale"),
    ("return.create", "Take returns"),
    ("customer.view", "See customers"),
    ("customer.manage", "Add and change customers"),
    ("customer.credit", "Sell on credit"),
    ("loyalty.adjust", "Adjust loyalty points"),
    ("giftcard.manage", "Issue and manage gift cards"),
    ("supplier.manage", "Add and change suppliers"),
    ("purchase.manage", "Create purchase orders"),
    ("purchase.receive", "Receive goods"),
    ("promotion.manage", "Manage promotions and coupons"),
    ("expense.manage", "Record expenses"),
    ("report.sales", "See sales reports"),
    ("report.profit", "See profit reports"),
    ("report.stock", "See stock reports"),
    ("report.vat", "See VAT reports"),
    ("report.export", "Export reports"),
    ("notification.view", "See notifications"),
    ("data.export", "Export the shop's data"),
]

# REQUIREMENTS 3.3, mapped to codes (D-082). (name, max_discount_percent, [(code, requires
# approval)]). Owners hold every code, so the Owner role lists none. Report scope (own branch,
# own shift) is applied by the reports, not by these codes.
DEFAULT_ROLES: list[tuple[str, int, list[tuple[str, bool]]]] = [
    (
        "Manager",
        100,
        [
            (code, False)
            for code in (
                "branch.manage",
                "register.manage",
                "member.unlock_pin",
                "audit.view",
                "catalog.view",
                "catalog.manage",
                "product.price.update",
                "product.cost.view",
                "stock.view",
                "stock.opening",
                "stock.adjust",
                "stock.adjust.approve",
                "stock.count",
                "shift.use",
                "shift.view_all",
                "cash.move",
                "cash.move.approve",
                "sale.create",
                "sale.discount",
                "sale.price_override",
                "sale.void",
                "sale.view_all",
                "return.create",
                "customer.view",
                "customer.manage",
                "customer.credit",
                "loyalty.adjust",
                "giftcard.manage",
                "supplier.manage",
                "purchase.manage",
                "purchase.receive",
                "promotion.manage",
                "expense.manage",
                "report.sales",
                "report.profit",
                "report.stock",
                "report.vat",
                "report.export",
                "notification.view",
            )
        ],
    ),
    (
        "Cashier",
        0,
        [
            ("catalog.view", False),
            ("stock.view", False),
            ("shift.use", False),
            ("cash.move", True),
            ("sale.create", False),
            ("sale.discount", False),
            ("sale.void", True),
            ("return.create", True),
            ("customer.view", False),
            ("customer.manage", False),
            ("customer.credit", True),
            ("report.sales", False),
            ("notification.view", False),
        ],
    ),
    (
        "Stock keeper",
        0,
        [
            ("catalog.view", False),
            ("catalog.manage", False),
            ("stock.view", False),
            ("stock.opening", False),
            ("stock.adjust", False),
            ("stock.count", False),
            ("supplier.manage", False),
            ("purchase.manage", False),
            ("purchase.receive", False),
            ("report.stock", False),
            ("notification.view", False),
        ],
    ),
]

MODULES = ("batch_expiry", "variants", "weighted", "combos", "credit_sales", "loyalty")

# Every shop setting with its starting value (API.md settings.get; D-025, D-043, D-046, D-047,
# D-050, D-060). Shop types override some of them.
BASE_SETTINGS: dict[str, Any] = {
    "return_days": 7,
    "stock_policy": "warn_allow",
    "idle_lock_minutes": 5,
    "service_charge_percent": "0.00",
    "loyalty_rule": {"points_per_amount": "100.00", "point_value": "1.00"},
    "digits": "bn",
    "expiry_warning_days": 30,
    "scale_barcode": None,
    "vat_regime": "standard",
    "turnover_tax_percent": "4.00",
    "approval_minutes": 5,  # how long a manager's approval stays usable (D-083)
    "due_alert_days": 30,  # a customer due older than this raises an alert (B1-12, D-095)
    "cash_difference_alert": "0.00",  # a shift closing further off than this raises an alert
}

# Which permission code lets a role approve each approval action (D-083). Owners approve all.
APPROVAL_CODES: dict[str, str] = {
    "discount_over_limit": "sale.discount",
    "void_sale": "sale.void",
    "payment_failed": "sale.void",
    "return": "return.create",
    "return_window": "return.create",
    "credit_limit": "customer.credit",
    "stock_adjustment": "stock.adjust.approve",
    "stock_count": "stock.adjust.approve",
    "cash_out": "cash.move.approve",
    "supplier_payment": "supplier.manage",
    "supplier_overpay": "supplier.manage",
    "purchase_return": "purchase.manage",
}


def _attr(key: str, label: str, label_bn: str, kind: str = "text", **extra: Any) -> dict[str, Any]:
    return {"key": key, "label": label, "label_bn": label_bn, "type": kind, **extra}


# Catalog defaults travel with the type for the catalog's own "shop created" step (D-082):
# units and the default VAT rate (15%, the standard rate; confirm with gate G8).
_TAX = {"default_vat_percent": "15.00", "prices_include_vat": True}

SHOP_TYPES: dict[str, dict[str, Any]] = {
    "generic": {
        "name": "Generic shop",
        "default_modules": {m: m == "credit_sales" for m in MODULES},
        "default_attributes": [],
        "default_settings": {
            **BASE_SETTINGS,
            "units": ["pcs", "box", "packet"],
            "tax": _TAX,
        },
    },
    "grocery": {
        "name": "Grocery",
        "default_modules": {
            m: m in ("weighted", "batch_expiry", "combos", "credit_sales") for m in MODULES
        },
        "default_attributes": [_attr("origin", "Origin", "উৎস")],
        "default_settings": {
            **BASE_SETTINGS,
            "units": ["pcs", "kg", "g", "litre", "ml", "dozen", "packet"],
            "tax": _TAX,
        },
    },
    "pharmacy": {
        "name": "Pharmacy",
        "default_modules": {m: m in ("batch_expiry", "credit_sales") for m in MODULES},
        "default_attributes": [
            _attr("generic_name", "Generic name", "জেনেরিক নাম", required=True),
            _attr("strength", "Strength", "শক্তি"),
            _attr(
                "dosage_form",
                "Dosage form",
                "ডোজের ধরন",
                "choice",
                options=["tablet", "capsule", "syrup", "injection", "cream", "drops", "other"],
            ),
            _attr("manufacturer", "Manufacturer", "প্রস্তুতকারক"),
            _attr("prescription_required", "Prescription needed", "প্রেসক্রিপশন দরকার", "boolean"),
        ],
        "default_settings": {
            **BASE_SETTINGS,
            "stock_policy": "block",  # D-025
            "units": ["pcs", "strip", "box", "bottle"],
            "tax": _TAX,
        },
    },
    "clothing": {
        "name": "Clothing",
        "default_modules": {m: m in ("variants", "credit_sales") for m in MODULES},
        "default_attributes": [
            _attr("fabric", "Fabric", "কাপড়"),
            _attr("gender", "For", "কার জন্য", "choice", options=["men", "women", "kids", "unisex"]),
        ],
        "default_settings": {
            **BASE_SETTINGS,
            "units": ["pcs", "set", "metre"],
            "tax": _TAX,
        },
    },
}


def add_missing_settings(apps: Any, schema_editor: Any = None) -> None:
    """Migration step: give every shop type the shop-setting keys it lacks, with the starting
    value, so platform admins see and can change them. Existing values are kept."""
    shop_type_model = apps.get_model("accounts", "ShopType")
    for shop_type in shop_type_model.objects.all():
        missing = {k: v for k, v in BASE_SETTINGS.items() if k not in shop_type.default_settings}
        if missing:
            shop_type.default_settings = {**shop_type.default_settings, **missing}
            shop_type.save(update_fields=["default_settings"])


def sync_presets(apps: Any, schema_editor: Any = None) -> None:
    """Migration step: add missing permission codes and shop types. Existing rows are left as
    they are, since the database is the source once they exist."""
    permission_model = apps.get_model("accounts", "Permission")
    for code, description in PERMISSIONS:
        permission_model.objects.get_or_create(code=code, defaults={"description": description})
    shop_type_model = apps.get_model("accounts", "ShopType")
    for code, preset in SHOP_TYPES.items():
        shop_type_model.objects.get_or_create(code=code, defaults=preset)
