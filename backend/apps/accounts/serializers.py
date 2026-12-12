"""Request and response shapes of the auth operations (API.md 4.1). Responses are built in
`selectors`; these serializers validate input and describe the output in the OpenAPI schema."""

from rest_framework import serializers


class LoginRequest(serializers.Serializer):
    identifier = serializers.CharField(max_length=254, help_text="Phone or email")
    password = serializers.CharField(max_length=128, trim_whitespace=False)


class ContextRequest(serializers.Serializer):
    membership_id = serializers.UUIDField()
    branch_id = serializers.UUIDField()
    register_id = serializers.UUIDField(required=False, allow_null=True)


class ChangePasswordRequest(serializers.Serializer):
    current_password = serializers.CharField(max_length=128, trim_whitespace=False)
    new_password = serializers.CharField(max_length=128, trim_whitespace=False)


class _IdName(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()


class UserOut(serializers.Serializer):
    id = serializers.UUIDField()
    full_name = serializers.CharField()
    phone = serializers.CharField()
    is_platform_admin = serializers.BooleanField()
    must_change_password = serializers.BooleanField()


class _ShopRef(_IdName):
    type = serializers.CharField()


class _RegisterRef(_IdName):
    branch_id = serializers.UUIDField()


class MembershipOut(serializers.Serializer):
    membership_id = serializers.UUIDField()
    shop = _ShopRef()
    role = _IdName()
    all_branches = serializers.BooleanField()
    branches = _IdName(many=True)
    registers = _RegisterRef(many=True)


class LoginResponse(serializers.Serializer):
    user = UserOut()
    memberships = MembershipOut(many=True)
    needs_context = serializers.BooleanField()
    token = serializers.CharField(required=False, help_text="Native clients only")


class _ContextShop(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()
    name_bn = serializers.CharField()
    type = serializers.CharField()
    currency_code = serializers.CharField()
    timezone = serializers.CharField()
    default_language = serializers.CharField()
    enabled_modules = serializers.DictField()
    bin_number = serializers.CharField()
    terms_accepted = serializers.BooleanField()


class _ContextRole(_IdName):
    max_discount_percent = serializers.DecimalField(max_digits=7, decimal_places=4)
    is_owner = serializers.BooleanField()


class ContextOut(serializers.Serializer):
    shop = _ContextShop()
    branch = _IdName(allow_null=True)
    register = _IdName(allow_null=True)
    role = _ContextRole()
    permissions = serializers.ListField(child=serializers.CharField())
    open_shift_id = serializers.UUIDField(allow_null=True)


class MeResponse(serializers.Serializer):
    user = UserOut()
    context = ContextOut(allow_null=True)
    token = serializers.CharField(
        required=False, help_text="Only from auth.context, for native clients"
    )


class PinLoginRequest(serializers.Serializer):
    user_id = serializers.UUIDField()
    pin = serializers.CharField(max_length=6)


class PinRequest(serializers.Serializer):
    pin = serializers.CharField(max_length=6)


class SetPinRequest(serializers.Serializer):
    current_password = serializers.CharField(max_length=128, trim_whitespace=False)
    pin = serializers.RegexField(r"^\d{4,6}$", help_text="4 to 6 digits")


class DeviceCheckResponse(serializers.Serializer):
    register = _IdName()
    branch = _IdName()
    shop = _IdName()


class TerminalStaffOut(serializers.Serializer):
    user_id = serializers.UUIDField()
    full_name = serializers.CharField()


class AuditLogQuery(serializers.Serializer):
    actor_user_id = serializers.UUIDField(required=False)
    action = serializers.CharField(required=False, max_length=100)
    entity_type = serializers.CharField(required=False, max_length=100)
    entity_id = serializers.UUIDField(required=False)
    branch_id = serializers.UUIDField(required=False)
    date_from = serializers.DateField(required=False, help_text="In the shop's time zone")
    date_to = serializers.DateField(required=False, help_text="In the shop's time zone")


class _Actor(serializers.Serializer):
    id = serializers.UUIDField(source="actor_user.id")
    full_name = serializers.CharField(source="actor_user.full_name")


class AuditLogOut(serializers.Serializer):
    id = serializers.UUIDField()
    actor = _Actor(source="*")
    action = serializers.CharField()
    entity_type = serializers.CharField()
    entity_id = serializers.UUIDField(allow_null=True)
    old_data = serializers.JSONField(allow_null=True)
    new_data = serializers.JSONField(allow_null=True)
    ip_address = serializers.CharField()
    created_at = serializers.DateTimeField()
