"""Shop admin operations (API.md 4.4): branches, registers, roles, permissions and members.
Every write is audited (`services`); RLS keeps every query to the session's shop."""

from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any
from uuid import UUID

from django.conf import settings
from django.db.models import Prefetch, Q, QuerySet
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.permissions import BasePermission
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts import services
from apps.accounts.admin_serializers import (
    BranchIn,
    BranchOut,
    BranchQuery,
    DeviceCodeOut,
    MemberCreate,
    MemberOut,
    MemberPin,
    MemberQuery,
    MemberUpdate,
    Modules,
    ModulesRequest,
    PermissionOut,
    RegisterCreated,
    RegisterIn,
    RegisterOut,
    RegisterQuery,
    RoleIn,
    RoleOut,
    ShopOut,
    ShopSettings,
    ShopUpdate,
    TermsRequest,
)
from apps.accounts.models import (
    Branch,
    Membership,
    MembershipBranch,
    Permission,
    Register,
    Role,
    RolePermission,
    Shop,
)
from apps.accounts.permissions import HasShopContext, RequirePermission
from apps.accounts.serializers import TemporaryPasswordOut
from apps.core.errors import ApiError
from apps.core.http import client_ip
from apps.core.pagination import (
    CURSOR_PARAMS,
    PAGE_PARAMS,
    NewestFirstCursorPagination,
    SmallListPagination,
    paged,
)

TAGS = ["shop admin"]


def _actor(request: Request) -> services.Actor:
    membership = Membership.objects.select_related("role").get(id=request.auth.membership_id)
    return services.Actor(request.user, membership, request.auth.branch_id, client_ip(request))


@contextmanager
def _business_errors() -> Iterator[None]:
    """Turn service exceptions into the documented API errors."""
    try:
        yield
    except services.Conflict as exc:
        raise ApiError("CONFLICT", str(exc), status.HTTP_409_CONFLICT) from None
    except services.LastOwner as exc:
        raise ApiError("LAST_OWNER", str(exc), status.HTTP_422_UNPROCESSABLE_ENTITY) from None
    except services.Forbidden as exc:
        raise ApiError("PERMISSION_DENIED", str(exc), status.HTTP_403_FORBIDDEN) from None
    except services.InvalidInput as exc:
        raise serializers.ValidationError({exc.field: [str(exc)]}) from None
    except services.PinNotValid as exc:
        raise serializers.ValidationError({"pin": [str(exc)]}) from None
    except services.ShiftAlreadyOpen as exc:
        raise ApiError("SHIFT_ALREADY_OPEN", str(exc), status.HTTP_409_CONFLICT) from None
    except services.ShiftRequired as exc:
        raise ApiError("SHIFT_REQUIRED", str(exc), status.HTTP_409_CONFLICT) from None
    except services.PaymentPending as exc:
        raise ApiError("PAYMENT_PENDING", str(exc), status.HTTP_409_CONFLICT) from None
    except services.ApprovalRequired as exc:
        raise ApiError("APPROVAL_REQUIRED", str(exc), status.HTTP_403_FORBIDDEN) from None


def _get(queryset: QuerySet[Any], object_id: UUID) -> Any:
    found = queryset.filter(id=object_id).first()
    if found is None:  # RLS hides other shops' rows, so they are "not found" too
        raise ApiError("NOT_FOUND", "Not found.", status.HTTP_404_NOT_FOUND)
    return found


def _valid(serializer_class: type[serializers.Serializer], data: Any, **kw: Any) -> dict[str, Any]:
    serializer = serializer_class(data=data, **kw)
    serializer.is_valid(raise_exception=True)
    return dict(serializer.validated_data)


class _PerMethod(APIView):
    """A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
    a method without a code needs only a shop context."""

    codes: dict[str, str] = {}

    def get_permissions(self) -> list[BasePermission]:
        code = self.codes.get(self.request.method or "")
        return [RequirePermission.of(code)() if code else HasShopContext()]

    def page(self, queryset: QuerySet[Any], out: Any, cursor: bool = False) -> Response:
        paginator = NewestFirstCursorPagination() if cursor else SmallListPagination()
        rows = paginator.paginate_queryset(queryset, self.request, view=self) or []
        return paginator.get_paginated_response(out(rows))


# ---- Branches -------------------------------------------------------------------------------


