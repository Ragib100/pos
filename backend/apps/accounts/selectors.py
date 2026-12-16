"""Read queries of the accounts app, for other apps and views."""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from django.conf import settings
from django.db import connection
from django.db.models import Count, Q, QuerySet
from django.utils import timezone

from apps.accounts.models import (
    AuthSession,
    Branch,
    Membership,
    MembershipBranch,
    Notification,
    Register,
    RolePermission,
    Shift,
    Shop,
    ShopType,
)
from apps.accounts.presets import APPROVAL_CODES, BASE_SETTINGS
from apps.core.tenancy import set_shop_context


@dataclass(frozen=True)
class MembershipRow:
    """One of a user's memberships, as the D-031 lookup returns it before any shop context."""

    membership_id: UUID
    membership_status: str
    all_branches: bool
    shop_id: UUID
    shop_name: str
    shop_name_bn: str
    shop_type: str
    shop_status: str
    role_id: UUID
    role_name: str
    role_is_owner: bool

    @property
    def usable(self) -> bool:
        """The member may work in this shop now."""
        return self.membership_status == "active" and self.shop_status == "active"


def user_memberships(user_id: UUID) -> list[MembershipRow]:
    """All memberships of one user, through the SECURITY DEFINER lookup (D-031). Works without a
    shop context; returns nothing about other users."""
    with connection.cursor() as cursor:
        cursor.execute("SELECT * FROM auth_user_memberships(%s)", [user_id])
        return [MembershipRow(*row) for row in cursor.fetchall()]


def usable_membership(user_id: UUID, membership_id: UUID) -> MembershipRow | None:
    """The user's membership with this ID if it is active in an active shop, else None."""
    for row in user_memberships(user_id):
        if row.membership_id == membership_id and row.usable:
            return row
    return None


def session_by_token_hash(token_hash: str) -> AuthSession | None:
    return AuthSession.objects.select_related("user").filter(token_hash=token_hash).first()


def allowed_branches(membership: Membership) -> list[Branch]:
    """Active branches the member may work in. Needs the membership's shop in the context."""
    branches = Branch.objects.filter(shop_id=membership.shop_id, status=Branch.Status.ACTIVE)
    if not membership.all_branches:
        allowed = MembershipBranch.objects.filter(membership=membership).values("branch_id")
        branches = branches.filter(id__in=allowed)
    return list(branches.order_by("code"))


def may_use_branch(membership_id: UUID, branch_id: UUID) -> bool:
    """Whether the member may work with this branch's data (an active branch they are allowed
    in). Needs the membership's shop in the context."""
    return branch_id in allowed_branch_ids(membership_id)


def allowed_branch_ids(membership_id: UUID) -> set[UUID]:
    """Ids of the active branches the member may work in (API.md 2: branch scope)."""
    membership = Membership.objects.get(id=membership_id)
    return {b.id for b in allowed_branches(membership)}


def shop_setting(shop_id: UUID, key: str) -> Any:
    """One shop setting (API.md settings.get): the shop's own value, or the starting value."""
    own = Shop.objects.filter(id=shop_id).values_list("settings", flat=True).first() or {}
    return own.get(key, BASE_SETTINGS[key])


def module_enabled(shop_id: UUID, code: str) -> bool:
    """Whether the shop has a feature module switched on (`shops.enabled_modules`, FR-CFG-02)."""
    modules = Shop.objects.filter(id=shop_id).values_list("enabled_modules", flat=True).first()
    return bool((modules or {}).get(code, False))


def letterhead(shop_id: UUID, branch_id: UUID) -> dict[str, dict[str, str]]:
    """The shop's and branch's name, BIN and contact details for printed documents."""
    shop = Shop.objects.get(id=shop_id)
    branch = Branch.objects.get(id=branch_id)
    return {
        "shop": {
            "name": shop.name,
            "name_bn": shop.name_bn,
            "bin_number": shop.bin_number,
            "phone": shop.phone,
            "email": shop.email,
            "address": "",
        },
        "branch": {
            "name": branch.name,
            "name_bn": "",
            "bin_number": branch.bin_number or shop.bin_number,
            "phone": branch.phone or shop.phone,
            "email": shop.email,
            "address": branch.address,
        },
    }


def is_owner(membership_id: UUID) -> bool:
    return Membership.objects.filter(id=membership_id, role__is_owner=True).exists()


def needs_approval(membership_id: UUID, code: str) -> bool:
    """Whether the member's role holds `code` marked as needing a manager's approval (D-083).
    Owners never need one. Needs the membership's shop in the context."""
    role = Membership.objects.select_related("role").get(id=membership_id).role
    if role.is_owner:
        return False
    return RolePermission.objects.filter(
        role_id=role.id, permission__code=code, requires_approval=True
    ).exists()


