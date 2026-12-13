"""Request and response shapes of the shift operations (API.md 4.7)."""

from decimal import Decimal

from rest_framework import serializers

from apps.accounts.admin_serializers import _Ref
from apps.accounts.models import CashMovement, Shift

MONEY = {"max_digits": 14, "decimal_places": 2}


class ShiftOpenRequest(serializers.Serializer):
    client_request_id = serializers.CharField(max_length=64)
    opening_cash = serializers.DecimalField(**MONEY, min_value=Decimal("0"))


class _UserRef(serializers.Serializer):
    id = serializers.UUIDField()
    full_name = serializers.CharField()


class ShiftOut(serializers.Serializer):
    id = serializers.UUIDField()
    branch = _Ref()
    register = _Ref()
    user = _UserRef()
    status = serializers.CharField()
    opening_cash = serializers.DecimalField(**MONEY)
    expected_cash = serializers.DecimalField(
        **MONEY,
        allow_null=True,
        help_text="Only for shift.view_all, or after close (the cashier counts blind)",
    )
    counted_cash = serializers.DecimalField(**MONEY, allow_null=True)
    cash_difference = serializers.DecimalField(**MONEY, allow_null=True)
    close_note = serializers.CharField()
    opened_at = serializers.DateTimeField()
    closed_at = serializers.DateTimeField(allow_null=True)


class CurrentShiftOut(serializers.Serializer):
    shift = ShiftOut(allow_null=True)


class ShiftQuery(serializers.Serializer):
    branch_id = serializers.UUIDField(required=False)
    register_id = serializers.UUIDField(required=False)
    user_id = serializers.UUIDField(required=False)
    status = serializers.ChoiceField(choices=Shift.Status.choices, required=False)
    date_from = serializers.DateField(required=False, help_text="Opened on or after, shop time")
    date_to = serializers.DateField(required=False, help_text="Opened on or before, shop time")


class CashMoveRequest(serializers.Serializer):
    direction = serializers.ChoiceField(choices=CashMovement.Direction.choices)
    amount = serializers.DecimalField(**MONEY, min_value=Decimal("0.01"))
    reason = serializers.CharField(max_length=300)
    approval_id = serializers.UUIDField(required=False, allow_null=True)


class CashMoveOut(serializers.Serializer):
    id = serializers.UUIDField()
    direction = serializers.CharField()
    amount = serializers.DecimalField(**MONEY)
    reason = serializers.CharField()
    created_at = serializers.DateTimeField()


class _MethodAmount(serializers.Serializer):
    method = serializers.CharField()
    amount = serializers.CharField()


class ShiftSummaryOut(serializers.Serializer):
    """The D-038 keys plus failed_payments (D-042); amounts are decimal strings."""

    opening_cash = serializers.CharField()
    sales_count = serializers.IntegerField()
    sales_total = serializers.CharField()
    by_payment_method = _MethodAmount(many=True)
    returns_total = serializers.CharField()
    voids_count = serializers.IntegerField()
    voids_total = serializers.CharField()
    cash_in = serializers.CharField()
    cash_out = serializers.CharField()
    drawer_expenses = serializers.CharField()
    drawer_supplier_payments = serializers.CharField()
    due_collections = serializers.CharField()
    failed_payments = serializers.CharField()
    tax_total = serializers.CharField()


class ZReportSummaryOut(ShiftSummaryOut):
    expected_cash = serializers.CharField()
    counted_cash = serializers.CharField()
    cash_difference = serializers.CharField()


class ShiftCloseRequest(serializers.Serializer):
    counted_cash = serializers.DecimalField(**MONEY, min_value=Decimal("0"))
    note = serializers.CharField(required=False, allow_blank=True, default="", max_length=1000)


class ZReportOut(serializers.Serializer):
    """The frozen snapshot plus what a printout needs (shop, branch, register, cashier, times)."""

    shift_id = serializers.UUIDField()
    shop = _Ref()
    branch = _Ref()
    register = _Ref()
    cashier = _UserRef()
    opened_at = serializers.DateTimeField()
    closed_at = serializers.DateTimeField()
    generated_at = serializers.DateTimeField()
    summary = ZReportSummaryOut()


class ShiftCloseOut(serializers.Serializer):
    shift = ShiftOut()
    z_report = ZReportOut()


# ---- Approvals (API.md 4.2) -----------------------------------------------------------------

APPROVAL_ACTIONS = [
    "discount_over_limit",
    "void_sale",
    "return",
    "return_window",
    "credit_limit",
    "stock_adjustment",
    "stock_count",
    "cash_out",
    "payment_failed",
    "supplier_payment",
    "supplier_overpay",
    "purchase_return",
]


class ManagersQuery(serializers.Serializer):
    action = serializers.ChoiceField(choices=APPROVAL_ACTIONS)


class ManagerOut(serializers.Serializer):
    user_id = serializers.UUIDField()
    full_name = serializers.CharField()


class ApprovalRequest(serializers.Serializer):
    action = serializers.ChoiceField(choices=APPROVAL_ACTIONS)
    manager_user_id = serializers.UUIDField()
    pin = serializers.CharField(max_length=6)
    entity_type = serializers.CharField(
        max_length=100, required=False, allow_blank=True, default=""
    )
    entity_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    note = serializers.CharField(required=False, allow_blank=True, default="", max_length=1000)


class ApprovalOut(serializers.Serializer):
    approval_id = serializers.UUIDField()
    expires_at = serializers.DateTimeField()
