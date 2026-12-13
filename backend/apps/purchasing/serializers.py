"""Request and response shapes of the purchasing operations (API.md 4.13). Money and quantities
are decimal strings (rule 4)."""

from decimal import Decimal

from rest_framework import serializers

MONEY = {"max_digits": 14, "decimal_places": 2}
QTY = {"max_digits": 14, "decimal_places": 3}
ZERO = Decimal("0")


class PurchaseRef(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()


class PurchaseVariantRef(serializers.Serializer):
    id = serializers.UUIDField()
    sku = serializers.CharField()
    name = serializers.CharField()


class PurchaseUnitRef(serializers.Serializer):
    id = serializers.UUIDField()
    code = serializers.CharField()


class DateRangeQuery(serializers.Serializer):
    date_from = serializers.DateField(required=False)
    date_to = serializers.DateField(required=False)


# Suppliers --------------------------------------------------------------------------------------


class SupplierIn(serializers.Serializer):
    name = serializers.CharField(max_length=200)
    contact_person = serializers.CharField(max_length=200, required=False, allow_blank=True)
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True)
    email = serializers.EmailField(max_length=254, required=False, allow_blank=True)
    address = serializers.CharField(max_length=500, required=False, allow_blank=True)
    bin_number = serializers.CharField(max_length=30, required=False, allow_blank=True)
    status = serializers.ChoiceField(
        choices=[("active", "Active"), ("inactive", "Inactive")], required=False
    )


class SupplierPatch(SupplierIn):
    name = serializers.CharField(max_length=200, required=False)