def shop_timezone(shop_id: UUID) -> ZoneInfo:
    tz = Shop.objects.filter(id=shop_id).values_list("timezone", flat=True).first()
    return ZoneInfo(tz or settings.SHOP_DEFAULT_TIMEZONE)


def shop_today(shop_id: UUID) -> date:
    """Today's date in the shop's time zone (times are stored in UTC)."""
    return timezone.now().astimezone(shop_timezone(shop_id)).date()


def membership_choices(user_id: UUID) -> list[dict[str, Any]]:
    """`auth.memberships`: the shops, branches and registers the user may choose as a context.

    Must run inside a transaction: it opens the user's own shops (from the verified D-031 lookup,
    never from client input) to read their branches and registers under RLS.
    """
    rows = [row for row in user_memberships(user_id) if row.usable]
    if not rows:
        return []
    set_shop_context([row.shop_id for row in rows])
    members = {
        m.id: m for m in Membership.objects.filter(id__in=[row.membership_id for row in rows])
    }
    result = []
    for row in rows:
        branches = allowed_branches(members[row.membership_id])
        registers = Register.objects.filter(
            branch__in=branches, status=Register.Status.ACTIVE
        ).order_by("code")
        result.append(
            {
                "membership_id": row.membership_id,
                "shop": {"id": row.shop_id, "name": row.shop_name, "type": row.shop_type},
                "role": {"id": row.role_id, "name": row.role_name},
                "all_branches": row.all_branches,
                "branches": [{"id": b.id, "name": b.name} for b in branches],
                "registers": [
                    {"id": r.id, "name": r.name, "branch_id": r.branch_id} for r in registers
                ],
            }
        )
    return result


def permission_codes(role_id: UUID) -> list[str]:
    return sorted(
        RolePermission.objects.filter(role_id=role_id).values_list("permission__code", flat=True)
    )


def me(session: AuthSession) -> dict[str, Any]:
    """`auth.me`: the user and the session's context (null before one is chosen). The context's
    shop must already be set for the transaction (the authentication class does that)."""
    user = session.user
    data: dict[str, Any] = {
        "user": {
            "id": user.id,
            "full_name": user.full_name,
            "phone": user.phone,
            "is_platform_admin": user.is_platform_admin,
            "must_change_password": user.must_change_password,
        },
        "context": None,
    }
    if session.membership_id is None:
        return data
    membership = Membership.objects.select_related("role", "shop", "shop__shop_type").get(
        id=session.membership_id
    )
    shop, role = membership.shop, membership.role
    branch = Branch.objects.filter(id=session.branch_id).first() if session.branch_id else None
    register = (
        Register.objects.filter(id=session.register_id).first() if session.register_id else None
    )
    data["context"] = {
        "shop": {
            "id": shop.id,
            "name": shop.name,
            "name_bn": shop.name_bn,
            "type": shop.shop_type.code,
            "currency_code": shop.currency_code,
            "timezone": shop.timezone,
            "default_language": shop.default_language,
            "enabled_modules": shop.enabled_modules,
            "bin_number": shop.bin_number,
            "terms_accepted": shop.terms_version == settings.CURRENT_TERMS_VERSION,
        },
        "branch": {"id": branch.id, "name": branch.name} if branch else None,
        "register": {"id": register.id, "name": register.name} if register else None,
        "role": {
            "id": role.id,
            "name": role.name,
            "max_discount_percent": role.max_discount_percent,
            "is_owner": role.is_owner,
        },
        "permissions": permission_codes(role.id),
        "open_shift_id": None,  # shifts arrive in B1-04
    }
    return data


# ---- Terminal lookups (D-031, D-033): before a shop context, from a verified device code ----


@dataclass(frozen=True)
class DeviceRegister:
    register_id: UUID
    register_name: str
    branch_id: UUID
    branch_name: str
    shop_id: UUID
    shop_name: str


@dataclass(frozen=True)
class PinMember:
    membership_id: UUID
    shop_id: UUID
    branch_id: UUID


def register_by_device_hash(token_hash: str) -> DeviceRegister | None:
    """The active register (in an active branch and shop) with this device code hash."""
    with connection.cursor() as cursor:
        cursor.execute("SELECT * FROM auth_register_by_device(%s)", [token_hash])
        row = cursor.fetchone()
    return DeviceRegister(*row) if row else None


