"""Request and response shapes of the shop admin operations (API.md 4.4)."""

from rest_framework import serializers

from apps.accounts.models import Branch, Membership, Register


class BranchIn(serializers.Serializer):
    code = serializers.CharField(max_length=10)
    name = serializers.CharField(max_length=200)
    address = serializers.CharField(required=False, allow_blank=True)
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True)
    bin_number = serializers.CharField(max_length=20, required=False, allow_blank=True)
    status = serializers.ChoiceField(choices=Branch.Status.choices, required=False)


class BranchOut(serializers.Serializer):
    id = serializers.UUIDField()
    code = serializers.CharField()
    name = serializers.CharField()
    address = serializers.CharField()
    phone = serializers.CharField()
    bin_number = serializers.CharField()
    status = serializers.CharField()


class BranchQuery(serializers.Serializer):
    status = serializers.ChoiceField(choices=Branch.Status.choices, required=False)
    q = serializers.CharField(required=False, allow_blank=True)


class RegisterIn(serializers.Serializer):
    branch_id = serializers.UUIDField()
    code = serializers.CharField(max_length=10)
    name = serializers.CharField(max_length=100)
    status = serializers.ChoiceField(choices=Register.Status.choices, required=False)


class RegisterOut(serializers.Serializer):
    id = serializers.UUIDField()
    branch_id = serializers.UUIDField()
    code = serializers.CharField()
    name = serializers.CharField()
    status = serializers.CharField()


class RegisterCreated(RegisterOut):
    device_code = serializers.CharField(help_text="Shown once; only its hash is stored (D-033)")


class DeviceCodeOut(serializers.Serializer):
    device_code = serializers.CharField(help_text="Shown once; the old code stops working")


class RegisterQuery(serializers.Serializer):
    branch_id = serializers.UUIDField(required=False)
    status = serializers.ChoiceField(choices=Register.Status.choices, required=False)


class Grant(serializers.Serializer):
    code = serializers.CharField(max_length=100)
    requires_approval = serializers.BooleanField(required=False, default=False)


class RoleIn(serializers.Serializer):
    name = serializers.CharField(max_length=100)
    max_discount_percent = serializers.DecimalField(
        max_digits=7, decimal_places=4, min_value=0, max_value=100, required=False
    )
    permissions = Grant(many=True)


class RoleOut(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()
    is_owner = serializers.BooleanField()
    is_system = serializers.BooleanField()
    max_discount_percent = serializers.DecimalField(max_digits=7, decimal_places=4)
    permissions = Grant(many=True, source="grants")


class PermissionOut(serializers.Serializer):
    code = serializers.CharField()
    description = serializers.CharField()
    area = serializers.CharField()


class MemberCreate(serializers.Serializer):
    full_name = serializers.CharField(max_length=200)
    phone = serializers.CharField(max_length=20)
    email = serializers.EmailField(required=False, allow_null=True, default=None)
    password = serializers.CharField(
        max_length=128,
        required=False,
        allow_blank=True,
        trim_whitespace=False,
        default="",
        help_text="Needed only for a new account; an existing account keeps its password.",
    )
    role_id = serializers.UUIDField()
    all_branches = serializers.BooleanField(required=False, default=False)
    branch_ids = serializers.ListField(child=serializers.UUIDField(), required=False, default=list)
    pin = serializers.RegexField(r"^\d{4,6}$", required=False, allow_blank=True)


class MemberUpdate(serializers.Serializer):
    role_id = serializers.UUIDField(required=False)
    all_branches = serializers.BooleanField(required=False)
    branch_ids = serializers.ListField(child=serializers.UUIDField(), required=False)
    status = serializers.ChoiceField(
        choices=[Membership.Status.ACTIVE, Membership.Status.SUSPENDED], required=False
    )


class _MemberUser(serializers.Serializer):
    id = serializers.UUIDField()
    full_name = serializers.CharField()
    phone = serializers.CharField()
    email = serializers.EmailField(allow_null=True)


class _Ref(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()


class MemberOut(serializers.Serializer):
    id = serializers.UUIDField()
    user = _MemberUser()
    role = _Ref()
    all_branches = serializers.BooleanField()
    branches = _Ref(many=True, source="branch_list")
    status = serializers.CharField()
    has_pin = serializers.BooleanField()
    pin_locked_until = serializers.DateTimeField(allow_null=True)
    joined_at = serializers.DateTimeField()


class MemberQuery(serializers.Serializer):
    role_id = serializers.UUIDField(required=False)
    branch_id = serializers.UUIDField(required=False)
    status = serializers.ChoiceField(choices=Membership.Status.choices, required=False)
    q = serializers.CharField(required=False, allow_blank=True)


class MemberPin(serializers.Serializer):
    pin = serializers.RegexField(r"^\d{4,6}$", help_text="4 to 6 digits")
