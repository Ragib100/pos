"""Request and response shapes of the promotion and coupon operations (API.md 4.14, B1-11).
Money is a decimal string (rule 4); an offer's `config` keeps its amounts as strings too."""

from rest_framework import serializers

MONEY = {"max_digits": 14, "decimal_places": 2}
QTY = {"max_digits": 14, "decimal_places": 3}
STATUSES = [("active", "Active"), ("inactive", "Inactive")]


class NamedRef(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()


# Promotions -------------------------------------------------------------------------------------


class TargetIn(serializers.Serializer):
    variant_id = serializers.UUIDField(required=False, allow_null=True)
    category_id = serializers.UUIDField(required=False, allow_null=True)
    branch_id = serializers.UUIDField(required=False, allow_null=True)


class TargetOut(serializers.Serializer):
    variant_id = serializers.UUIDField(allow_null=True)
    category_id = serializers.UUIDField(allow_null=True)
    branch_id = serializers.UUIDField(allow_null=True)


class PromotionIn(serializers.Serializer):
    name = serializers.CharField(max_length=200)
    promo_type = serializers.ChoiceField(choices=["percent", "fixed", "bogo", "min_purchase"])
    scope = serializers.ChoiceField(choices=["item", "category", "bill"])
    config = serializers.JSONField(
        help_text="percent: {percent}; fixed: {amount}; bogo: {buy_qty, free_qty}; "
        "min_purchase: {min_amount, percent or amount}. Amounts as decimal strings."
    )
    starts_at = serializers.DateTimeField()
    ends_at = serializers.DateTimeField(required=False, allow_null=True)
    schedule = serializers.JSONField(
        required=False,
        allow_null=True,
        help_text="{weekdays: [1 (Monday) .. 7], from_time: HH:MM, to_time: HH:MM}, in the "
        "shop's time zone",
    )
    priority = serializers.IntegerField(min_value=0, max_value=1_000_000)
    is_stackable = serializers.BooleanField(required=False)
    status = serializers.ChoiceField(choices=STATUSES, required=False)
    targets = TargetIn(many=True, required=False)


class PromotionPatch(PromotionIn):
    def __init__(self, *args: object, **kwargs: object) -> None:
        super().__init__(*args, **kwargs)  # type: ignore[arg-type]
        for field in self.fields.values():
            field.required = False


class PromotionOut(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()
    promo_type = serializers.CharField()
    scope = serializers.CharField()
    config = serializers.JSONField()
    starts_at = serializers.DateTimeField()
    ends_at = serializers.DateTimeField(allow_null=True)
    schedule = serializers.JSONField(allow_null=True)
    priority = serializers.IntegerField()
    is_stackable = serializers.BooleanField()
    status = serializers.CharField()
    is_automatic = serializers.BooleanField(
        help_text="False once the promotion has a coupon: then it applies only with one"
    )
    targets = TargetOut(many=True)
    created_at = serializers.DateTimeField()
    updated_at = serializers.DateTimeField()


class PromotionQuery(serializers.Serializer):
    status = serializers.ChoiceField(choices=STATUSES, required=False)
    active_on = serializers.DateField(required=False, help_text="On at some time that day")
    q = serializers.CharField(required=False, max_length=100, help_text="Part of the name")


class ActivePromotionOut(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()
    promo_type = serializers.CharField()
    scope = serializers.CharField()
    ends_at = serializers.DateTimeField(allow_null=True)


class ActiveQuery(serializers.Serializer):
    branch_id = serializers.UUIDField(required=False, help_text="Default: the session's branch")


# Coupons ----------------------------------------------------------------------------------------


class CouponIn(serializers.Serializer):
    promotion_id = serializers.UUIDField()
    code = serializers.CharField(max_length=50, help_text="Stored upper-case")
    usage_limit = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    per_customer_limit = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    valid_from = serializers.DateTimeField(required=False, allow_null=True)
    expires_at = serializers.DateTimeField(required=False, allow_null=True)
    status = serializers.ChoiceField(choices=STATUSES, required=False)


class CouponPatch(CouponIn):
    def __init__(self, *args: object, **kwargs: object) -> None:
        super().__init__(*args, **kwargs)  # type: ignore[arg-type]
        for field in self.fields.values():
            field.required = False


class CouponOut(serializers.Serializer):
    id = serializers.UUIDField()
    promotion = NamedRef()
    code = serializers.CharField()
    usage_limit = serializers.IntegerField(allow_null=True)
    per_customer_limit = serializers.IntegerField(allow_null=True)
    used_count = serializers.IntegerField()
    valid_from = serializers.DateTimeField(allow_null=True)
    expires_at = serializers.DateTimeField(allow_null=True)
    status = serializers.CharField()
    created_at = serializers.DateTimeField()


class CouponQuery(serializers.Serializer):
    promotion_id = serializers.UUIDField(required=False)
    status = serializers.ChoiceField(choices=STATUSES, required=False)
    q = serializers.CharField(required=False, max_length=50, help_text="Part of the code")


class ValidateLineIn(serializers.Serializer):
    variant_id = serializers.UUIDField()
    unit_id = serializers.UUIDField()
    quantity = serializers.DecimalField(**QTY)


class ValidateIn(serializers.Serializer):
    code = serializers.CharField(max_length=50)
    customer_id = serializers.UUIDField(required=False, allow_null=True)
    lines = ValidateLineIn(many=True, required=False)


class ValidateOut(serializers.Serializer):
    valid = serializers.BooleanField()
    promotion = NamedRef(allow_null=True)
    estimated_discount = serializers.DecimalField(
        **MONEY, allow_null=True, help_text="With lines: what the coupon takes off them"
    )
    reason_code = serializers.CharField(
        allow_null=True,
        help_text="NOT_FOUND, INACTIVE, NOT_STARTED, NOT_NOW, EXPIRED, USED_UP, "
        "CUSTOMER_REQUIRED, CUSTOMER_LIMIT or NOT_APPLICABLE",
    )


class RedemptionOut(serializers.Serializer):
    sale_id = serializers.UUIDField()
    customer = NamedRef(allow_null=True)
    redeemed_at = serializers.DateTimeField()