def terminal_staff(register_id: UUID) -> list[dict[str, Any]]:
    """Members who may work at this register's branch and have a PIN (the PIN screen)."""
    with connection.cursor() as cursor:
        cursor.execute("SELECT * FROM auth_terminal_staff(%s)", [register_id])
        return [{"user_id": user_id, "full_name": name} for user_id, name in cursor.fetchall()]


def pin_member(register_id: UUID, user_id: UUID) -> PinMember | None:
    """The user's membership for PIN login at this register, if they may use it."""
    with connection.cursor() as cursor:
        cursor.execute("SELECT * FROM auth_pin_membership(%s, %s)", [register_id, user_id])
        row = cursor.fetchone()
    return PinMember(*row) if row else None


def role_allows(membership_id: UUID, code: str) -> bool:
    """Whether the membership's role grants a permission code; owners hold every code.
    Needs the membership's shop in the context."""
    role = Membership.objects.select_related("role").get(id=membership_id).role
    return (
        role.is_owner
        or RolePermission.objects.filter(role_id=role.id, permission__code=code).exists()
    )


def discount_limit(membership_id: UUID) -> Any:
    """The most manual discount, in percent of the bill, the member may give without a manager
    (D-052): None for owners (no limit), the role's `max_discount_percent` with `sale.discount`,
    otherwise 0. Needs the membership's shop in the context."""
    role = Membership.objects.select_related("role").get(id=membership_id).role
    if role.is_owner:
        return None
    grants = RolePermission.objects.filter(role_id=role.id, permission__code="sale.discount")
    if not grants.exists():
        return 0
    return role.max_discount_percent


@dataclass(frozen=True)
class OpenShift:
    id: UUID
    branch_id: UUID
    register_id: UUID


def open_shift(user_id: UUID) -> OpenShift | None:
    """The user's open shift in the context's shop (rule 9: at most one)."""
    row = (
        Shift.objects.filter(user_id=user_id, status=Shift.Status.OPEN)
        .values("id", "branch_id", "register_id")
        .first()
    )
    return OpenShift(**row) if row else None


def shift_is_open(shift_id: UUID) -> bool:
    return Shift.objects.filter(id=shift_id, status=Shift.Status.OPEN).exists()


# ---- Platform admin reads (API.md 4.3) ------------------------------------------------------


def platform_shops(
    q: str = "", status: str = "", shop_type_id: UUID | None = None
) -> QuerySet[Shop]:
    """Shops for the platform list: the global `shops` table only (D-031)."""
    shops = Shop.objects.select_related("shop_type").order_by("-created_at", "-id")
    if q:
        shops = shops.filter(Q(name__icontains=q) | Q(name_bn__icontains=q) | Q(phone=q))
    if status:
        shops = shops.filter(status=status)
    if shop_type_id is not None:
        shops = shops.filter(shop_type_id=shop_type_id)
    return shops


def shop_counts(shop_ids: list[UUID]) -> dict[UUID, dict[str, int]]:
    """Active owners and branches per shop. Needs those shops in the context."""
    counts = {shop_id: {"owners_count": 0, "branches_count": 0} for shop_id in shop_ids}
    owners = (
        Membership.objects.filter(
            shop_id__in=shop_ids, status=Membership.Status.ACTIVE, role__is_owner=True
        )
        .values("shop_id")
        .annotate(n=Count("id"))
    )
    for row in owners:
        counts[row["shop_id"]]["owners_count"] = row["n"]
    branches = Branch.objects.filter(shop_id__in=shop_ids).values("shop_id").annotate(n=Count("id"))
    for row in branches:
        counts[row["shop_id"]]["branches_count"] = row["n"]
    return counts


def shop_owners(shop_id: UUID) -> list[dict[str, Any]]:
    """Active owners of a shop. Needs the shop in the context."""
    members = (
        Membership.objects.filter(
            shop_id=shop_id, status=Membership.Status.ACTIVE, role__is_owner=True
        )
        .select_related("user")
        .order_by("user__full_name")
    )
    return [
        {"user_id": m.user_id, "full_name": m.user.full_name, "phone": m.user.phone}
        for m in members
    ]


# ---- Approvals (D-083) ----------------------------------------------------------------------