class SupplierOut(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()
    contact_person = serializers.CharField()
    phone = serializers.CharField()
    email = serializers.CharField()
    address = serializers.CharField()
    bin_number = serializers.CharField()
    payable_balance = serializers.DecimalField(**MONEY)
    status = serializers.CharField()
    created_at = serializers.DateTimeField()


class SupplierQuery(serializers.Serializer):
    q = serializers.CharField(required=False, max_length=100)
    status = serializers.ChoiceField(
        choices=[("active", "Active"), ("inactive", "Inactive")], required=False
    )
    has_payable = serializers.BooleanField(required=False, allow_null=True, default=None)


class SupplierLedgerOut(serializers.Serializer):
    id = serializers.UUIDField()
    entry_type = serializers.CharField()
    amount = serializers.DecimalField(**MONEY)
    balance_after = serializers.DecimalField(**MONEY)
    goods_receipt_id = serializers.UUIDField(allow_null=True)
    purchase_return_id = serializers.UUIDField(allow_null=True)
    supplier_payment_id = serializers.UUIDField(allow_null=True)
    created_at = serializers.DateTimeField()


class SupplierPaymentOut(serializers.Serializer):
    id = serializers.UUIDField()
    amount = serializers.DecimalField(**MONEY)
    method = serializers.CharField(help_text="The payment method's code")
    reference = serializers.CharField()
    paid_at = serializers.DateTimeField()


# Purchase orders ---------------------------------------------------------------------------------


class POItemIn(serializers.Serializer):
    variant_id = serializers.UUIDField()
    unit_id = serializers.UUIDField()
    qty_ordered = serializers.DecimalField(**QTY)
    unit_cost = serializers.DecimalField(**MONEY, min_value=ZERO)


class POIn(serializers.Serializer):
    supplier_id = serializers.UUIDField()
    order_date = serializers.DateField()
    expected_date = serializers.DateField(required=False, allow_null=True)
    items = POItemIn(many=True, allow_empty=False)
    note = serializers.CharField(max_length=1000, required=False, allow_blank=True)


class POPatch(POIn):
    supplier_id = serializers.UUIDField(required=False)
    order_date = serializers.DateField(required=False)
    items = POItemIn(many=True, allow_empty=False, required=False)


class POItemOut(serializers.Serializer):
    id = serializers.UUIDField()
    variant = PurchaseVariantRef()
    unit = PurchaseUnitRef()
    qty_ordered = serializers.DecimalField(**QTY)
    qty_received = serializers.DecimalField(**QTY)
    unit_cost = serializers.DecimalField(**MONEY)
    line_total = serializers.DecimalField(**MONEY)


class POOut(serializers.Serializer):
    id = serializers.UUIDField()
    po_no = serializers.CharField()
    status = serializers.CharField()
    branch = PurchaseRef()
    supplier = PurchaseRef()
    order_date = serializers.DateField()
    expected_date = serializers.DateField(allow_null=True)
    total = serializers.DecimalField(**MONEY)
    note = serializers.CharField()
    items = POItemOut(many=True)
    created_at = serializers.DateTimeField()


class POQuery(DateRangeQuery):
    supplier_id = serializers.UUIDField(required=False)
    status = serializers.ChoiceField(
        choices=["draft", "sent", "partially_received", "received", "cancelled"], required=False
    )


class POPrintShop(serializers.Serializer):
    name = serializers.CharField()
    name_bn = serializers.CharField()
    bin_number = serializers.CharField()
    phone = serializers.CharField()
    address = serializers.CharField()


class POPrintSupplier(serializers.Serializer):
    name = serializers.CharField()
    contact_person = serializers.CharField()
    phone = serializers.CharField()
    address = serializers.CharField()
    bin_number = serializers.CharField()


class POPrintOut(serializers.Serializer):
    shop = POPrintShop()
    branch = POPrintShop()
    supplier = POPrintSupplier()
    po_no = serializers.CharField()
    status = serializers.CharField()
    order_date = serializers.DateField()
    expected_date = serializers.DateField(allow_null=True)
    lines = POItemOut(many=True)
    total = serializers.DecimalField(**MONEY)
    note = serializers.CharField()


# Goods receipts ---------------------------------------------------------------------------------


class GRItemIn(serializers.Serializer):
    variant_id = serializers.UUIDField()
    unit_id = serializers.UUIDField()
    quantity = serializers.DecimalField(**QTY)
    unit_cost = serializers.DecimalField(**MONEY, min_value=ZERO)
    purchase_order_item_id = serializers.UUIDField(required=False, allow_null=True)
    batch_no = serializers.CharField(max_length=64, required=False, allow_blank=True)
    expiry_date = serializers.DateField(required=False, allow_null=True)
    manufactured_date = serializers.DateField(required=False, allow_null=True)


class GRIn(serializers.Serializer):
    client_request_id = serializers.CharField(max_length=64)
    supplier_id = serializers.UUIDField()
    purchase_order_id = serializers.UUIDField(required=False, allow_null=True)
    supplier_invoice_no = serializers.CharField(max_length=64, required=False, allow_blank=True)
    received_at = serializers.DateTimeField(required=False, allow_null=True)
    discount_total = serializers.DecimalField(**MONEY, required=False, min_value=ZERO)
    sd_total = serializers.DecimalField(**MONEY, required=False, min_value=ZERO)
    vat_total = serializers.DecimalField(**MONEY, required=False, min_value=ZERO)
    items = GRItemIn(many=True, allow_empty=False)


class GRItemOut(serializers.Serializer):
    id = serializers.UUIDField()
    variant = PurchaseVariantRef()
    unit = PurchaseUnitRef()
    purchase_order_item_id = serializers.UUIDField(allow_null=True)
    batch_id = serializers.UUIDField(allow_null=True)
    batch_no = serializers.CharField()
    expiry_date = serializers.DateField(allow_null=True)
    quantity = serializers.DecimalField(**QTY)
    base_quantity = serializers.DecimalField(**QTY)
    unit_cost = serializers.DecimalField(**MONEY)
    line_total = serializers.DecimalField(**MONEY)
    landed_unit_cost = serializers.DecimalField(
        max_digits=14, decimal_places=4, help_text="Cost per base unit after discount, SD, VAT"
    )


class GROut(serializers.Serializer):
    id = serializers.UUIDField()
    receipt_no = serializers.CharField()
    branch = PurchaseRef()
    supplier = PurchaseRef()
    purchase_order_id = serializers.UUIDField(allow_null=True)
    supplier_invoice_no = serializers.CharField()
    subtotal = serializers.DecimalField(**MONEY)
    discount_total = serializers.DecimalField(**MONEY)
    sd_total = serializers.DecimalField(**MONEY)
    vat_total = serializers.DecimalField(**MONEY)
    total = serializers.DecimalField(**MONEY)
    received_by = PurchaseRef()
    received_at = serializers.DateTimeField()
    items = GRItemOut(many=True)


class GRQuery(DateRangeQuery):
    supplier_id = serializers.UUIDField(required=False)
    purchase_order_id = serializers.UUIDField(required=False)


# Purchase returns --------------------------------------------------------------------------------


class PRItemIn(serializers.Serializer):
    variant_id = serializers.UUIDField()
    batch_id = serializers.UUIDField(required=False, allow_null=True)
    quantity = serializers.DecimalField(**QTY, help_text="In base units")
    unit_cost = serializers.DecimalField(**MONEY, min_value=ZERO, help_text="Per base unit")


class PRIn(serializers.Serializer):
    supplier_id = serializers.UUIDField()
    goods_receipt_id = serializers.UUIDField(required=False, allow_null=True)
    items = PRItemIn(many=True, allow_empty=False)
    reason = serializers.CharField(max_length=500, required=False, allow_blank=True)
    approval_id = serializers.UUIDField(
        required=False, allow_null=True, help_text="purchase_return, when your role needs it"
    )


class PRItemOut(serializers.Serializer):
    id = serializers.UUIDField()
    variant = PurchaseVariantRef()
    batch_id = serializers.UUIDField(allow_null=True)
    quantity = serializers.DecimalField(**QTY)
    unit_cost = serializers.DecimalField(**MONEY)


class PROut(serializers.Serializer):
    id = serializers.UUIDField()
    return_no = serializers.CharField()
    branch = PurchaseRef()
    supplier = PurchaseRef()
    goods_receipt_id = serializers.UUIDField(allow_null=True)
    total = serializers.DecimalField(**MONEY)
    reason = serializers.CharField()
    created_by = PurchaseRef()
    created_at = serializers.DateTimeField()
    items = PRItemOut(many=True)


class PRQuery(DateRangeQuery):
    supplier_id = serializers.UUIDField(required=False)


class SupplierPaymentIn(serializers.Serializer):
    client_request_id = serializers.CharField(max_length=64)
    amount = serializers.DecimalField(**MONEY, min_value=Decimal("0.01"))
    payment_method_id = serializers.UUIDField()
    branch_id = serializers.UUIDField(required=False, allow_null=True, help_text="Default: yours")
    reference = serializers.CharField(max_length=100, required=False, allow_blank=True)
    from_drawer = serializers.BooleanField(
        required=False,
        default=False,
        help_text="Cash from your open shift's drawer; counts in its expected cash (D-038)",
    )
    approval_id = serializers.UUIDField(
        required=False,
        allow_null=True,
        help_text="supplier_overpay to pay more than owed; supplier_payment if your role needs it",
    )


class SupplierPaymentCreatedOut(serializers.Serializer):
    id = serializers.UUIDField()
    amount = serializers.DecimalField(**MONEY)
    payable_balance_after = serializers.DecimalField(**MONEY)
