"""Request and response shapes of the inventory operations (API.md 4.6). Quantities and money
are decimal strings (rule 4)."""

from decimal import Decimal

from rest_framework import serializers

MONEY = {"max_digits": 14, "decimal_places": 2}
QTY = {"max_digits": 14, "decimal_places": 3}


class VariantRef(serializers.Serializer):
    id = serializers.UUIDField()
    sku = serializers.CharField()
    name = serializers.CharField()
    product_id = serializers.UUIDField()
    product_name = serializers.CharField()
    product_name_bn = serializers.CharField()
    unit_code = serializers.CharField()


class BatchRef(serializers.Serializer):
    id = serializers.UUIDField()
    batch_no = serializers.CharField()
    expiry_date = serializers.DateField(allow_null=True)


class UserRef(serializers.Serializer):
    id = serializers.UUIDField()
    full_name = serializers.CharField()


# Reasons ---------------------------------------------------------------------------------------


class ReasonIn(serializers.Serializer):
    name = serializers.CharField(max_length=100)
    name_bn = serializers.CharField(max_length=100, required=False, allow_blank=True)


class ReasonOut(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()
    name_bn = serializers.CharField()


# Adjustments -----------------------------------------------------------------------------------


class AdjustmentItemIn(serializers.Serializer):
    variant_id = serializers.UUIDField()
    batch_id = serializers.UUIDField(required=False, allow_null=True)
    quantity_delta = serializers.DecimalField(**QTY)

    def validate_quantity_delta(self, value: Decimal) -> Decimal:
        if value == 0:
            raise serializers.ValidationError("Must not be zero.")
        return value


class AdjustmentIn(serializers.Serializer):
    branch_id = serializers.UUIDField(required=False, help_text="Default: the session's branch")
    reason_id = serializers.UUIDField()
    note = serializers.CharField(required=False, allow_blank=True, max_length=1000)
    items = AdjustmentItemIn(many=True, allow_empty=False, max_length=500)


class AdjustmentItemOut(serializers.Serializer):
    id = serializers.UUIDField()
    variant = VariantRef()
    batch = BatchRef(allow_null=True)
    quantity_delta = serializers.DecimalField(**QTY)


class AdjustmentOut(serializers.Serializer):
    id = serializers.UUIDField()
    branch_id = serializers.UUIDField()
    adjustment_no = serializers.CharField()
    adjustment_type = serializers.ChoiceField(choices=["adjustment", "opening"])
    status = serializers.ChoiceField(choices=["draft", "posted"])
    reason = ReasonOut(allow_null=True)
    note = serializers.CharField()
    created_by = UserRef()
    approved_by = UserRef(allow_null=True)
    created_at = serializers.DateTimeField()
    posted_at = serializers.DateTimeField(allow_null=True)
    items = AdjustmentItemOut(many=True)


class AdjustmentQuery(serializers.Serializer):
    branch_id = serializers.UUIDField(required=False)
    status = serializers.ChoiceField(choices=["draft", "posted"], required=False)
    date_from = serializers.DateField(required=False)
    date_to = serializers.DateField(required=False, help_text="Inclusive")


class ApprovalIn(serializers.Serializer):
    approval_id = serializers.UUIDField(required=False, allow_null=True)


# Opening stock ---------------------------------------------------------------------------------


class OpeningItemIn(serializers.Serializer):
    variant_id = serializers.UUIDField()
    quantity = serializers.DecimalField(**QTY, min_value=Decimal("0.001"))
    unit_cost = serializers.DecimalField(**MONEY, min_value=Decimal("0"))
    unit_id = serializers.UUIDField(
        required=False, allow_null=True, help_text="A pack unit; quantity and cost are per pack"
    )
    batch_no = serializers.CharField(required=False, allow_blank=True, max_length=64)
    expiry_date = serializers.DateField(required=False, allow_null=True)
    manufactured_date = serializers.DateField(required=False, allow_null=True)


class OpeningIn(serializers.Serializer):
    client_request_id = serializers.CharField(max_length=64)
    branch_id = serializers.UUIDField(required=False, help_text="Default: the session's branch")
    items = OpeningItemIn(many=True, allow_empty=False, max_length=1000)


class OpeningOut(serializers.Serializer):
    adjustment_id = serializers.UUIDField()
    adjustment_no = serializers.CharField()
    movements_created = serializers.IntegerField()


# Counts ----------------------------------------------------------------------------------------


class CountIn(serializers.Serializer):
    branch_id = serializers.UUIDField(required=False, help_text="Default: the session's branch")
    category_id = serializers.UUIDField(required=False, help_text="Count only this category")


class CountItemOut(serializers.Serializer):
    id = serializers.UUIDField()
    variant = VariantRef()
    batch = BatchRef(allow_null=True)
    system_qty = serializers.DecimalField(**QTY)
    counted_qty = serializers.DecimalField(**QTY, allow_null=True)


class CountOut(serializers.Serializer):
    id = serializers.UUIDField()
    branch_id = serializers.UUIDField()
    status = serializers.ChoiceField(choices=["in_progress", "completed"])
    started_by = UserRef()
    started_at = serializers.DateTimeField()
    completed_at = serializers.DateTimeField(allow_null=True)
    items = CountItemOut(many=True)


class CountQuery(serializers.Serializer):
    branch_id = serializers.UUIDField(required=False)
    status = serializers.ChoiceField(choices=["in_progress", "completed"], required=False)


class CountedIn(serializers.Serializer):
    item_id = serializers.UUIDField()
    counted_qty = serializers.DecimalField(**QTY, min_value=Decimal("0"))


class CountedItemsIn(serializers.Serializer):
    items = CountedIn(many=True, allow_empty=False)


# Stock reads -----------------------------------------------------------------------------------


class LevelsQuery(serializers.Serializer):
    branch_id = serializers.UUIDField(required=False, help_text="Default: the session's branch")
    variant_id = serializers.UUIDField(required=False)
    product_id = serializers.UUIDField(required=False)
    category_id = serializers.UUIDField(required=False)
    q = serializers.CharField(required=False, allow_blank=True, max_length=100)
    low_stock = serializers.BooleanField(required=False, default=False)
    expiring_within_days = serializers.IntegerField(required=False, min_value=0, max_value=3650)
    include_zero = serializers.BooleanField(required=False, default=False)


class LevelOut(serializers.Serializer):
    variant = VariantRef()
    batch = BatchRef(allow_null=True)
    quantity_on_hand = serializers.DecimalField(**QTY)
    min_stock = serializers.DecimalField(**QTY, allow_null=True)
    avg_cost = serializers.DecimalField(**MONEY, allow_null=True, help_text="product.cost.view")
    stock_value = serializers.DecimalField(**MONEY, allow_null=True, help_text="product.cost.view")


class StockLookupQuery(serializers.Serializer):
    variant_id = serializers.UUIDField()


class LookupBatchOut(serializers.Serializer):
    batch_id = serializers.UUIDField()
    batch_no = serializers.CharField()
    expiry_date = serializers.DateField(allow_null=True)
    quantity = serializers.DecimalField(**QTY)


class StockLookupOut(serializers.Serializer):
    variant_id = serializers.UUIDField()
    quantity_on_hand = serializers.DecimalField(**QTY)
    batches = LookupBatchOut(many=True, help_text="First-expiring first")


class BatchesQuery(serializers.Serializer):
    variant_id = serializers.UUIDField(required=False)
    branch_id = serializers.UUIDField(required=False, help_text="Default: the session's branch")
    expiring_within_days = serializers.IntegerField(required=False, min_value=0, max_value=3650)
    expired = serializers.BooleanField(required=False, allow_null=True, default=None)


class BatchOut(serializers.Serializer):
    batch_id = serializers.UUIDField()
    variant = VariantRef()
    batch_no = serializers.CharField()
    expiry_date = serializers.DateField(allow_null=True)
    quantity = serializers.DecimalField(**QTY)
    days_to_expiry = serializers.IntegerField(allow_null=True)


class MovementsQuery(serializers.Serializer):
    variant_id = serializers.UUIDField(required=False)
    branch_id = serializers.UUIDField(required=False)
    movement_type = serializers.CharField(required=False, max_length=20)
    date_from = serializers.DateField(required=False)
    date_to = serializers.DateField(required=False, help_text="Inclusive")


class MovementOut(serializers.Serializer):
    id = serializers.UUIDField()
    branch_id = serializers.UUIDField()
    variant = VariantRef()
    batch = BatchRef(allow_null=True)
    movement_type = serializers.CharField()
    quantity_delta = serializers.DecimalField(**QTY)
    unit_cost = serializers.DecimalField(**MONEY, allow_null=True, help_text="product.cost.view")
    reference_type = serializers.CharField()
    reference_id = serializers.UUIDField(allow_null=True)
    created_by = UserRef()
    created_at = serializers.DateTimeField()