@extend_schema(tags=TAGS)
class BranchesView(_PerMethod):
    codes = {"POST": "branch.manage"}

    @extend_schema(
        operation_id="branches_list",
        parameters=[BranchQuery, *PAGE_PARAMS],
        responses={200: paged(BranchOut, cursor=False)},
    )
    def get(self, request: Request) -> Response:
        query = _valid(BranchQuery, request.query_params)
        branches = Branch.objects.order_by("code")
        if query.get("status"):
            branches = branches.filter(status=query["status"])
        if query.get("q"):
            branches = branches.filter(Q(name__icontains=query["q"]) | Q(code=query["q"]))
        return self.page(branches, lambda rows: BranchOut(rows, many=True).data)

    @extend_schema(operation_id="branches_create", request=BranchIn, responses={201: BranchOut})
    def post(self, request: Request) -> Response:
        fields = _valid(BranchIn, request.data)
        with _business_errors():
            branch = services.create_branch(_actor(request), fields)
        return Response(BranchOut(branch).data, status=status.HTTP_201_CREATED)


@extend_schema(tags=TAGS)
class BranchView(_PerMethod):
    codes = {"PATCH": "branch.manage"}

    @extend_schema(operation_id="branches_update", request=BranchIn, responses={200: BranchOut})
    def patch(self, request: Request, branch_id: UUID) -> Response:
        branch = _get(Branch.objects.all(), branch_id)
        changes = _valid(BranchIn, request.data, partial=True)
        with _business_errors():
            branch = services.update_branch(_actor(request), branch, changes)
        return Response(BranchOut(branch).data)


# ---- Registers ------------------------------------------------------------------------------


def _branch_exists(branch_id: UUID) -> None:
    if not Branch.objects.filter(id=branch_id).exists():
        raise serializers.ValidationError({"branch_id": ["Unknown branch."]})


@extend_schema(tags=TAGS)
class RegistersView(_PerMethod):
    codes = {"GET": "register.manage", "POST": "register.manage"}

    @extend_schema(
        operation_id="registers_list",
        parameters=[RegisterQuery, *PAGE_PARAMS],
        responses={200: paged(RegisterOut, cursor=False)},
    )
    def get(self, request: Request) -> Response:
        query = _valid(RegisterQuery, request.query_params)
        registers = Register.objects.order_by("branch__code", "code")
        if query.get("branch_id"):
            registers = registers.filter(branch_id=query["branch_id"])
        if query.get("status"):
            registers = registers.filter(status=query["status"])
        return self.page(registers, lambda rows: RegisterOut(rows, many=True).data)

    @extend_schema(
        operation_id="registers_create", request=RegisterIn, responses={201: RegisterCreated}
    )
    def post(self, request: Request) -> Response:
        fields = _valid(RegisterIn, request.data)
        _branch_exists(fields["branch_id"])
        with _business_errors():
            register, code = services.create_register(_actor(request), fields)
        data = {**RegisterOut(register).data, "device_code": code}
        return Response(RegisterCreated(data).data, status=status.HTTP_201_CREATED)


@extend_schema(tags=TAGS)
class RegisterView(_PerMethod):
    codes = {"PATCH": "register.manage"}

    @extend_schema(
        operation_id="registers_update", request=RegisterIn, responses={200: RegisterOut}
    )
    def patch(self, request: Request, register_id: UUID) -> Response:
        register = _get(Register.objects.all(), register_id)
        changes = _valid(RegisterIn, request.data, partial=True)
        if "branch_id" in changes:
            _branch_exists(changes["branch_id"])
        with _business_errors():
            register = services.update_register(_actor(request), register, changes)
        return Response(RegisterOut(register).data)


@extend_schema(tags=TAGS)
class RegisterRotateView(_PerMethod):
    codes = {"POST": "register.manage"}

    @extend_schema(
        operation_id="registers_rotate_device", request=None, responses={200: DeviceCodeOut}
    )
    def post(self, request: Request, register_id: UUID) -> Response:
        register = _get(Register.objects.all(), register_id)
        code = services.rotate_register_device(_actor(request), register)
        return Response(DeviceCodeOut({"device_code": code}).data)


# ---- Roles and permissions ------------------------------------------------------------------


def _roles() -> QuerySet[Role]:
    grants = RolePermission.objects.select_related("permission").order_by("permission__code")
    return Role.objects.prefetch_related(Prefetch("role_permissions", queryset=grants))


def _role_out(role: Role) -> dict[str, Any]:
    role.grants = [  # type: ignore[attr-defined]
        {"code": g.permission.code, "requires_approval": g.requires_approval}
        for g in role.role_permissions.all()
    ]
    return RoleOut(role).data


@extend_schema(tags=TAGS)
class RolesView(_PerMethod):
    codes = {"GET": "role.manage", "POST": "role.manage"}

    @extend_schema(
        operation_id="roles_list",
        parameters=PAGE_PARAMS,
        responses={200: paged(RoleOut, cursor=False)},
    )
    def get(self, request: Request) -> Response:
        return self.page(_roles().order_by("name"), lambda rows: [_role_out(r) for r in rows])

    @extend_schema(operation_id="roles_create", request=RoleIn, responses={201: RoleOut})
    def post(self, request: Request) -> Response:
        fields = _valid(RoleIn, request.data)
        with _business_errors():
            role = services.create_role(_actor(request), fields)
        return Response(_role_out(_get(_roles(), role.id)), status=status.HTTP_201_CREATED)


