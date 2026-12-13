"""Request and response shapes of the shop admin operations (API.md 4.4)."""

from decimal import Decimal

from rest_framework import serializers

from apps.accounts.models import Branch, Membership, Register


class BranchIn(serializers.Serializer):
    code = serializers.CharField(max_length=10)
    name = serializers.CharField(max_length=200)
    address = serializers.CharField(required=False, allow_blank=True)
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True)
    bin_number = serializers.CharField(max_length=20, required=False, allow_blank=True)
    status = serializers.ChoiceField(choices=Branch.Status.choices, required=False)


class BranchOut(serializers.Serializer):
    id = serializers.UUIDField()
    code = serializers.CharField()
    name = serializers.CharField()
    address = serializers.CharField()
    phone = serializers.CharField()
    bin_number = serializers.CharField()
    status = serializers.CharField()


class BranchQuery(serializers.Serializer):
    status = serializers.ChoiceField(choices=Branch.Status.choices, required=False)
    q = serializers.CharField(required=False, allow_blank=True)


class RegisterIn(serializers.Serializer):
    branch_id = serializers.UUIDField()
    code = serializers.CharField(max_length=10)
    name = serializers.CharField(max_length=100)
    status = serializers.ChoiceField(choices=Register.Status.choices, required=False)


class RegisterOut(serializers.Serializer):
    id = serializers.UUIDField()
    branch_id = serializers.UUIDField()
    code = serializers.CharField()
    name = serializers.CharField()
    status = serializers.CharField()


class RegisterCreated(RegisterOut):
    device_code = serializers.CharField(help_text="Shown once; only its hash is stored (D-033)")


class DeviceCodeOut(serializers.Serializer):
    device_code = serializers.CharField(help_text="Shown once; the old code stops working")


class RegisterQuery(serializers.Serializer):
    branch_id = serializers.UUIDField(required=False)
    status = serializers.ChoiceField(choices=Register.Status.choices, required=False)


class Grant(serializers.Serializer):
    code = serializers.CharField(max_length=100)
    requires_approval = serializers.BooleanField(required=False, default=False)


class RoleIn(serializers.Serializer):
    name = serializers.CharField(max_length=100)
    max_discount_percent = serializers.DecimalField(
        max_digits=7, decimal_places=4, min_value=0, max_value=100, required=False
    )
    permissions = Grant(many=True)


