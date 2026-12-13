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


# Sales report (B2-07) ---------------------------------------------------------------------------


class SalesQuery(serializers.Serializer):
    group_by = serializers.ChoiceField(choices=["day", "week", "month"])
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    branch_id = serializers.UUIDField(
        required=False, allow_null=True, help_text="Default: all yours"
    )
    cashier_id = serializers.UUIDField(required=False, allow_null=True)
    payment_method_id = serializers.UUIDField(required=False, allow_null=True)

    def validate(self, data: dict) -> dict:
        if data["date_to"] < data["date_from"]:
            raise serializers.ValidationError({"date_to": ["Must not be before date_from."]})
        if (data["date_to"] - data["date_from"]).days > 366:
            raise serializers.ValidationError({"date_to": ["At most one year at a time."]})
        return data


class SalesRow(serializers.Serializer):
    period = serializers.DateField(help_text="The day, the Monday of the week, or the 1st")
    bills = serializers.IntegerField()
    sales_total = serializers.DecimalField(**MONEY)
    discount_total = serializers.DecimalField(**MONEY)
    tax_total = serializers.DecimalField(**MONEY)
    returns_total = serializers.DecimalField(**MONEY)
    net_total = serializers.DecimalField(**MONEY)


class SalesTotals(serializers.Serializer):
    bills = serializers.IntegerField()
    sales_total = serializers.DecimalField(**MONEY)
    discount_total = serializers.DecimalField(**MONEY)
    tax_total = serializers.DecimalField(**MONEY)
    returns_total = serializers.DecimalField(**MONEY)
    net_total = serializers.DecimalField(**MONEY)


class MismatchOut(serializers.Serializer):
    variant = DashboardVariant()
    sold = serializers.DecimalField(**QTY, help_text="Base quantity on the bills")
    stock_out = serializers.DecimalField(**QTY, help_text="Base quantity the stock ledger moved")


class SalesChecks(serializers.Serializer):
    stock_matches_sales = serializers.BooleanField(
        help_text="The bills and the stock ledger agree for the range (M7, D-101)"
    )
    mismatches = MismatchOut(many=True)


class SalesReportOut(serializers.Serializer):
    scope = serializers.ChoiceField(choices=["all", "own"])
    rows = SalesRow(many=True)
    totals = SalesTotals()
    checks = SalesChecks(allow_null=True, help_text="Null for own-scope reports")


# Stock report (B2-07) ---------------------------------------------------------------------------


class StockQuery(serializers.Serializer):
    branch_id = serializers.UUIDField(
        required=False, allow_null=True, help_text="Default: all yours"
    )
    category_id = serializers.UUIDField(required=False, allow_null=True)
    as_of = serializers.DateField(required=False, help_text="End of that day; default now")


class StockItem(serializers.Serializer):
    variant = DashboardVariant()
    quantity = serializers.DecimalField(**QTY)
    avg_cost = serializers.DecimalField(**MONEY, allow_null=True, help_text="product.cost.view")
    stock_value = serializers.DecimalField(**MONEY, allow_null=True, help_text="product.cost.view")
    expiry_status = serializers.ChoiceField(
        choices=["expired", "expiring", "ok"],
        allow_null=True,
        help_text="Of the earliest batch with stock; null for items without expiry",
    )
    earliest_expiry = serializers.DateField(allow_null=True)


class StockReportOut(serializers.Serializer):
    as_of = serializers.DateField(allow_null=True)
    items = StockItem(many=True)
    total_value = serializers.DecimalField(**MONEY, allow_null=True)
