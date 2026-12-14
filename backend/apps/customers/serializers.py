"""Request and response shapes of the customer operations (API.md 4.11). Money is a decimal
string (rule 4)."""

from decimal import Decimal

from rest_framework import serializers

MONEY = {"max_digits": 14, "decimal_places": 2}


class CustomerRef(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()


# Customers --------------------------------------------------------------------------------------


class CustomerIn(serializers.Serializer):
    customer_group_id = serializers.UUIDField(required=False, allow_null=True)
    name = serializers.CharField(max_length=200)
    phone = serializers.CharField(max_length=20)
    email = serializers.EmailField(max_length=254, required=False, allow_blank=True)
    address = serializers.CharField(max_length=500, required=False, allow_blank=True)
    birthday = serializers.DateField(required=False, allow_null=True)
    credit_limit = serializers.DecimalField(**MONEY, required=False, min_value=Decimal("0"))
    status = serializers.ChoiceField(
        choices=[("active", "Active"), ("inactive", "Inactive")], required=False
    )


class CustomerPatch(CustomerIn):
    name = serializers.CharField(max_length=200, required=False)
    phone = serializers.CharField(max_length=20, required=False)


class CustomerOut(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()
    phone = serializers.CharField()
    email = serializers.CharField()
    address = serializers.CharField()
    birthday = serializers.DateField(allow_null=True)
    group = CustomerRef(allow_null=True)
    credit_limit = serializers.DecimalField(**MONEY)
    due_balance = serializers.DecimalField(**MONEY)
    store_credit_balance = serializers.DecimalField(**MONEY)
    loyalty_points = serializers.IntegerField()
    status = serializers.CharField()
    created_at = serializers.DateTimeField()


class CustomerQuery(serializers.Serializer):
    q = serializers.CharField(required=False, max_length=100)
    group_id = serializers.UUIDField(required=False)
    has_due = serializers.BooleanField(required=False, allow_null=True, default=None)
    status = serializers.ChoiceField(
        choices=["active", "inactive", "deleted"],
        required=False,
        help_text="Without it, deleted customers are left out",
    )


class LookupQuery(serializers.Serializer):
    phone = serializers.CharField(required=False, max_length=20)
    q = serializers.CharField(required=False, max_length=100)

    def validate(self, data: dict) -> dict:
        if bool(data.get("phone")) == bool(data.get("q")):
            raise serializers.ValidationError({"q": ["Send phone or q."]})
        return data


class CustomerLookupOut(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()
    phone = serializers.CharField()
    group = CustomerRef(allow_null=True)
    loyalty_points = serializers.IntegerField()
    due_balance = serializers.DecimalField(**MONEY)
    store_credit_balance = serializers.DecimalField(**MONEY)
    credit_limit = serializers.DecimalField(**MONEY)


class AnonymizeIn(serializers.Serializer):
    reason = serializers.CharField(max_length=500)


# Ledgers ----------------------------------------------------------------------------------------


class DateQuery(serializers.Serializer):
    date_from = serializers.DateField(required=False)
    date_to = serializers.DateField(required=False)


class LedgerOut(serializers.Serializer):
    id = serializers.UUIDField()
    balance_type = serializers.CharField()
    entry_type = serializers.CharField()
    amount = serializers.DecimalField(**MONEY)
    balance_after = serializers.DecimalField(**MONEY)
    sale_id = serializers.UUIDField(allow_null=True)
    note = serializers.CharField()
    created_at = serializers.DateTimeField()


class LoyaltyOut(serializers.Serializer):
    id = serializers.UUIDField()
    entry_type = serializers.CharField()
    points_delta = serializers.IntegerField()
    balance_after = serializers.IntegerField()
    sale_id = serializers.UUIDField(allow_null=True)
    note = serializers.CharField()
    created_at = serializers.DateTimeField()


class LoyaltyAdjustIn(serializers.Serializer):
    points_delta = serializers.IntegerField()
    reason = serializers.CharField(max_length=500)

    def validate_points_delta(self, value: int) -> int:
        if value == 0:
            raise serializers.ValidationError("Must not be zero.")
        return value


class LoyaltyAdjustOut(serializers.Serializer):
    loyalty_points = serializers.IntegerField()


class DueCollectionOut(serializers.Serializer):
    id = serializers.UUIDField()
    amount = serializers.DecimalField(**MONEY)
    method = serializers.CharField(help_text="The payment method's code")
    received_by = CustomerRef()
    received_at = serializers.DateTimeField()


class DueCollectionIn(serializers.Serializer):
    client_request_id = serializers.CharField(max_length=64)
    amount = serializers.DecimalField(**MONEY, min_value=Decimal("0.01"))
    payment_method_id = serializers.UUIDField(help_text="Cash, card or MFS")
    transaction_ref = serializers.CharField(
        max_length=100, required=False, allow_blank=True, help_text="Card or MFS"
    )


class DueCollectionCreated(serializers.Serializer):
    id = serializers.UUIDField()
    amount = serializers.DecimalField(**MONEY)
    due_balance_after = serializers.DecimalField(**MONEY)


class DuesQuery(serializers.Serializer):
    overdue_days = serializers.IntegerField(required=False, default=0, min_value=0)
    min_amount = serializers.DecimalField(
        **MONEY, required=False, default=Decimal("0"), min_value=Decimal("0")
    )


class DueOut(serializers.Serializer):
    customer = CustomerLookupOut()
    due_balance = serializers.DecimalField(**MONEY)
    oldest_due_date = serializers.DateField(allow_null=True)
    days_overdue = serializers.IntegerField()


# Gift cards -------------------------------------------------------------------------------------


class GiftCardIn(serializers.Serializer):
    code = serializers.CharField(max_length=32, required=False, allow_blank=True)
    initial_value = serializers.DecimalField(**MONEY)
    customer_id = serializers.UUIDField(required=False, allow_null=True)
    expires_at = serializers.DateField(required=False, allow_null=True)


class GiftCardPatch(serializers.Serializer):
    status = serializers.ChoiceField(choices=["cancelled"], required=False)
    expires_at = serializers.DateField(required=False, allow_null=True)


class GiftCardTxnOut(serializers.Serializer):
    id = serializers.UUIDField()
    entry_type = serializers.CharField()
    amount_delta = serializers.DecimalField(**MONEY)
    balance_after = serializers.DecimalField(**MONEY)
    sale_id = serializers.UUIDField(allow_null=True)
    created_at = serializers.DateTimeField()


class GiftCardOut(serializers.Serializer):
    id = serializers.UUIDField()
    code = serializers.CharField()
    customer = CustomerRef(allow_null=True)
    initial_value = serializers.DecimalField(**MONEY)
    balance = serializers.DecimalField(**MONEY)
    expires_at = serializers.DateField(allow_null=True)
    status = serializers.CharField(help_text="An active card past its date shows as expired")
    created_at = serializers.DateTimeField()


class GiftCardDetailOut(GiftCardOut):
    transactions = GiftCardTxnOut(many=True)


class GiftCardQuery(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=["active", "used", "expired", "cancelled"], required=False
    )
    customer_id = serializers.UUIDField(required=False)
    q = serializers.CharField(required=False, max_length=32, help_text="Part of the code")


class GiftCardByCodeOut(serializers.Serializer):
    id = serializers.UUIDField()
    balance = serializers.DecimalField(**MONEY)
    expires_at = serializers.DateField(allow_null=True)
    status = serializers.CharField()
