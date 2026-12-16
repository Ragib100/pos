"""Request and response shapes of returns and exchanges (API.md 4.12, B1-09). Money and
quantities are decimal strings (rule 4)."""

from rest_framework import serializers

from apps.sales.models import SaleReturn, SaleReturnItem
from apps.sales.serializers import (
    MONEY,
    PERCENT,
    QTY,
    BuyerOut,
    PaymentIn,
    PaymentOut,
    ReceiptParty,
    ReceiptShop,
    Ref,
    SaleCreateIn,
)


class ReturnableLineOut(serializers.Serializer):
    sale_item_id = serializers.UUIDField()
    name = serializers.CharField()
    sold_qty = serializers.DecimalField(**QTY)
    returned_qty = serializers.DecimalField(**QTY)
    returnable_qty = serializers.DecimalField(**QTY)
    unit_price = serializers.DecimalField(**MONEY)


class ReturnableOut(serializers.Serializer):
    within_window = serializers.BooleanField()
    window_ends_at = serializers.DateTimeField()
    lines = ReturnableLineOut(many=True)


class ReturnLineIn(serializers.Serializer):
    sale_item_id = serializers.UUIDField()
    quantity = serializers.DecimalField(**QTY)
    item_condition = serializers.ChoiceField(choices=SaleReturnItem.Condition.values)


class ExchangeSaleIn(SaleCreateIn):
    """The new bill of an exchange: a `sales.create` body. It is always completed, and is paid
    first with the return's refund."""

    status = serializers.ChoiceField(choices=["completed"], required=False, default="completed")
    payments = PaymentIn(many=True, required=False)

    def validate(self, data: dict) -> dict:
        return data


class ReturnCreateIn(serializers.Serializer):
    client_request_id = serializers.CharField(max_length=64)
    sale_id = serializers.UUIDField()
    lines = ReturnLineIn(many=True)
    refund_type = serializers.ChoiceField(choices=SaleReturn.RefundType.values)
    refund_payment_method_id = serializers.UUIDField(
        required=False,
        allow_null=True,
        help_text="A cash method; refunds are paid in cash at launch (D-051). Default: cash.",
    )
    exchange_sale = ExchangeSaleIn(required=False, allow_null=True)
    reason = serializers.CharField(max_length=500, required=False, allow_blank=True)
    approval_id = serializers.UUIDField(
        required=False,
        allow_null=True,
        help_text=(
            "A `return` approval for this sale when your role needs one, or a `return_window` "
            "approval for this sale once the return window has passed"
        ),
    )


class ReturnLineOut(serializers.Serializer):
    id = serializers.UUIDField()
    sale_item_id = serializers.UUIDField()
    variant_id = serializers.UUIDField()
    name = serializers.CharField()
    quantity = serializers.DecimalField(**QTY)
    item_condition = serializers.CharField()
    refund_amount = serializers.DecimalField(**MONEY)
    sd_amount = serializers.DecimalField(**MONEY)
    tax_amount = serializers.DecimalField(**MONEY)


class ReturnPaymentOut(PaymentOut):
    sale_return_id = serializers.UUIDField()


class ReturnSummaryOut(serializers.Serializer):
    """A row of `returns.list` (API.md 4.12)."""

    id = serializers.UUIDField()
    return_no = serializers.CharField()
    credit_note_no = serializers.CharField(allow_null=True)
    sale_id = serializers.UUIDField()
    bill_no = serializers.CharField()
    refund_total = serializers.DecimalField(**MONEY)
    refund_type = serializers.CharField()
    processed_by = Ref()
    created_at = serializers.DateTimeField()


class ReturnOut(ReturnSummaryOut):
    """A return (`returns.create`, `returns.get`)."""

    branch = Ref()
    shift_id = serializers.UUIDField()
    approved_by = Ref(allow_null=True)
    exchange_sale_id = serializers.UUIDField(allow_null=True)
    reason = serializers.CharField()
    lines = ReturnLineOut(many=True)
    payments = ReturnPaymentOut(
        many=True,
        help_text="The refund paid out (direction out) and, for an exchange, the part of it "
        "that paid the new bill (direction in, on that bill)",
    )


class ReturnQuery(serializers.Serializer):
    sale_id = serializers.UUIDField(required=False)
    branch_id = serializers.UUIDField(required=False)
    date_from = serializers.DateField(required=False, help_text="In the shop's time zone")
    date_to = serializers.DateField(required=False)


class SlipQuery(serializers.Serializer):
    lang = serializers.ChoiceField(choices=["en"], required=False, default="en")


class SlipLine(serializers.Serializer):
    name = serializers.CharField()
    name_bn = serializers.CharField()
    quantity = serializers.DecimalField(**QTY)
    unit = serializers.CharField()
    unit_price = serializers.DecimalField(**MONEY)
    item_condition = serializers.CharField()
    sd_amount = serializers.DecimalField(**MONEY)
    tax_rate_percent = serializers.DecimalField(**PERCENT)
    tax_amount = serializers.DecimalField(**MONEY)
    refund_amount = serializers.DecimalField(**MONEY)


class SlipOut(serializers.Serializer):
    shop = ReceiptShop()
    branch = ReceiptParty()
    buyer = BuyerOut(allow_null=True)
    return_no = serializers.CharField()
    credit_note_no = serializers.CharField(
        allow_null=True, help_text="When the sale had a buyer BIN (D-060)"
    )
    bill_no = serializers.CharField(help_text="The returned sale")
    sold_at = serializers.DateTimeField(help_text="In the shop's time zone")
    returned_at = serializers.DateTimeField(help_text="In the shop's time zone")
    processed_by_name = serializers.CharField()
    register_name = serializers.CharField()
    lines = SlipLine(many=True)
    sd_total = serializers.DecimalField(**MONEY)
    tax_total = serializers.DecimalField(**MONEY)
    refund_total = serializers.DecimalField(**MONEY)
    refund_type = serializers.CharField()
    paid_out = serializers.DecimalField(
        **MONEY, help_text="Cash handed back (after what paid an exchange's new bill)"
    )
    exchange_bill_no = serializers.CharField(allow_null=True)
    reason = serializers.CharField()