@extend_schema(tags=TAGS)
class RoleView(_PerMethod):
    codes = {"GET": "role.manage", "PATCH": "role.manage", "DELETE": "role.manage"}

    @extend_schema(operation_id="roles_get", responses={200: RoleOut})
    def get(self, request: Request, role_id: UUID) -> Response:
        return Response(_role_out(_get(_roles(), role_id)))

    @extend_schema(operation_id="roles_update", request=RoleIn, responses={200: RoleOut})
    def patch(self, request: Request, role_id: UUID) -> Response:
        role = _get(Role.objects.all(), role_id)
        changes = _valid(RoleIn, request.data, partial=True)
        with _business_errors():
            services.update_role(_actor(request), role, changes)
        return Response(_role_out(_get(_roles(), role_id)))

    @extend_schema(operation_id="roles_delete", responses={204: None})
    def delete(self, request: Request, role_id: UUID) -> Response:
        role = _get(Role.objects.all(), role_id)
        with _business_errors():
            services.delete_role(_actor(request), role)
        return Response(status=status.HTTP_204_NO_CONTENT)


@extend_schema(tags=TAGS)
class PermissionsView(_PerMethod):
    codes = {"GET": "role.manage"}

    @extend_schema(
        operation_id="permissions_list",
        parameters=PAGE_PARAMS,
        responses={200: paged(PermissionOut, cursor=False)},
    )
    def get(self, request: Request) -> Response:
        return self.page(
            Permission.objects.order_by("code"), lambda rows: PermissionOut(rows, many=True).data
        )


# ---- Members --------------------------------------------------------------------------------


def _members() -> QuerySet[Membership]:
    limits = MembershipBranch.objects.select_related("branch").order_by("branch__code")
    return Membership.objects.select_related("user", "role").prefetch_related(
        Prefetch("membership_branches", queryset=limits)
    )


def _member_out(member: Membership) -> dict[str, Any]:
    """Only this shop's membership: nothing about the person's other shops (API.md 4.4)."""
    data = {
        "id": member.id,
        "user": member.user,
        "role": member.role,
        "all_branches": member.all_branches,
        "branch_list": [mb.branch for mb in member.membership_branches.all()],
        "status": member.status,
        "has_pin": bool(member.pin_hash),
        "pin_locked_until": member.pin_locked_until,
        "joined_at": member.joined_at,
    }
    return MemberOut(data).data


@extend_schema(tags=TAGS)
class MembersView(_PerMethod):
    codes = {"GET": "member.manage", "POST": "member.manage"}

    @extend_schema(
        operation_id="members_list",
        parameters=[MemberQuery, *CURSOR_PARAMS],
        responses={200: paged(MemberOut, cursor=True)},
    )
    def get(self, request: Request) -> Response:
        query = _valid(MemberQuery, request.query_params)
        members = _members()
        if query.get("role_id"):
            members = members.filter(role_id=query["role_id"])
        if query.get("status"):
            members = members.filter(status=query["status"])
        else:
            members = members.exclude(status=Membership.Status.REMOVED)
        if query.get("branch_id"):
            members = members.filter(
                Q(all_branches=True) | Q(membership_branches__branch_id=query["branch_id"])
            ).distinct()
        if query.get("q"):
            members = members.filter(
                Q(user__full_name__icontains=query["q"]) | Q(user__phone=query["q"])
            )
        return self.page(members, lambda rows: [_member_out(m) for m in rows], cursor=True)

    @extend_schema(operation_id="members_create", request=MemberCreate, responses={201: MemberOut})
    def post(self, request: Request) -> Response:
        fields = _valid(MemberCreate, request.data)
        with _business_errors():
            member = services.create_member(_actor(request), fields)
        return Response(_member_out(_get(_members(), member.id)), status=status.HTTP_201_CREATED)


@extend_schema(tags=TAGS)
class MemberView(_PerMethod):
    codes = {"GET": "member.manage", "PATCH": "member.manage", "DELETE": "member.manage"}

    @extend_schema(operation_id="members_get", responses={200: MemberOut})
    def get(self, request: Request, member_id: UUID) -> Response:
        return Response(_member_out(_get(_members(), member_id)))

    @extend_schema(operation_id="members_update", request=MemberUpdate, responses={200: MemberOut})
    def patch(self, request: Request, member_id: UUID) -> Response:
        member = _get(_members(), member_id)
        changes = _valid(MemberUpdate, request.data, partial=True)
        with _business_errors():
            services.update_member(_actor(request), member, changes)
        return Response(_member_out(_get(_members(), member_id)))

    @extend_schema(operation_id="members_delete", responses={204: None})
    def delete(self, request: Request, member_id: UUID) -> Response:
        member = _get(_members(), member_id)
        with _business_errors():
            services.remove_member(_actor(request), member)
        return Response(status=status.HTTP_204_NO_CONTENT)


