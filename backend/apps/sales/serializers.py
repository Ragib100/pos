"""Request and response shapes of the sales operations (API.md 4.8, section 5). Money and
quantities are decimal strings (rule 4)."""

from decimal import Decimal

from rest_framework import serializers

from apps.sales.models import METHOD_CODES

MONEY = {"max_digits": 14, "decimal_places": 2}
QTY = {"max_digits": 14, "decimal_places": 3}
PERCENT = {"max_digits": 7, "decimal_places": 4}


# Payment methods ------------------------------------------------------------------------------


class PaymentMethodIn(serializers.Serializer):
    code = serializers.ChoiceField(choices=METHOD_CODES)
    name = serializers.CharField(max_length=100)
    name_bn = serializers.CharField(max_length=100, required=False, allow_blank=True)
    requires_reference = serializers.BooleanField(required=False)
    is_active = serializers.BooleanField(required=False)


class PaymentMethodPatch(PaymentMethodIn):
    code = serializers.ChoiceField(choices=METHOD_CODES, required=False)
    name = serializers.CharField(max_length=100, required=False)


class PaymentMethodOut(serializers.Serializer):
    id = serializers.UUIDField()
    code = serializers.CharField()
    name = serializers.CharField()
    name_bn = serializers.CharField()
    requires_reference = serializers.BooleanField()
    is_active = serializers.BooleanField()


class PaymentMethodQuery(serializers.Serializer):
    is_active = serializers.BooleanField(required=False, allow_null=True, default=None)


# Inputs ----------------------------------------------------------------------------------------


class DiscountIn(serializers.Serializer):
    type = serializers.ChoiceField(choices=["percent", "amount"])
    value = serializers.DecimalField(**MONEY, min_value=Decimal("0"))


class SaleLineIn(serializers.Serializer):
    variant_id = serializers.UUIDField()
    unit_id = serializers.UUIDField()
    quantity = serializers.DecimalField(**QTY)
    batch_id = serializers.UUIDField(required=False, allow_null=True)
    discount = DiscountIn(required=False, allow_null=True)
    unit_price = serializers.DecimalField(
        **MONEY, required=False, allow_null=True, help_text="Only with sale.price_override"
    )


class PaymentIn(serializers.Serializer):
    payment_method_id = serializers.UUIDField()
    amount = serializers.DecimalField(**MONEY)
    tendered = serializers.DecimalField(
        **MONEY, required=False, allow_null=True, help_text="Cash handed over (cash only)"
    )
    transaction_ref = serializers.CharField(max_length=100, required=False, allow_blank=True)
    confirmed = serializers.BooleanField(
        required=False, default=False, help_text="Card or MFS: the cashier checked the slip"
    )
    gift_card_code = serializers.CharField(
        max_length=64, required=False, allow_blank=True, help_text="With the gift_card method"
    )
    points = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
        help_text="With the loyalty method: the points used; amount must be what they are worth",
    )


class BuyerIn(serializers.Serializer):
    name = serializers.CharField(max_length=200, required=False, allow_blank=True)
    address = serializers.CharField(max_length=500, required=False, allow_blank=True)
    bin = serializers.CharField(max_length=30, required=False, allow_blank=True)


class _BillIn(serializers.Serializer):
    lines = SaleLineIn(many=True, allow_empty=False)
    customer_id = serializers.UUIDField(required=False, allow_null=True)
    coupon_code = serializers.CharField(max_length=50, required=False, allow_blank=True)
    bill_discount = DiscountIn(required=False, allow_null=True)


class PreviewIn(_BillIn):
    pass


class SaleCreateIn(_BillIn):
    client_request_id = serializers.CharField(max_length=64)
    status = serializers.ChoiceField(choices=["completed", "held"])
    buyer = BuyerIn(required=False, allow_null=True)
    payments = PaymentIn(many=True, required=False)
    note = serializers.CharField(max_length=500, required=False, allow_blank=True)
    approval_id = serializers.UUIDField(
        required=False,
        allow_null=True,
        help_text=(
            "When a discount is over the role's limit, or else when credit is over the "
            "customer's limit (credit_limit)"
        ),
    )

    def validate(self, data: dict) -> dict:
        if data["status"] == "completed" and "payments" not in data:
            raise serializers.ValidationError({"payments": ["Send the payments."]})
        return data


class SaleUpdateIn(_BillIn):
    note = serializers.CharField(max_length=500, required=False, allow_blank=True)
    approval_id = serializers.UUIDField(required=False, allow_null=True)


