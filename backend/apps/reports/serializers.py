"""Shapes of the report operations (API.md 4.10). Money is a decimal string (rule 4)."""

from rest_framework import serializers

MONEY = {"max_digits": 14, "decimal_places": 2}
QTY = {"max_digits": 14, "decimal_places": 3}


def check_range(data: dict) -> dict:
    if data["date_to"] < data["date_from"]:
        raise serializers.ValidationError({"date_to": ["Must not be before date_from."]})
    if (data["date_to"] - data["date_from"]).days > 366:
        raise serializers.ValidationError({"date_to": ["At most one year at a time."]})
    return data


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
        return check_range(data)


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


# Full reports (B2-12, API.md 4.15, D-106) -------------------------------------------------------


class RangeQuery(serializers.Serializer):
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    branch_id = serializers.UUIDField(
        required=False, allow_null=True, help_text="Default: all yours"
    )

    def validate(self, data: dict) -> dict:
        return check_range(data)


class BreakdownQuery(RangeQuery):
    by = serializers.ChoiceField(
        choices=["product", "category", "cashier", "branch", "payment_method"]
    )


class BreakdownRow(serializers.Serializer):
    key = serializers.CharField(
        allow_null=True, help_text="Variant, category, user, branch or payment method id"
    )
    label = serializers.CharField()
    code = serializers.CharField(
        allow_blank=True, help_text="SKU, branch code or payment method code; empty otherwise"
    )
    bills = serializers.IntegerField(help_text="Bills with this row in them")
    quantity = serializers.DecimalField(
        **QTY, allow_null=True, help_text="Base quantity sold; null by payment method"
    )
    sales_total = serializers.DecimalField(
        **MONEY,
        help_text="Line totals (product, category), bill totals (cashier, branch) or money taken "
        "(payment method)",
    )
    discount_total = serializers.DecimalField(
        **MONEY, allow_null=True, help_text="Null by payment method"
    )
    profit = serializers.DecimalField(
        **MONEY,
        allow_null=True,
        help_text="Without VAT and SD, less cost (D-100); null without report.profit and by "
        "payment method",
    )


class BreakdownTotals(serializers.Serializer):
    quantity = serializers.DecimalField(**QTY, allow_null=True)
    sales_total = serializers.DecimalField(**MONEY)
    discount_total = serializers.DecimalField(**MONEY, allow_null=True)
    profit = serializers.DecimalField(**MONEY, allow_null=True)


class BreakdownOut(serializers.Serializer):
    by = serializers.CharField()
    scope = serializers.ChoiceField(choices=["all", "own"])
    rows = BreakdownRow(many=True)
    totals = BreakdownTotals()


class TopQuery(RangeQuery):
    order = serializers.ChoiceField(choices=["best", "worst"])
    limit = serializers.IntegerField(required=False, min_value=1, max_value=100, default=10)


class TopRow(serializers.Serializer):
    variant = DashboardVariant()
    quantity_sold = serializers.DecimalField(**QTY, help_text="Base units")
    sales_total = serializers.DecimalField(**MONEY)


class ExpenseLine(serializers.Serializer):
    category_id = serializers.UUIDField()
    category = serializers.CharField()
    amount = serializers.DecimalField(**MONEY)


class ProfitLossOut(serializers.Serializer):
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    sales = serializers.DecimalField(**MONEY, help_text="Sold, without VAT and SD")
    returns = serializers.DecimalField(**MONEY, help_text="Refunded, without VAT and SD")
    net_sales = serializers.DecimalField(**MONEY)
    cost_of_goods = serializers.DecimalField(
        **MONEY, help_text="Cost of what sold less cost of what came back"
    )
    gross_profit = serializers.DecimalField(**MONEY)
    expenses_by_category = ExpenseLine(many=True)
    expenses_total = serializers.DecimalField(**MONEY)
    net_profit = serializers.DecimalField(**MONEY)


class DuesQuery(serializers.Serializer):
    type = serializers.ChoiceField(choices=["customer", "supplier"])
    as_of = serializers.DateField(required=False, help_text="End of that day; default today")