@extend_schema(tags=TAGS)
class MemberPinView(_PerMethod):
    codes = {"PUT": "member.manage"}

    @extend_schema(operation_id="members_set_pin", request=MemberPin, responses={204: None})
    def put(self, request: Request, member_id: UUID) -> Response:
        member = _get(_members(), member_id)
        pin = _valid(MemberPin, request.data)["pin"]
        with _business_errors():
            services.set_member_pin(_actor(request), member, pin)
        return Response(status=status.HTTP_204_NO_CONTENT)


@extend_schema(tags=TAGS)
class MemberUnlockPinView(_PerMethod):
    codes = {"POST": "member.unlock_pin"}

    @extend_schema(operation_id="members_unlock_pin", request=None, responses={204: None})
    def post(self, request: Request, member_id: UUID) -> Response:
        services.unlock_member_pin(_actor(request), _get(_members(), member_id))
        return Response(status=status.HTTP_204_NO_CONTENT)


@extend_schema(tags=TAGS)
class MemberResetPasswordView(_PerMethod):
    codes = {"POST": "member.manage"}

    @extend_schema(
        operation_id="members_reset_password", request=None, responses={200: TemporaryPasswordOut}
    )
    def post(self, request: Request, member_id: UUID) -> Response:
        member = _get(_members(), member_id)
        with _business_errors():
            password = services.reset_member_password(_actor(request), member)
        return Response(TemporaryPasswordOut({"temporary_password": password}).data)


# ---- Shop, settings and terms (API.md 4.4, B2-01) -------------------------------------------


def _shop_out(shop: Shop) -> dict[str, Any]:
    data = {f: getattr(shop, f) for f in ShopOut().fields if hasattr(shop, f)}
    data["current_terms_version"] = settings.CURRENT_TERMS_VERSION
    return ShopOut(data).data


@extend_schema(tags=TAGS)
class ShopView(_PerMethod):
    codes = {"PATCH": "shop.settings.update"}
    allow_without_terms = True  # members must see whose shop asks them to wait (D-067)

    def check_permissions(self, request: Request) -> None:
        # Only reading the shop works before the terms are accepted.
        self.allow_without_terms = request.method == "GET"
        super().check_permissions(request)

    @extend_schema(operation_id="shop_get", responses={200: ShopOut})
    def get(self, request: Request) -> Response:
        return Response(_shop_out(Shop.objects.get(id=request.shop_id)))

    @extend_schema(operation_id="shop_update", request=ShopUpdate, responses={200: ShopOut})
    def patch(self, request: Request) -> Response:
        changes = _valid(ShopUpdate, request.data, partial=True)
        shop = services.update_shop_details(_actor(request), changes)
        return Response(_shop_out(shop))


@extend_schema(tags=TAGS)
class TermsAcceptanceView(_PerMethod):
    allow_without_terms = True

    @extend_schema(operation_id="shop_accept_terms", request=TermsRequest, responses={204: None})
    def post(self, request: Request) -> Response:
        version = _valid(TermsRequest, request.data)["terms_version"]
        with _business_errors():
            services.accept_terms(_actor(request), version)
        return Response(status=status.HTTP_204_NO_CONTENT)


@extend_schema(tags=TAGS)
class SettingsView(_PerMethod):
    codes = {"GET": "shop.settings.update", "PATCH": "shop.settings.update"}

    @extend_schema(operation_id="settings_get", responses={200: ShopSettings})
    def get(self, request: Request) -> Response:
        shop = Shop.objects.get(id=request.shop_id)
        return Response(ShopSettings(services.shop_settings(shop)).data)

    @extend_schema(
        operation_id="settings_update", request=ShopSettings, responses={200: ShopSettings}
    )
    def patch(self, request: Request) -> Response:
        changes = _valid(ShopSettings, request.data, partial=True)
        if "loyalty_rule" in changes:
            changes["loyalty_rule"] = dict(changes["loyalty_rule"])
        if changes.get("scale_barcode") is not None:
            changes["scale_barcode"] = dict(changes["scale_barcode"])
        result = services.update_settings(_actor(request), changes)
        return Response(ShopSettings(result).data)


@extend_schema(tags=TAGS)
class ModulesView(_PerMethod):
    codes = {"PATCH": "shop.settings.update"}

    @extend_schema(
        operation_id="settings_modules_update", request=ModulesRequest, responses={200: Modules}
    )
    def patch(self, request: Request) -> Response:
        modules = _valid(ModulesRequest, request.data)["enabled_modules"]
        return Response(services.update_modules(_actor(request), dict(modules)))