class SaleCompleteIn(serializers.Serializer):
    payments = PaymentIn(many=True)
    approval_id = serializers.UUIDField(
        required=False,
        allow_null=True,
        help_text="When credit is over the customer's limit (credit_limit)",
    )


class VoidIn(serializers.Serializer):
    reason = serializers.CharField(max_length=500)
    approval_id = serializers.UUIDField(
        required=False,
        allow_null=True,
        help_text="Needed unless the role holds sale.void without approval",
    )


class PaymentFailIn(serializers.Serializer):
    verification_status = serializers.ChoiceField(choices=["failed"])
    reason = serializers.CharField(max_length=500)
    approval_id = serializers.UUIDField()


# Outputs ---------------------------------------------------------------------------------------


class Ref(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()


class UnitRef(serializers.Serializer):
    id = serializers.UUIDField()
    code = serializers.CharField()


class SaleBatchRef(serializers.Serializer):
    id = serializers.UUIDField()
    batch_no = serializers.CharField()
    expiry_date = serializers.DateField(allow_null=True)


class Warning(serializers.Serializer):
    code = serializers.CharField()
    message = serializers.CharField()


class OfferOut(serializers.Serializer):
    promotion_id = serializers.UUIDField()
    name = serializers.CharField()
    discount_amount = serializers.DecimalField(**MONEY)


class PreviewLineOut(serializers.Serializer):
    variant_id = serializers.UUIDField()
    name = serializers.CharField()
    name_bn = serializers.CharField()
    sku = serializers.CharField()
    unit = UnitRef()
    quantity = serializers.DecimalField(**QTY)
    unit_price = serializers.DecimalField(**MONEY)
    discount_amount = serializers.DecimalField(**MONEY)
    tax_type = serializers.CharField()
    sd_percent = serializers.DecimalField(**PERCENT)
    sd_amount = serializers.DecimalField(**MONEY)
    tax_rate_percent = serializers.DecimalField(**PERCENT)
    tax_amount = serializers.DecimalField(**MONEY)
    line_total = serializers.DecimalField(**MONEY)
    promotions = OfferOut(many=True, help_text="Item and category offers on this line (D-104)")


class _Totals(serializers.Serializer):
    subtotal = serializers.DecimalField(**MONEY)
    discount_total = serializers.DecimalField(**MONEY)
    sd_total = serializers.DecimalField(**MONEY)
    tax_total = serializers.DecimalField(**MONEY)
    service_charge = serializers.DecimalField(**MONEY)
    grand_total = serializers.DecimalField(**MONEY)


class PreviewOut(_Totals):
    lines = PreviewLineOut(many=True)
    coupon_code = serializers.CharField(allow_null=True)
    promotions = OfferOut(many=True, help_text="Every offer on the bill, with its total")
    warnings = Warning(many=True)


class SaleLineOut(PreviewLineOut):
    id = serializers.UUIDField()
    batch = SaleBatchRef(allow_null=True)


class PaymentOut(serializers.Serializer):
    id = serializers.UUIDField()
    method = serializers.CharField(help_text="The method's code")
    direction = serializers.CharField()
    amount = serializers.DecimalField(**MONEY)
    tendered = serializers.DecimalField(**MONEY, allow_null=True)
    transaction_ref = serializers.CharField()
    verification_status = serializers.CharField()
    paid_at = serializers.DateTimeField()


class BuyerOut(serializers.Serializer):
    name = serializers.CharField()
    address = serializers.CharField()
    bin = serializers.CharField()


class SaleOut(_Totals):
    id = serializers.UUIDField()
    bill_no = serializers.CharField(allow_null=True)
    status = serializers.CharField()
    branch = Ref()
    register = Ref()
    shift_id = serializers.UUIDField()
    cashier = Ref()
    customer = Ref(allow_null=True)
    lines = SaleLineOut(many=True)
    paid_total = serializers.DecimalField(**MONEY)
    change_given = serializers.DecimalField(**MONEY)
    due_amount = serializers.DecimalField(**MONEY)
    payments = PaymentOut(many=True)
    coupon_code = serializers.CharField(allow_null=True)
    promotions = OfferOut(many=True, help_text="Every offer on the bill, with its total")
    buyer = BuyerOut(allow_null=True)
    print_count = serializers.IntegerField()
    note = serializers.CharField()
    sold_at = serializers.DateTimeField(allow_null=True)
    voided_by = Ref(allow_null=True)
    voided_at = serializers.DateTimeField(allow_null=True)
    void_reason = serializers.CharField()


class FailedPaymentOut(PaymentOut):
    sale_id = serializers.UUIDField(allow_null=True)
    failed_at = serializers.DateTimeField(allow_null=True)
    failure_reason = serializers.CharField()


class SaleSummaryOut(serializers.Serializer):
    """A row of a sales list (the `sales.list` item, API.md 4.8)."""

    id = serializers.UUIDField()
    bill_no = serializers.CharField(allow_null=True)
    status = serializers.CharField()
    grand_total = serializers.DecimalField(**MONEY)
    paid_total = serializers.DecimalField(**MONEY)
    due_amount = serializers.DecimalField(**MONEY)
    customer = Ref(allow_null=True)
    cashier = Ref()
    sold_at = serializers.DateTimeField(allow_null=True)


# Expenses (B1-12) -------------------------------------------------------------------------------


class ExpenseCategoryIn(serializers.Serializer):
    name = serializers.CharField(max_length=100)
    name_bn = serializers.CharField(max_length=100, required=False, allow_blank=True)


class ExpenseCategoryPatch(ExpenseCategoryIn):
    name = serializers.CharField(max_length=100, required=False)


class ExpenseCategoryOut(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()
    name_bn = serializers.CharField()


class ExpenseIn(serializers.Serializer):
    branch_id = serializers.UUIDField()
    expense_category_id = serializers.UUIDField()
    amount = serializers.DecimalField(**MONEY, min_value=Decimal("0.01"))
    expense_date = serializers.DateField()
    payment_method_id = serializers.UUIDField()
    from_drawer = serializers.BooleanField(
        required=False,
        default=False,
        help_text="Cash from your open shift's drawer; counts in its expected cash (D-038)",
    )
    note = serializers.CharField(max_length=1000, required=False, allow_blank=True)


class ExpensePatch(ExpenseIn):
    branch_id = serializers.UUIDField(required=False)
    expense_category_id = serializers.UUIDField(required=False)
    amount = serializers.DecimalField(**MONEY, min_value=Decimal("0.01"), required=False)
    expense_date = serializers.DateField(required=False)
    payment_method_id = serializers.UUIDField(required=False)
    from_drawer = serializers.BooleanField(required=False)


class ExpenseOut(serializers.Serializer):
    id = serializers.UUIDField()
    branch = Ref()
    category = Ref()
    amount = serializers.DecimalField(**MONEY)
    expense_date = serializers.DateField()
    payment_method = serializers.CharField(help_text="The method's code")
    from_drawer = serializers.BooleanField()
    shift_id = serializers.UUIDField(allow_null=True)
    note = serializers.CharField()
    created_by = Ref()
    created_at = serializers.DateTimeField()


class ExpenseQuery(serializers.Serializer):
    branch_id = serializers.UUIDField(required=False)
    expense_category_id = serializers.UUIDField(required=False)
    date_from = serializers.DateField(required=False)
    date_to = serializers.DateField(required=False)


class SaleQuery(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=["held", "completed", "voided", "partially_returned", "returned"], required=False
    )
    bill_no = serializers.CharField(required=False, max_length=64, help_text="Exact bill number")
    q = serializers.CharField(
        required=False, max_length=100, help_text="Part of the bill number or customer name/phone"
    )
    branch_id = serializers.UUIDField(required=False)
    cashier_id = serializers.UUIDField(required=False)
    customer_id = serializers.UUIDField(required=False)
    shift_id = serializers.UUIDField(required=False)
    mine = serializers.BooleanField(required=False, default=False, help_text="Only my sales")
    date_from = serializers.DateField(required=False, help_text="Sale day, shop time zone")
    date_to = serializers.DateField(required=False)


# Receipts (B1-06) -------------------------------------------------------------------------------


class TemplateQuery(serializers.Serializer):
    branch_id = serializers.UUIDField(required=False, allow_null=True, help_text="Empty: shop")


class TemplateIn(serializers.Serializer):
    branch_id = serializers.UUIDField(required=False, allow_null=True, help_text="Empty: shop")
    paper_width = serializers.ChoiceField(choices=["58", "80"])
    language = serializers.ChoiceField(choices=["en"], help_text="English only for now (D-040)")
    header_text = serializers.CharField(max_length=500, required=False, allow_blank=True)
    footer_text = serializers.CharField(max_length=500, required=False, allow_blank=True)
    show_qr = serializers.BooleanField(required=False)
    layout = serializers.JSONField(required=False)


class TemplateOut(serializers.Serializer):
    level = serializers.ChoiceField(
        choices=["branch", "shop", "default"], help_text="Where the values come from"
    )
    branch_id = serializers.UUIDField(allow_null=True)
    paper_width = serializers.CharField()
    language = serializers.CharField()
    header_text = serializers.CharField()
    footer_text = serializers.CharField()
    show_qr = serializers.BooleanField()
    logo_url = serializers.CharField(allow_null=True)
    layout = serializers.JSONField()


class LogoIn(serializers.Serializer):
    file = serializers.FileField()
    branch_id = serializers.UUIDField(required=False, allow_null=True)


class LogoOut(serializers.Serializer):
    logo_url = serializers.CharField()


class ReceiptQuery(serializers.Serializer):
    lang = serializers.ChoiceField(choices=["en"], required=False, default="en")


class ReceiptParty(serializers.Serializer):
    name = serializers.CharField()
    name_bn = serializers.CharField()
    bin_number = serializers.CharField()
    phone = serializers.CharField()
    email = serializers.CharField()
    address = serializers.CharField()


class ReceiptShop(ReceiptParty):
    vat_regime = serializers.CharField()


class ReceiptTemplateOut(serializers.Serializer):
    paper_width = serializers.CharField()
    header_text = serializers.CharField()
    footer_text = serializers.CharField()
    show_qr = serializers.BooleanField()
    logo_url = serializers.CharField(allow_null=True)
    layout = serializers.JSONField()


class ReceiptLine(serializers.Serializer):
    name = serializers.CharField()
    name_bn = serializers.CharField()
    quantity = serializers.DecimalField(**QTY)
    unit = serializers.CharField()
    unit_price = serializers.DecimalField(**MONEY)
    discount = serializers.DecimalField(**MONEY)
    sd_amount = serializers.DecimalField(**MONEY)
    tax_rate_percent = serializers.DecimalField(**PERCENT)
    tax_amount = serializers.DecimalField(**MONEY)
    line_total = serializers.DecimalField(**MONEY)


class ReceiptTotals(serializers.Serializer):
    subtotal = serializers.DecimalField(**MONEY)
    discount_total = serializers.DecimalField(**MONEY)
    sd_total = serializers.DecimalField(**MONEY)
    tax_total = serializers.DecimalField(**MONEY)
    service_charge = serializers.DecimalField(**MONEY)
    grand_total = serializers.DecimalField(**MONEY)
    paid_total = serializers.DecimalField(**MONEY)
    due_amount = serializers.DecimalField(**MONEY)


class ReceiptTax(serializers.Serializer):
    rate = serializers.DecimalField(**PERCENT)
    taxable = serializers.DecimalField(**MONEY)
    tax = serializers.DecimalField(**MONEY)


class ReceiptPayment(serializers.Serializer):
    method = serializers.CharField()
    amount = serializers.DecimalField(**MONEY)
    tendered = serializers.DecimalField(**MONEY, allow_null=True)
    transaction_ref = serializers.CharField()


class ReceiptCustomer(serializers.Serializer):
    name = serializers.CharField()
    phone = serializers.CharField()


class ReceiptOut(serializers.Serializer):
    shop = ReceiptShop()
    branch = ReceiptParty()
    buyer = BuyerOut(allow_null=True)
    template = ReceiptTemplateOut()
    bill_no = serializers.CharField()
    status = serializers.CharField(help_text="A voided sale prints marked as void")
    sold_at = serializers.DateTimeField(help_text="In the shop's time zone")
    cashier_name = serializers.CharField()
    register_name = serializers.CharField()
    customer = ReceiptCustomer(allow_null=True)
    lines = ReceiptLine(many=True)
    totals = ReceiptTotals()
    sd_total = serializers.DecimalField(**MONEY)
    tax_breakdown = ReceiptTax(many=True)
    payments = ReceiptPayment(many=True)
    change_given = serializers.DecimalField(**MONEY)
    qr_payload = serializers.CharField(allow_null=True, help_text="Null when the QR is off")
    is_duplicate = serializers.BooleanField(help_text="True once the receipt was printed before")
    print_count = serializers.IntegerField()


class PrintedOut(serializers.Serializer):
    print_count = serializers.IntegerField()
    is_duplicate = serializers.BooleanField()
