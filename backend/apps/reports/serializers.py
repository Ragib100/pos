"""Shapes of the report operations (API.md 4.10). Money is a decimal string (rule 4)."""

from rest_framework import serializers

MONEY = {"max_digits": 14, "decimal_places": 2}
QTY = {"max_digits": 14, "decimal_places": 3}


class DashboardQuery(serializers.Serializer):
    branch_id = serializers.UUIDField(
        required=False, allow_null=True, help_text="Default: all yours"
    )
    date = serializers.DateField(required=False, help_text="Default: today, shop time zone")


class HourTotal(serializers.Serializer):
    hour = serializers.IntegerField(help_text="0 to 23, shop time zone")
    total = serializers.DecimalField(**MONEY)


class MethodAmount(serializers.Serializer):
    method = serializers.CharField()
    amount = serializers.DecimalField(**MONEY)


class DashboardVariant(serializers.Serializer):
    id = serializers.UUIDField()
    sku = serializers.CharField()
    name = serializers.CharField()
    product_name = serializers.CharField()
    unit_code = serializers.CharField()


class LowStockRow(serializers.Serializer):
    branch_id = serializers.UUIDField()
    variant = DashboardVariant()
    quantity = serializers.DecimalField(**QTY)
    min_stock = serializers.DecimalField(**QTY)


class OpenShiftOut(serializers.Serializer):
    id = serializers.UUIDField()
    branch_id = serializers.UUIDField()
    user = serializers.CharField()
    register = serializers.CharField()
    opened_at = serializers.DateTimeField()


class DashboardOut(serializers.Serializer):
    date = serializers.DateField()
    scope = serializers.ChoiceField(
        choices=["all", "own"], help_text="own: only your sales (no sale.view_all)"
    )
    sales_total = serializers.DecimalField(**MONEY)
    bills_count = serializers.IntegerField()
    average_bill = serializers.DecimalField(**MONEY)
    profit = serializers.DecimalField(
        **MONEY, allow_null=True, help_text="Null without report.profit"
    )
    sales_by_hour = HourTotal(many=True)
    payment_split = MethodAmount(many=True)
    low_stock = LowStockRow(many=True, help_text="Empty without stock.view")
    open_shifts = OpenShiftOut(many=True, help_text="Empty without shift.view_all")