class RoleOut(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()
    is_owner = serializers.BooleanField()
    is_system = serializers.BooleanField()
    max_discount_percent = serializers.DecimalField(max_digits=7, decimal_places=4)
    permissions = Grant(many=True, source="grants")


class PermissionOut(serializers.Serializer):
    code = serializers.CharField()
    description = serializers.CharField()
    area = serializers.CharField()


class MemberCreate(serializers.Serializer):
    full_name = serializers.CharField(max_length=200)
    phone = serializers.CharField(max_length=20)
    email = serializers.EmailField(required=False, allow_null=True, default=None)
    password = serializers.CharField(
        max_length=128,
        required=False,
        allow_blank=True,
        trim_whitespace=False,
        default="",
        help_text="Needed only for a new account; an existing account keeps its password.",
    )
    role_id = serializers.UUIDField()
    all_branches = serializers.BooleanField(required=False, default=False)
    branch_ids = serializers.ListField(child=serializers.UUIDField(), required=False, default=list)
    pin = serializers.RegexField(r"^\d{4,6}$", required=False, allow_blank=True)


class MemberUpdate(serializers.Serializer):
    role_id = serializers.UUIDField(required=False)
    all_branches = serializers.BooleanField(required=False)
    branch_ids = serializers.ListField(child=serializers.UUIDField(), required=False)
    status = serializers.ChoiceField(
        choices=[Membership.Status.ACTIVE, Membership.Status.SUSPENDED], required=False
    )


class _MemberUser(serializers.Serializer):
    id = serializers.UUIDField()
    full_name = serializers.CharField()
    phone = serializers.CharField()
    email = serializers.EmailField(allow_null=True)


class _Ref(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()


class MemberOut(serializers.Serializer):
    id = serializers.UUIDField()
    user = _MemberUser()
    role = _Ref()
    all_branches = serializers.BooleanField()
    branches = _Ref(many=True, source="branch_list")
    status = serializers.CharField()
    has_pin = serializers.BooleanField()
    pin_locked_until = serializers.DateTimeField(allow_null=True)
    joined_at = serializers.DateTimeField()


class MemberQuery(serializers.Serializer):
    role_id = serializers.UUIDField(required=False)
    branch_id = serializers.UUIDField(required=False)
    status = serializers.ChoiceField(choices=Membership.Status.choices, required=False)
    q = serializers.CharField(required=False, allow_blank=True)


class MemberPin(serializers.Serializer):
    pin = serializers.RegexField(r"^\d{4,6}$", help_text="4 to 6 digits")


# ---- Shop, settings and terms (API.md 4.4, B2-01) -------------------------------------------


class _Money(serializers.DecimalField):
    """A decimal kept as a string in `shops.settings` (rule 4: never a float)."""

    def run_validation(self, data: object = serializers.empty) -> str | None:
        value = super().run_validation(data)  # parsed and range-checked as a Decimal
        return None if value is None else str(value)


class LoyaltyRule(serializers.Serializer):
    points_per_amount = _Money(
        max_digits=14,
        decimal_places=2,
        min_value=Decimal("0.01"),
        help_text="Taka paid for one point (default 100.00, D-050)",
    )
    point_value = _Money(
        max_digits=14,
        decimal_places=2,
        min_value=Decimal("0.01"),
        help_text="Taka one point is worth when paying (default 1.00)",
    )


class ScaleBarcode(serializers.Serializer):
    """D-046: one weighing-scale EAN-13 format per shop."""

    prefix = serializers.RegexField(r"^\d{2}$", help_text="Two digits, not 20")
    item_digits = serializers.IntegerField(min_value=1, max_value=7)
    value_type = serializers.ChoiceField(choices=["weight", "price"])
    value_digits = serializers.IntegerField(min_value=1, max_value=7)

    def validate(self, data: dict) -> dict:
        if data["prefix"] == "20":
            raise serializers.ValidationError({"prefix": ["20 is kept for in-store barcodes."]})
        if len(data["prefix"]) + data["item_digits"] + data["value_digits"] != 12:
            raise serializers.ValidationError(
                "Prefix, item and value digits must make 12 digits (plus the check digit)."
            )
        return data


class ShopSettings(serializers.Serializer):
    return_days = serializers.IntegerField(min_value=0, max_value=365)
    stock_policy = serializers.ChoiceField(choices=["block", "warn_allow", "allow"])
    idle_lock_minutes = serializers.IntegerField(min_value=1, max_value=120)
    service_charge_percent = _Money(
        max_digits=5, decimal_places=2, min_value=Decimal("0"), max_value=Decimal("100")
    )
    loyalty_rule = LoyaltyRule()
    digits = serializers.ChoiceField(choices=["bn", "en"])
    expiry_warning_days = serializers.IntegerField(min_value=0, max_value=365)
    scale_barcode = ScaleBarcode(allow_null=True)
    vat_regime = serializers.ChoiceField(
        choices=["standard", "reduced_no_credit", "turnover_tax", "exempt"]
    )
    turnover_tax_percent = _Money(
        max_digits=5, decimal_places=2, min_value=Decimal("0"), max_value=Decimal("100")
    )
    approval_minutes = serializers.IntegerField(
        min_value=1, max_value=60, help_text="How long a manager's approval stays usable (D-083)"
    )
    # Added in B1-12; optional in the schema so older clients that send the whole set still work.
    due_alert_days = serializers.IntegerField(
        min_value=1,
        max_value=365,
        required=False,
        help_text="Days before an unpaid customer due raises an alert",
    )
    cash_difference_alert = _Money(
        max_digits=14,
        decimal_places=2,
        min_value=Decimal("0"),
        required=False,
        help_text="A shift closing further off than this many taka raises an alert",
    )


class Modules(serializers.Serializer):
    batch_expiry = serializers.BooleanField(required=False)
    variants = serializers.BooleanField(required=False)
    weighted = serializers.BooleanField(required=False)
    combos = serializers.BooleanField(required=False)
    credit_sales = serializers.BooleanField(required=False)
    loyalty = serializers.BooleanField(required=False)


class ModulesRequest(serializers.Serializer):
    enabled_modules = Modules()


class ShopOut(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()
    name_bn = serializers.CharField()
    bin_number = serializers.CharField()
    phone = serializers.CharField()
    email = serializers.CharField()
    currency_code = serializers.CharField()
    timezone = serializers.CharField()
    default_language = serializers.CharField()
    enabled_modules = serializers.DictField(child=serializers.BooleanField())
    status = serializers.CharField()
    terms_version = serializers.CharField(help_text="The version this shop accepted, or empty")
    current_terms_version = serializers.CharField(help_text="The version owners must accept")


class ShopUpdate(serializers.Serializer):
    name = serializers.CharField(max_length=200, required=False)
    name_bn = serializers.CharField(max_length=200, required=False, allow_blank=True)
    bin_number = serializers.CharField(max_length=20, required=False, allow_blank=True)
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True)
    email = serializers.EmailField(required=False, allow_blank=True)


class TermsRequest(serializers.Serializer):
    terms_version = serializers.CharField(max_length=20)


class ShopTypeOut(serializers.Serializer):
    id = serializers.UUIDField()
    code = serializers.CharField()
    name = serializers.CharField()
    default_modules = serializers.DictField(child=serializers.BooleanField())
    default_attributes = serializers.ListField(child=serializers.DictField())
    default_settings = serializers.DictField()


class ShopTypeUpdate(serializers.Serializer):
    name = serializers.CharField(max_length=100, required=False)
    default_modules = Modules(required=False)
    default_attributes = serializers.ListField(child=serializers.DictField(), required=False)
    default_settings = serializers.DictField(required=False)

    def validate_default_settings(self, value: dict) -> dict:
        """The shop-setting keys must be valid settings; other keys (units, tax) are catalog
        defaults kept as given."""
        shop_keys = {k: v for k, v in value.items() if k in ShopSettings().fields}
        checked = ShopSettings(data=shop_keys, partial=True)
        checked.is_valid(raise_exception=True)
        return {**value, **checked.validated_data}