class Party(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()


class DueRow(serializers.Serializer):
    party = Party()
    balance = serializers.DecimalField(**MONEY)
    oldest_date = serializers.DateField(
        allow_null=True, help_text="Day of the oldest amount still unpaid"
    )


class DuesOut(serializers.Serializer):
    type = serializers.CharField()
    as_of = serializers.DateField()
    rows = DueRow(many=True)
    total = serializers.DecimalField(**MONEY)


class VatQuery(serializers.Serializer):
    month = serializers.RegexField(r"^\d{4}-(0[1-9]|1[0-2])$", help_text="YYYY-MM")
    branch_id = serializers.UUIDField(
        required=False, allow_null=True, help_text="Default: all yours"
    )
    register = serializers.ChoiceField(
        choices=["summary", "sales", "purchases"], required=False, default="summary"
    )


class TaxTypeRow(serializers.Serializer):
    tax_type = serializers.CharField()
    rate = serializers.DecimalField(max_digits=5, decimal_places=2)
    taxable = serializers.DecimalField(**MONEY, help_text="Line totals without VAT and SD")
    sd = serializers.DecimalField(**MONEY)
    vat = serializers.DecimalField(**MONEY, help_text="The lines' VAT before the bill rounding")


class VatSummary(serializers.Serializer):
    bills_count = serializers.IntegerField()
    sales_total = serializers.DecimalField(**MONEY, help_text="Bill totals")
    sales_by_tax_type = TaxTypeRow(many=True, help_text="Empty in the exempt regime")
    sd_total = serializers.DecimalField(**MONEY)
    sales_vat_total = serializers.DecimalField(
        **MONEY, help_text="VAT on the bills, rounded once per bill (D-026)"
    )
    vat_rounding = serializers.DecimalField(
        **MONEY, help_text="sales_vat_total less the lines' VAT"
    )
    returns_count = serializers.IntegerField()
    returns_total = serializers.DecimalField(**MONEY)
    returns_sd = serializers.DecimalField(**MONEY)
    returns_vat = serializers.DecimalField(
        **MONEY, help_text="VAT refunded on returns (credit notes, Mushak 6.7)"
    )
    receipts_count = serializers.IntegerField()
    purchase_value = serializers.DecimalField(**MONEY)
    purchase_vat_total = serializers.DecimalField(
        **MONEY, help_text="VAT on supplier invoices received (B2-10)"
    )
    input_credit = serializers.DecimalField(
        **MONEY, allow_null=True, help_text="Standard regime only (D-060)"
    )
    net_vat_payable = serializers.DecimalField(
        **MONEY,
        allow_null=True,
        help_text="Standard and reduced regimes; null for turnover tax and exempt",
    )
    net_sd_payable = serializers.DecimalField(**MONEY)
    turnover = serializers.DecimalField(**MONEY, help_text="Bill totals less refunds")
    turnover_tax_percent = serializers.DecimalField(max_digits=5, decimal_places=2, allow_null=True)
    turnover_tax = serializers.DecimalField(
        **MONEY, allow_null=True, help_text="Turnover-tax regime only"
    )


class SalesRegisterRow(serializers.Serializer):
    kind = serializers.ChoiceField(choices=["sale", "return"])
    id = serializers.UUIDField()
    document_no = serializers.CharField(help_text="Bill number or return number")
    credit_note_no = serializers.CharField(allow_null=True)
    bill_no = serializers.CharField()
    at = serializers.DateTimeField()
    buyer_name = serializers.CharField(allow_blank=True)
    buyer_bin = serializers.CharField(allow_blank=True)
    taxable = serializers.DecimalField(**MONEY)
    sd = serializers.DecimalField(**MONEY)
    vat = serializers.DecimalField(**MONEY)
    total = serializers.DecimalField(**MONEY)


class PurchaseRegisterRow(serializers.Serializer):
    id = serializers.UUIDField()
    receipt_no = serializers.CharField()
    supplier_invoice_no = serializers.CharField(allow_blank=True)
    at = serializers.DateTimeField()
    supplier_name = serializers.CharField()
    supplier_bin = serializers.CharField(allow_blank=True)
    value = serializers.DecimalField(**MONEY, help_text="Subtotal less discount")
    sd = serializers.DecimalField(**MONEY)
    vat = serializers.DecimalField(**MONEY)
    total = serializers.DecimalField(**MONEY)


class VatOut(serializers.Serializer):
    month = serializers.CharField()
    register = serializers.CharField()
    vat_regime = serializers.ChoiceField(
        choices=["standard", "reduced_no_credit", "turnover_tax", "exempt"]
    )
    summary = VatSummary(allow_null=True, help_text="register=summary (Mushak 9.1)")
    sales = SalesRegisterRow(many=True, allow_null=True, help_text="register=sales (Mushak 6.2)")
    purchases = PurchaseRegisterRow(
        many=True, allow_null=True, help_text="register=purchases (Mushak 6.1)"
    )


class ExpiryQuery(serializers.Serializer):
    within_days = serializers.IntegerField(
        required=False, min_value=0, max_value=3650, help_text="Default: expiry_warning_days (30)"
    )
    branch_id = serializers.UUIDField(
        required=False, allow_null=True, help_text="Default: all yours"
    )
    include_expired = serializers.BooleanField(required=False, default=True)


class ExpiryRow(serializers.Serializer):
    branch_id = serializers.UUIDField()
    variant = DashboardVariant()
    batch_no = serializers.CharField()
    expiry_date = serializers.DateField()
    days_to_expiry = serializers.IntegerField(help_text="Below zero once expired")
    quantity = serializers.DecimalField(**QTY)
    value = serializers.DecimalField(**MONEY, allow_null=True, help_text="product.cost.view")


class ExportQuery(serializers.Serializer):
    format = serializers.ChoiceField(choices=["pdf", "xlsx"])