def approvers(
    branch_id: UUID, action: str, exclude_user_id: UUID | None = None
) -> QuerySet[Membership]:
    """Members who can approve `action` in this branch: active, with an active account and a
    PIN, allowed in the branch, and an owner or holding the action's code without needing
    approval themselves (D-083). Needs the shop in the context."""
    code = APPROVAL_CODES[action]
    approving_roles = RolePermission.objects.filter(
        permission__code=code, requires_approval=False
    ).values("role_id")
    members = (
        Membership.objects.filter(status=Membership.Status.ACTIVE, user__status="active")
        .exclude(pin_hash="")
        .filter(Q(role__is_owner=True) | Q(role_id__in=approving_roles))
        .filter(Q(all_branches=True) | Q(membership_branches__branch_id=branch_id))
        .select_related("user")
        .distinct()
        .order_by("user__full_name")
    )
    if exclude_user_id is not None:
        members = members.exclude(user_id=exclude_user_id)
    return members


# ---- Shift reports (B2-04: the query base for the reports app) -------------------------------


def closed_shifts(
    *,
    closed_from: datetime | None = None,
    closed_to: datetime | None = None,
    branch_id: UUID | None = None,
    user_id: UUID | None = None,
) -> QuerySet[Shift]:
    """Closed shifts with their frozen Z-report, newest first: the base the reports app reads
    shift and cash figures from (D-038). Needs the shop in the context."""
    rows = (
        Shift.objects.filter(status=Shift.Status.CLOSED)
        .select_related("z_report", "branch", "register", "user")
        .order_by("-closed_at", "-id")
    )
    if closed_from is not None:
        rows = rows.filter(closed_at__gte=closed_from)
    if closed_to is not None:
        rows = rows.filter(closed_at__lte=closed_to)
    if branch_id is not None:
        rows = rows.filter(branch_id=branch_id)
    if user_id is not None:
        rows = rows.filter(user_id=user_id)
    return rows


def shop_type_attributes(shop_type_code: str) -> list[dict[str, Any]]:
    """A shop type's starting custom product fields (D-082), for the catalog's shop-created step.
    `shop_types` is a global table: no context needed."""
    shop_type = ShopType.objects.filter(code=shop_type_code).first()
    return list(shop_type.default_attributes) if shop_type is not None else []


# ---- Alerts (B1-12, FR-N-01, D-095) ---------------------------------------------------------


def alert_recipients(code: str, branch_id: UUID | None = None) -> list[UUID]:
    """User ids who get an alert about data guarded by `code`: active members holding
    `notification.view` and `code` (owners hold every code), allowed in the branch when the alert
    is about one. Needs the shop in the context."""

    def holders(c: str) -> QuerySet[RolePermission, UUID]:
        return RolePermission.objects.filter(permission__code=c).values_list("role_id", flat=True)

    members = Membership.objects.filter(
        status=Membership.Status.ACTIVE, user__status="active"
    ).filter(
        Q(role__is_owner=True)
        | (Q(role_id__in=holders("notification.view")) & Q(role_id__in=holders(code)))
    )
    if branch_id is not None:
        members = members.filter(Q(all_branches=True) | Q(membership_branches__branch_id=branch_id))
    return list(members.values_list("user_id", flat=True).distinct())


def recently_alerted(
    notification_type: str, entity_id: UUID, since: datetime, branch_id: UUID | None = None
) -> bool:
    """Whether an alert of this type about this record was raised since `since` (so a daily job
    does not repeat itself every day), at this branch when one is given (B2-12: a variant low at
    two branches is two alerts)."""
    rows = Notification.objects.filter(
        notification_type=notification_type, entity_id=entity_id, created_at__gte=since
    )
    if branch_id is not None:
        rows = rows.filter(branch_id=branch_id)
    return rows.exists()


@dataclass(frozen=True)
class OpenShiftRow:
    id: UUID
    branch_id: UUID
    user_name: str
    register_name: str
    opened_at: datetime


def open_shifts(branch_ids: list[UUID]) -> list[OpenShiftRow]:
    """Shifts open now at these branches, oldest first (B1-07, the dashboard)."""
    rows = (
        Shift.objects.filter(status=Shift.Status.OPEN, branch_id__in=branch_ids)
        .select_related("user", "register")
        .order_by("opened_at")
    )
    return [
        OpenShiftRow(s.id, s.branch_id, s.user.full_name, s.register.name, s.opened_at)
        for s in rows
    ]


def existing_branch_ids(branch_ids: Iterable[UUID]) -> set[UUID]:
    """Which of these branches exist in the session's shop (RLS), for `promotions` (B1-11)."""
    return set(Branch.objects.filter(id__in=set(branch_ids)).values_list("id", flat=True))


def active_branch_ids() -> list[UUID]:
    """The session's shop's active branches (RLS), for the daily stock alerts (B2-12)."""
    return list(
        Branch.objects.filter(status=Branch.Status.ACTIVE)
        .order_by("code")
        .values_list("id", flat=True)
    )
