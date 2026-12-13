"""Write operations of the accounts app. Other apps call these, never its models directly."""

import hashlib
import logging
import re
import secrets
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from django.conf import settings
from django.contrib.auth import password_validation
from django.contrib.auth.hashers import check_password, make_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, connection, transaction
from django.db.models import Q, Sum
from django.utils import timezone
from django.utils.module_loading import import_string

from apps.accounts import shifts
from apps.accounts.models import (
    Approval,
    AuthSession,
    BackgroundJob,
    Branch,
    CashMovement,
    Membership,
    MembershipBranch,
    Notification,
    NumberSequence,
    Permission,
    Register,
    Role,
    RolePermission,
    Shift,
    Shop,
    ShopType,
    User,
    ZReport,
)
from apps.accounts.presets import BASE_SETTINGS, DEFAULT_ROLES, MODULES
from apps.accounts.selectors import (
    DeviceRegister,
    alert_recipients,
    allowed_branches,
    approvers,
    pin_member,
    register_by_device_hash,
    usable_membership,
    user_memberships,
)
from apps.audit.services import record, record_setting_changes
from apps.core.tenancy import set_shop_context, shop_context

# A password hash checked when the login name is unknown, so both cases take the same time.
_DUMMY_PASSWORD_HASH = make_password(secrets.token_urlsafe(16))


log = logging.getLogger(__name__)


class InvalidCredentials(Exception):
    """Wrong login name or password (`AUTH_INVALID_CREDENTIALS`)."""


class AccountLocked(Exception):
    """Too many wrong passwords (`AUTH_LOCKED`, D-043)."""

    def __init__(self, locked_until: datetime) -> None:
        super().__init__("Account locked.")
        self.locked_until = locked_until


class PinLocked(AccountLocked):
    """Too many wrong PINs (`AUTH_LOCKED`, D-043)."""


class PinNotValid(Exception):
    """A PIN must be 4 to 6 digits (`VALIDATION_ERROR`)."""


class DeviceNotFound(Exception):
    """No active register has this device code (`NOT_FOUND`)."""


class ContextNotAllowed(Exception):
    """The membership, branch or register cannot be chosen (`PERMISSION_DENIED`)."""


# ---- Tokens ---------------------------------------------------------------------------------


def new_token() -> str:
    """A long random opaque session token (D-020). Shown to the client once, never stored."""
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    """SHA-256 of the token; only this is stored (D-020). A fast hash is fine for a random token."""
    return hashlib.sha256(token.encode()).hexdigest()


# ---- Password login and lockout (D-043) -----------------------------------------------------


def _find_user(identifier: str) -> User | None:
    identifier = identifier.strip()
    return (
        User.objects.select_for_update()
        .filter(Q(phone=identifier) | Q(email__iexact=identifier))
        .first()
    )


def _lock_minutes(lockout_count: int) -> int:
    minutes = settings.LOGIN_LOCK_MINUTES * (2**lockout_count)
    return int(min(minutes, settings.LOGIN_LOCK_MAX_MINUTES))


def check_password_login(identifier: str, password: str) -> User:
    """The user for a phone or email and password, counting wrong passwords (D-043).

    Commits its own counter changes, so call it outside a request transaction: a wrong password
    must still be counted when the request fails.
    """
    now = timezone.now()
    locked_until: datetime | None = None
    valid_user: User | None = None
    with transaction.atomic():
        user = _find_user(identifier)
        if user is None or not user.is_active:
            User(password=_DUMMY_PASSWORD_HASH).check_password(password)  # same timing
        elif user.locked_until is not None and user.locked_until > now:
            locked_until = user.locked_until
        elif user.check_password(password):
            user.failed_login_count = 0
            user.lockout_count = 0
            user.locked_until = None
            user.save(update_fields=["failed_login_count", "lockout_count", "locked_until"])
            valid_user = user
        else:
            user.failed_login_count += 1
            if user.failed_login_count >= settings.LOGIN_MAX_FAILURES:
                user.locked_until = now + timedelta(minutes=_lock_minutes(user.lockout_count))
                user.lockout_count += 1
                user.failed_login_count = 0
                locked_until = user.locked_until
            user.save(update_fields=["failed_login_count", "lockout_count", "locked_until"])
    if locked_until is not None:
        raise AccountLocked(locked_until)
    if valid_user is None:
        raise InvalidCredentials()
    return valid_user


# ---- Sessions (D-020, D-043) ----------------------------------------------------------------


@dataclass(frozen=True)
class SessionLimits:
    lifetime: timedelta
    idle: timedelta | None


def session_limits(client_type: str) -> SessionLimits:
    limits = settings.AUTH_SESSION_LIMITS[client_type]
    idle = limits["idle"]
    return SessionLimits(
        lifetime=timedelta(minutes=int(limits["lifetime"] or 0)),
        idle=timedelta(minutes=idle) if idle is not None else None,
    )


def session_is_live(session: AuthSession, now: datetime | None = None) -> bool:
    """Not revoked, not past its lifetime and not idle for too long (D-043)."""
    now = now or timezone.now()
    if session.revoked_at is not None or session.expires_at <= now:
        return False
    idle = session_limits(session.client_type).idle
    return idle is None or session.last_seen_at + idle > now


def start_session(
    user: User, client_type: str, ip_address: str = "", user_agent: str = ""
) -> tuple[AuthSession, str]:
    """A new session without a shop context, and its token (returned once)."""
    now = timezone.now()
    token = new_token()
    session = AuthSession.objects.create(
        user=user,
        token_hash=hash_token(token),
        client_type=client_type,
        last_seen_at=now,
        expires_at=now + session_limits(client_type).lifetime,
        ip_address=ip_address[:45],
        user_agent=user_agent[:300],
    )
    return session, token


def touch_session(session: AuthSession) -> None:
    """Record activity for the idle limit, at most once a minute to spare writes."""
    now = timezone.now()
    if now - session.last_seen_at >= timedelta(minutes=1):
        AuthSession.objects.filter(id=session.id).update(last_seen_at=now)
        session.last_seen_at = now


def choose_context(
    session: AuthSession,
    membership_id: UUID,
    branch_id: UUID,
    register_id: UUID | None = None,
) -> str:
    """Set the session's shop, branch and optional register, and rotate its token (D-020).

    The membership must be the user's own and active in an active shop; the branch one the
    member may use; the register active in that branch. A session with a register is a terminal
    session (D-043). Must run inside a transaction. Returns the new token.
    """
    row = usable_membership(session.user_id, membership_id)
    if row is None:
        raise ContextNotAllowed("This shop is not available to you.")
    set_shop_context([row.shop_id])
    membership = Membership.objects.get(id=membership_id)
    if branch_id not in {b.id for b in allowed_branches(membership)}:
        raise ContextNotAllowed("You may not work in this branch.")
    if (
        register_id is not None
        and not Register.objects.filter(
            id=register_id, branch_id=branch_id, status=Register.Status.ACTIVE
        ).exists()
    ):
        raise ContextNotAllowed("This register is not available in this branch.")
    if register_id is not None:
        session.client_type = AuthSession.ClientType.TERMINAL
    token = new_token()
    session.membership_id = membership_id
    session.branch_id = branch_id
    session.register_id = register_id
    session.token_hash = hash_token(token)
    session.last_seen_at = timezone.now()
    session.expires_at = min(
        session.expires_at, session.created_at + session_limits(session.client_type).lifetime
    )
    session.save(
        update_fields=[
            "membership",
            "branch",
            "register",
            "token_hash",
            "client_type",
            "last_seen_at",
            "expires_at",
        ]
    )
    return token


def revoke_session(session: AuthSession) -> None:
    AuthSession.objects.filter(id=session.id, revoked_at__isnull=True).update(
        revoked_at=timezone.now()
    )


def revoke_user_sessions(user: User, keep: AuthSession | None = None) -> int:
    """Revoke every live session of the user, except `keep`. Returns how many."""
    sessions = AuthSession.objects.filter(user=user, revoked_at__isnull=True)
    if keep is not None:
        sessions = sessions.exclude(id=keep.id)
    return sessions.update(revoked_at=timezone.now())


def change_password(
    user: User, session: AuthSession, current_password: str, new_password: str
) -> None:
    """Set a new password after checking the current one; ends the user's other sessions and
    clears `must_change_password` (D-063). Raises InvalidCredentials or Django's
    ValidationError (password rules)."""
    if not user.check_password(current_password):
        raise InvalidCredentials()
    password_validation.validate_password(new_password, user)
    user.set_password(new_password)
    user.must_change_password = False
    user.save(update_fields=["password", "must_change_password"])
    revoke_user_sessions(user, keep=session)


# ---- Device codes (D-033) -------------------------------------------------------------------


def new_device_code() -> tuple[str, str]:
    """A new register device code and its hash. The code is shown once; only the hash is stored."""
    code = secrets.token_urlsafe(24)
    return code, hash_token(code)


def rotate_device_code(register: Register) -> str:
    """Give the register a new device code; the old one stops working. Returns the new code.
    Needs the register's shop in the context."""
    code, code_hash = new_device_code()
    register.device_token_hash = code_hash
    register.save(update_fields=["device_token_hash", "updated_at"])
    return code


# ---- PINs (D-024, D-043) --------------------------------------------------------------------

_PIN = re.compile(r"\d{4,6}")


def set_pin(user: User, membership: Membership, current_password: str, pin: str) -> None:
    """Set the member's PIN for this shop after checking their password. Needs the shop context.
    Raises InvalidCredentials or PinNotValid."""
    if not user.check_password(current_password):
        raise InvalidCredentials()
    if not _PIN.fullmatch(pin):
        raise PinNotValid("A PIN has 4 to 6 digits.")
    membership.pin_hash = make_password(pin)
    membership.failed_pin_count = 0
    membership.pin_locked_until = None
    membership.save(update_fields=["pin_hash", "failed_pin_count", "pin_locked_until"])


def check_pin(shop_id: UUID, membership_id: UUID, pin: str) -> None:
    """Check a member's PIN, counting wrong ones: 5 lock the PIN for 5 minutes (D-043).

    Commits its own changes in its own transaction (with the shop's context), so call it outside
    a request transaction: a wrong PIN must be counted even though the request fails.
    Raises PinLocked or InvalidCredentials.
    """
    now = timezone.now()
    locked_until: datetime | None = None
    ok = False
    with shop_context([shop_id]):
        membership = Membership.objects.select_for_update().get(id=membership_id)
        if membership.pin_locked_until is not None and membership.pin_locked_until > now:
            locked_until = membership.pin_locked_until  # still locked: nothing changes
        else:
            ok = bool(membership.pin_hash) and check_password(pin, membership.pin_hash)
            if ok:
                membership.failed_pin_count = 0
            else:
                membership.failed_pin_count += 1
                if membership.failed_pin_count >= settings.PIN_MAX_FAILURES:
                    membership.pin_locked_until = now + timedelta(minutes=settings.PIN_LOCK_MINUTES)
                    membership.failed_pin_count = 0
                    locked_until = membership.pin_locked_until
            membership.save(update_fields=["failed_pin_count", "pin_locked_until"])
    if locked_until is not None:
        raise PinLocked(locked_until)
    if not ok:
        raise InvalidCredentials()


def device_register(device_code: str) -> DeviceRegister:
    """The register for a device code (D-033). Raises DeviceNotFound."""
    register = register_by_device_hash(hash_token(device_code)) if device_code else None
    if register is None:
        raise DeviceNotFound()
    return register


def pin_login(
    device_code: str, user_id: UUID, pin: str, ip_address: str = "", user_agent: str = ""
) -> tuple[AuthSession, str]:
    """PIN login on a registered terminal (D-020, D-031): a terminal session with the device's
    shop, branch and register already chosen. The shop comes only from the verified device code.
    Call it outside a request transaction (wrong PINs are counted). Raises DeviceNotFound,
    InvalidCredentials or PinLocked."""
    register = device_register(device_code)
    member = pin_member(register.register_id, user_id)
    if member is None:
        check_password(pin, _DUMMY_PASSWORD_HASH)  # same timing as a real check
        raise InvalidCredentials()
    check_pin(member.shop_id, member.membership_id, pin)
    now = timezone.now()
    token = new_token()
    with shop_context([member.shop_id]):
        session = AuthSession.objects.create(
            user_id=user_id,
            membership_id=member.membership_id,
            branch_id=member.branch_id,
            register_id=register.register_id,
            token_hash=hash_token(token),
            client_type=AuthSession.ClientType.TERMINAL,
            last_seen_at=now,
            expires_at=now + session_limits(AuthSession.ClientType.TERMINAL).lifetime,
            ip_address=ip_address[:45],
            user_agent=user_agent[:300],
        )
    return session, token


# ---- Approvals (D-034; created in B1-04 after a manager's PIN) -------------------------------


class ApprovalRequired(Exception):
    """No usable approval for this action (`APPROVAL_REQUIRED`)."""


def consume_approval(
    approval_id: UUID | None,
    action: str,
    *,
    requested_by: UUID,
    branch_id: UUID,
    entity_id: UUID | None = None,
) -> Approval:
    """Use an approval once, inside the transaction of the operation it allows.

    It must be for this action, asked for by this user in this branch, not used yet and not
    expired; if it names a record, it must be this one. Locks the row so two requests cannot both
    use it. Raises ApprovalRequired otherwise.
    """
    if approval_id is None:
        raise ApprovalRequired("A manager's approval is needed.")
    approval = Approval.objects.select_for_update().filter(id=approval_id).first()
    now = timezone.now()
    if (
        approval is None
        or approval.action != action
        or approval.requested_by_id != requested_by
        or approval.branch_id != branch_id
        or approval.used_at is not None
        or approval.expires_at <= now
        or (approval.entity_id is not None and approval.entity_id != entity_id)
    ):
        raise ApprovalRequired("This approval cannot be used. Ask the manager again.")
    approval.used_at = now
    approval.save(update_fields=["used_at", "updated_at"])
    return approval


# ---- Platform admin (API.md 4.3, D-031, D-063) ----------------------------------------------
# Each operation sets the tenant context to the one shop it works on, as a platform admin, and
# writes an audit row. User-level actions (reset password, unlock) are platform-level audit rows
# (no shop). The caller must have checked `users.is_platform_admin`.


class NotFound(Exception):
    """No such shop or user (`NOT_FOUND`)."""


class InvalidInput(Exception):
    """A business-level validation problem (`VALIDATION_ERROR`); `field` names the input."""

    def __init__(self, field: str, message: str) -> None:
        super().__init__(message)
        self.field = field


OWNER_ROLE_NAME = "Owner"


def _platform_context(shop_id: UUID | None) -> None:
    set_shop_context([shop_id] if shop_id else [], platform_admin=True)


def _owner_role(shop: Shop) -> Role:
    """The shop's owner role: the system one if present, else any owner role, else a new one."""
    role = (
        Role.objects.filter(shop=shop, is_owner=True).order_by("-is_system", "created_at").first()
    )
    if role is None:
        role = Role.objects.create(
            shop=shop,
            name=OWNER_ROLE_NAME,
            is_owner=True,
            is_system=True,
            max_discount_percent=100,
        )
    return role


def _find_or_create_user(
    phone: str, full_name: str, email: str | None, password: str | None
) -> User:
    """The user with this phone, or a new one. An existing user keeps their password."""
    user = User.objects.filter(phone=phone).first()
    if user is not None:
        return user
    if not full_name:
        raise InvalidInput("full_name", "A new user needs a full name.")
    if not password:
        raise InvalidInput("password", "A new user needs a password.")
    candidate = User(phone=phone, full_name=full_name, email=email or None)
    try:
        password_validation.validate_password(password, candidate)
    except DjangoValidationError as invalid:
        raise InvalidInput("password", " ".join(invalid.messages)) from None
    return User.objects.create_user(phone, password, full_name=full_name, email=email or None)


def _make_owner(shop: Shop, user: User) -> Membership:
    role = _owner_role(shop)
    membership = Membership.objects.filter(shop=shop, user=user).first()
    if membership is None:
        return Membership.objects.create(shop=shop, user=user, role=role, all_branches=True)
    if membership.role_id == role.id and membership.status == Membership.Status.ACTIVE:
        raise InvalidInput("phone", "This person is already an owner of the shop.")
    membership.role = role
    membership.status = Membership.Status.ACTIVE
    membership.all_branches = True
    membership.save(update_fields=["role", "status", "all_branches", "updated_at"])
    return membership


def platform_create_shop(
    actor: User, shop_fields: dict[str, Any], owner: dict[str, Any], ip_address: str = ""
) -> tuple[Shop, Membership]:
    """`platform.shops.create`: the shop (from its type's default modules and settings), its
    system Owner role and the first owner's membership. Must run inside a transaction."""
    shop_type = ShopType.objects.filter(id=shop_fields.pop("shop_type_id")).first()
    if shop_type is None:
        raise InvalidInput("shop_type_id", "Unknown shop type.")
    shop = Shop.objects.create(
        shop_type=shop_type,
        enabled_modules=dict(shop_type.default_modules),
        settings=shop_settings_from_preset(shop_type),
        **shop_fields,
    )
    _platform_context(shop.id)
    create_default_roles(shop)
    user = _find_or_create_user(
        owner["phone"], owner.get("full_name", ""), owner.get("email"), owner.get("password")
    )
    membership = _make_owner(shop, user)
    run_shop_created_steps(shop)
    record(
        "shop.create",
        "shop",
        shop.id,
        actor_user_id=actor.id,
        shop_id=shop.id,
        new_data={"name": shop.name, "shop_type": shop_type.code, "first_owner": str(user.id)},
        ip_address=ip_address,
    )
    return shop, membership


def platform_open_shop(actor: User, shop_id: UUID, action: str, ip_address: str = "") -> Shop:
    """Open one shop for a platform operation and audit the access (API.md 4.3)."""
    shop = Shop.objects.select_related("shop_type").filter(id=shop_id).first()
    if shop is None:
        raise NotFound("No such shop.")
    _platform_context(shop.id)
    record(action, "shop", shop.id, actor_user_id=actor.id, shop_id=shop.id, ip_address=ip_address)
    return shop


SHOP_EDITABLE = ("name", "name_bn", "bin_number", "phone", "email", "timezone", "default_language")


def platform_update_shop(
    actor: User, shop_id: UUID, changes: dict[str, Any], ip_address: str = ""
) -> Shop:
    shop = Shop.objects.filter(id=shop_id).first()
    if shop is None:
        raise NotFound("No such shop.")
    _platform_context(shop.id)
    changes = {k: v for k, v in changes.items() if k in SHOP_EDITABLE}
    old = {k: getattr(shop, k) for k in changes}
    for key, value in changes.items():
        setattr(shop, key, value)
    shop.save(update_fields=[*changes, "updated_at"])
    record(
        "shop.update",
        "shop",
        shop.id,
        actor_user_id=actor.id,
        shop_id=shop.id,
        old_data=old,
        new_data=changes,
        ip_address=ip_address,
    )
    return shop


def platform_set_shop_status(
    actor: User, shop_id: UUID, status: str, reason: str = "", ip_address: str = ""
) -> Shop:
    """Suspend or reactivate a shop. A suspended shop's sessions fail on their next request,
    because the authentication class checks the shop's status (D-020)."""
    shop = Shop.objects.filter(id=shop_id).first()
    if shop is None:
        raise NotFound("No such shop.")
    _platform_context(shop.id)
    old_status = shop.status
    shop.status = status
    shop.save(update_fields=["status", "updated_at"])
    action = "shop.suspend" if status == Shop.Status.SUSPENDED else "shop.reactivate"
    record(
        action,
        "shop",
        shop.id,
        actor_user_id=actor.id,
        shop_id=shop.id,
        old_data={"status": old_status},
        new_data={"status": status, "reason": reason},
        ip_address=ip_address,
    )
    return shop


def platform_add_owner(
    actor: User, shop_id: UUID, owner: dict[str, Any], ip_address: str = ""
) -> Membership:
    shop = Shop.objects.filter(id=shop_id).first()
    if shop is None:
        raise NotFound("No such shop.")
    _platform_context(shop.id)
    user = _find_or_create_user(
        owner["phone"], owner.get("full_name", ""), owner.get("email"), owner.get("password")
    )
    membership = _make_owner(shop, user)
    record(
        "shop.owner_add",
        "membership",
        membership.id,
        actor_user_id=actor.id,
        shop_id=shop.id,
        new_data={"user_id": str(user.id)},
        ip_address=ip_address,
    )
    return membership


def temporary_password() -> str:
    """A one-time password, shown once; the user must change it at the next login (D-063)."""
    return secrets.token_urlsafe(9)


def platform_reset_password(actor: User, phone: str, reason: str, ip_address: str = "") -> str:
    """`platform.users.reset_password` (D-063): returns a temporary password, sets
    `must_change_password`, clears the lockout and ends the user's sessions. Platform-level
    audit row (no shop). Must run inside a transaction."""
    user = User.objects.select_for_update().filter(phone=phone.strip()).first()
    if user is None:
        raise NotFound("No user with this phone.")
    password = temporary_password()
    user.set_password(password)
    user.must_change_password = True
    user.failed_login_count = 0
    user.lockout_count = 0
    user.locked_until = None
    user.save(
        update_fields=[
            "password",
            "must_change_password",
            "failed_login_count",
            "lockout_count",
            "locked_until",
        ]
    )
    revoke_user_sessions(user)
    _platform_context(None)
    record(
        "user.reset_password",
        "user",
        user.id,
        actor_user_id=actor.id,
        shop_id=None,
        new_data={"reason": reason},
        ip_address=ip_address,
    )
    return password


def platform_unlock_user(actor: User, phone: str, ip_address: str = "") -> None:
    """`platform.users.unlock` (D-043): clear the password lockout. Platform-level audit row."""
    user = User.objects.select_for_update().filter(phone=phone.strip()).first()
    if user is None:
        raise NotFound("No user with this phone.")
    user.failed_login_count = 0
    user.lockout_count = 0
    user.locked_until = None
    user.save(update_fields=["failed_login_count", "lockout_count", "locked_until"])
    _platform_context(None)
    record(
        "user.unlock", "user", user.id, actor_user_id=actor.id, shop_id=None, ip_address=ip_address
    )


# ---- Shop admin (API.md 4.4) -----------------------------------------------------------------
# All of these run in the request transaction with the actor's shop in the context, and write an
# audit row. `Actor` is the signed-in member doing the change (D-081 guards use it).


class Conflict(Exception):
    """A unique value is taken, or the record is in the wrong state (`CONFLICT`, 409)."""


class LastOwner(Exception):
    """The change would leave the shop without an active owner (`LAST_OWNER`, rule 10)."""


class Forbidden(Exception):
    """Allowed by the permission code but not for this actor (`PERMISSION_DENIED`, D-081)."""


@dataclass(frozen=True)
class Actor:
    user: User
    membership: Membership
    branch_id: UUID | None
    ip_address: str = ""

    @property
    def shop_id(self) -> UUID:
        return self.membership.shop_id

    @property
    def is_owner(self) -> bool:
        return self.membership.role.is_owner


def _audit(
    actor: Actor,
    action: str,
    entity_type: str,
    entity_id: UUID,
    old: dict[str, Any] | None = None,
    new: dict[str, Any] | None = None,
) -> None:
    record(
        action,
        entity_type,
        entity_id,
        actor_user_id=actor.user.id,
        shop_id=actor.shop_id,
        branch_id=actor.branch_id,
        old_data=old,
        new_data=new,
        ip_address=actor.ip_address,
    )


def _jsonable(values: dict[str, Any]) -> dict[str, Any]:
    return {k: (str(v) if isinstance(v, (UUID, Decimal)) else v) for k, v in values.items()}


def _apply(obj: Any, changes: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    """Set the changed fields; returns (old, new) values for the audit row."""
    old = {}
    new = {}
    for key, value in changes.items():
        if getattr(obj, key) != value:
            old[key] = getattr(obj, key)
            new[key] = value
            setattr(obj, key, value)
    return _jsonable(old), _jsonable(new)


# Branches -----------------------------------------------------------------------------------


def create_branch(actor: Actor, fields: dict[str, Any]) -> Branch:
    if Branch.objects.filter(shop_id=actor.shop_id, code=fields["code"]).exists():
        raise Conflict("A branch with this code already exists.")
    branch = Branch.objects.create(shop_id=actor.shop_id, **fields)
    _audit(actor, "branch.create", "branch", branch.id, new=_jsonable(fields))
    return branch


def update_branch(actor: Actor, branch: Branch, changes: dict[str, Any]) -> Branch:
    code = changes.get("code")
    if (
        code
        and code != branch.code
        and Branch.objects.filter(shop_id=actor.shop_id, code=code).exists()
    ):
        raise Conflict("A branch with this code already exists.")
    old, new = _apply(branch, changes)
    if new:
        branch.save()
        _audit(actor, "branch.update", "branch", branch.id, old, new)
    return branch


# Registers ----------------------------------------------------------------------------------


def _register_code_taken(shop_id: UUID, branch_id: UUID, code: str, exclude: UUID | None) -> bool:
    registers = Register.objects.filter(shop_id=shop_id, branch_id=branch_id, code=code)
    if exclude is not None:
        registers = registers.exclude(id=exclude)
    return registers.exists()


def create_register(actor: Actor, fields: dict[str, Any]) -> tuple[Register, str]:
    """A new register and its device code, shown once (D-033)."""
    if _register_code_taken(actor.shop_id, fields["branch_id"], fields["code"], None):
        raise Conflict("A register with this code already exists in the branch.")
    code, code_hash = new_device_code()
    register = Register.objects.create(shop_id=actor.shop_id, device_token_hash=code_hash, **fields)
    _audit(actor, "register.create", "register", register.id, new=_jsonable(fields))
    return register, code


def update_register(actor: Actor, register: Register, changes: dict[str, Any]) -> Register:
    branch_id = changes.get("branch_id", register.branch_id)
    code = changes.get("code", register.code)
    if _register_code_taken(actor.shop_id, branch_id, code, register.id):
        raise Conflict("A register with this code already exists in the branch.")
    old, new = _apply(register, changes)
    if new:
        register.save()
        _audit(actor, "register.update", "register", register.id, old, new)
    return register


def rotate_register_device(actor: Actor, register: Register) -> str:
    code = rotate_device_code(register)
    _audit(actor, "register.rotate_device", "register", register.id)
    return code


# Roles and permissions (D-081 guards) -------------------------------------------------------


def _check_grantable(actor: Actor, codes: set[str], role: Role | None) -> None:
    if actor.is_owner:
        return
    if role is not None and role.id == actor.membership.role_id:
        raise Forbidden("You cannot change your own role.")
    held = set(
        RolePermission.objects.filter(role_id=actor.membership.role_id).values_list(
            "permission__code", flat=True
        )
    )
    if codes - held:
        raise Forbidden("You can only grant permissions you have yourself.")


def _set_role_permissions(role: Role, grants: list[dict[str, Any]]) -> list[str]:
    codes = [g["code"] for g in grants]
    known = {p.code: p for p in Permission.objects.filter(code__in=codes)}
    unknown = sorted(set(codes) - set(known))
    if unknown:
        raise InvalidInput("permissions", f"Unknown permission codes: {', '.join(unknown)}.")
    RolePermission.objects.filter(role=role).delete()
    RolePermission.objects.bulk_create(
        RolePermission(
            shop_id=role.shop_id,
            role=role,
            permission=known[g["code"]],
            requires_approval=g.get("requires_approval", False),
        )
        for g in grants
    )
    return sorted(codes)


def create_role(actor: Actor, fields: dict[str, Any]) -> Role:
    grants = fields.pop("permissions")
    _check_grantable(actor, {g["code"] for g in grants}, None)
    if Role.objects.filter(shop_id=actor.shop_id, name=fields["name"]).exists():
        raise Conflict("A role with this name already exists.")
    role = Role.objects.create(shop_id=actor.shop_id, **fields)
    codes = _set_role_permissions(role, grants)
    _audit(actor, "role.create", "role", role.id, new={**_jsonable(fields), "permissions": codes})
    return role


def update_role(actor: Actor, role: Role, changes: dict[str, Any]) -> Role:
    grants = changes.pop("permissions", None)
    codes = {g["code"] for g in grants} if grants is not None else set()
    _check_grantable(actor, codes, role)
    name = changes.get("name")
    if (
        name
        and name != role.name
        and Role.objects.filter(shop_id=actor.shop_id, name=name).exists()
    ):
        raise Conflict("A role with this name already exists.")
    old, new = _apply(role, changes)
    if new:
        role.save()
    if grants is not None:
        old["permissions"] = sorted(
            RolePermission.objects.filter(role=role).values_list("permission__code", flat=True)
        )
        new["permissions"] = _set_role_permissions(role, grants)
    if new:
        _audit(actor, "role.update", "role", role.id, old, new)
    return role


def delete_role(actor: Actor, role: Role) -> None:
    _check_grantable(actor, set(), role)
    if role.is_system:
        raise Conflict("Default roles cannot be deleted.")
    if Membership.objects.filter(role=role).exists():
        raise Conflict("Move this role's members to another role first.")
    _audit(actor, "role.delete", "role", role.id, old={"name": role.name})
    role.delete()


# Members (rule 10, D-063, D-081) ------------------------------------------------------------


def _other_active_owner_exists(membership: Membership) -> bool:
    return (
        Membership.objects.filter(
            shop_id=membership.shop_id, status=Membership.Status.ACTIVE, role__is_owner=True
        )
        .exclude(id=membership.id)
        .exists()
    )


def _guard_owner_change(actor: Actor, membership: Membership | None, new_role: Role | None) -> None:
    touches_owner = (membership is not None and membership.role.is_owner) or (
        new_role is not None and new_role.is_owner
    )
    if touches_owner and not actor.is_owner:
        raise Forbidden("Only an owner can change owners.")


def _set_member_branches(
    membership: Membership, all_branches: bool, branch_ids: list[UUID]
) -> None:
    MembershipBranch.objects.filter(membership=membership).delete()
    if all_branches:
        return
    branches = list(Branch.objects.filter(shop_id=membership.shop_id, id__in=branch_ids))
    if len(branches) != len(set(branch_ids)):
        raise InvalidInput("branch_ids", "Unknown branch.")
    MembershipBranch.objects.bulk_create(
        MembershipBranch(shop_id=membership.shop_id, membership=membership, branch=b)
        for b in branches
    )


def create_member(actor: Actor, fields: dict[str, Any]) -> Membership:
    """`members.create`: a new account, or a membership for an existing one (whose password is
    ignored). A removed member is brought back. Nothing about other shops is revealed."""
    role = Role.objects.filter(id=fields["role_id"]).first()
    if role is None:
        raise InvalidInput("role_id", "Unknown role.")
    _guard_owner_change(actor, None, role)
    user = _find_or_create_user(
        fields["phone"], fields.get("full_name", ""), fields.get("email"), fields.get("password")
    )
    membership = Membership.objects.filter(shop_id=actor.shop_id, user=user).first()
    if membership is not None and membership.status != Membership.Status.REMOVED:
        raise Conflict("This person is already a member of the shop.")
    if membership is None:
        membership = Membership.objects.create(
            shop_id=actor.shop_id, user=user, role=role, all_branches=fields["all_branches"]
        )
    else:
        membership.role = role
        membership.all_branches = fields["all_branches"]
        membership.status = Membership.Status.ACTIVE
        membership.save()
    _set_member_branches(membership, fields["all_branches"], fields.get("branch_ids", []))
    if fields.get("pin"):
        _set_member_pin(membership, fields["pin"])
    _audit(
        actor,
        "member.create",
        "membership",
        membership.id,
        new={
            "user_id": str(user.id),
            "role_id": str(role.id),
            "all_branches": fields["all_branches"],
        },
    )
    return membership


def update_member(actor: Actor, membership: Membership, changes: dict[str, Any]) -> Membership:
    new_role = None
    if "role_id" in changes:
        new_role = Role.objects.filter(id=changes["role_id"]).first()
        if new_role is None:
            raise InvalidInput("role_id", "Unknown role.")
    _guard_owner_change(actor, membership, new_role)
    loses_owner = (
        membership.role.is_owner
        and membership.status == Membership.Status.ACTIVE
        and (
            (new_role is not None and not new_role.is_owner)
            or changes.get("status", Membership.Status.ACTIVE) != Membership.Status.ACTIVE
        )
    )
    if loses_owner and not _other_active_owner_exists(membership):
        raise LastOwner("A shop must keep at least one active owner.")
    branch_ids = changes.pop("branch_ids", None)
    old, new = _apply(membership, changes)
    if new:
        membership.save()
    if branch_ids is not None or "all_branches" in changes:
        current = list(
            MembershipBranch.objects.filter(membership=membership).values_list(
                "branch_id", flat=True
            )
        )
        _set_member_branches(
            membership, membership.all_branches, branch_ids if branch_ids is not None else current
        )
        new["branch_ids"] = [str(b) for b in (branch_ids or [])]
    if new:
        _audit(actor, "member.update", "membership", membership.id, old, new)
    return membership


def remove_member(actor: Actor, membership: Membership) -> None:
    """`members.delete`: the membership becomes `removed` (never deleted) and the member's
    sessions in this shop end on their next request (the authentication class checks it)."""
    _guard_owner_change(actor, membership, None)
    if (
        membership.role.is_owner
        and membership.status == Membership.Status.ACTIVE
        and not _other_active_owner_exists(membership)
    ):
        raise LastOwner("A shop must keep at least one active owner.")
    old_status = membership.status
    membership.status = Membership.Status.REMOVED
    membership.save(update_fields=["status", "updated_at"])
    AuthSession.objects.filter(membership=membership, revoked_at__isnull=True).update(
        revoked_at=timezone.now()
    )
    _audit(
        actor,
        "member.remove",
        "membership",
        membership.id,
        {"status": old_status},
        {"status": "removed"},
    )


def _set_member_pin(membership: Membership, pin: str) -> None:
    if not _PIN.fullmatch(pin):
        raise PinNotValid("A PIN has 4 to 6 digits.")
    membership.pin_hash = make_password(pin)
    membership.failed_pin_count = 0
    membership.pin_locked_until = None
    membership.save(update_fields=["pin_hash", "failed_pin_count", "pin_locked_until"])


def set_member_pin(actor: Actor, membership: Membership, pin: str) -> None:
    _guard_owner_change(actor, membership, None)
    _set_member_pin(membership, pin)
    _audit(actor, "member.set_pin", "membership", membership.id)


def unlock_member_pin(actor: Actor, membership: Membership) -> None:
    membership.failed_pin_count = 0
    membership.pin_locked_until = None
    membership.save(update_fields=["failed_pin_count", "pin_locked_until"])
    _audit(actor, "member.unlock_pin", "membership", membership.id)


def reset_member_password(actor: Actor, membership: Membership) -> str:
    """`members.reset_password` (D-063, D-081): a temporary password for a member who belongs to
    no other shop and is not a platform admin; otherwise platform support must do it."""
    _guard_owner_change(actor, membership, None)
    user = User.objects.select_for_update().get(id=membership.user_id)
    elsewhere = [
        row
        for row in user_memberships(user.id)
        if row.shop_id != membership.shop_id and row.membership_status != "removed"
    ]
    if user.is_platform_admin or elsewhere:
        raise Conflict("This person also uses other shops; ask platform support to reset it.")
    password = temporary_password()
    user.set_password(password)
    user.must_change_password = True
    user.failed_login_count = 0
    user.lockout_count = 0
    user.locked_until = None
    user.save(
        update_fields=[
            "password",
            "must_change_password",
            "failed_login_count",
            "lockout_count",
            "locked_until",
        ]
    )
    revoke_user_sessions(user)
    _audit(actor, "member.reset_password", "membership", membership.id)
    return password


# ---- Presets, default roles, settings and terms (B2-01; D-025, D-060, D-067, D-082) ----------


def create_default_roles(shop: Shop) -> None:
    """The system roles every new shop gets (REQUIREMENTS 3.3, D-082); Owner comes from
    `_owner_role`. Codes missing from the catalog are skipped."""
    _owner_role(shop)
    known = {p.code: p for p in Permission.objects.all()}
    for name, max_discount, grants in DEFAULT_ROLES:
        role, created = Role.objects.get_or_create(
            shop=shop,
            name=name,
            defaults={"is_system": True, "max_discount_percent": max_discount},
        )
        if created:
            RolePermission.objects.bulk_create(
                RolePermission(
                    shop=shop, role=role, permission=known[code], requires_approval=approval
                )
                for code, approval in grants
                if code in known
            )


def run_shop_created_steps(shop: Shop) -> None:
    """Run `settings.SHOP_CREATED_STEPS` for a new shop (D-082). Apps above `accounts` (the
    catalog) register a step there instead of `accounts` importing them."""
    preset = dict(shop.shop_type.default_settings)
    for path in settings.SHOP_CREATED_STEPS:
        step: Callable[[UUID, str, dict[str, Any]], None] = import_string(path)
        step(shop.id, shop.shop_type.code, preset)


def shop_settings_from_preset(shop_type: ShopType) -> dict[str, Any]:
    """The shop's own settings at creation: the preset's values for the shop-setting keys only
    (catalog defaults such as units stay with the type for the catalog's step)."""
    preset = shop_type.default_settings
    return {key: preset.get(key, default) for key, default in BASE_SETTINGS.items()}


def shop_settings(shop: Shop) -> dict[str, Any]:
    """Every setting of the shop: its own values, and the starting values for keys it lacks."""
    return {key: shop.settings.get(key, default) for key, default in BASE_SETTINGS.items()}


def update_settings(actor: Actor, changes: dict[str, Any]) -> dict[str, Any]:
    """`settings.update`: change some settings; each change goes to `app_settings_history` and
    one row to `audit_logs` (D-068). Values arrive validated (decimals as strings)."""
    shop = Shop.objects.select_for_update().get(id=actor.shop_id)
    current = shop_settings(shop)
    changed = {k: (current.get(k), v) for k, v in changes.items() if current.get(k) != v}
    if changed:
        shop.settings = {**current, **{k: new for k, (_, new) in changed.items()}}
        shop.save(update_fields=["settings", "updated_at"])
        record_setting_changes(shop.id, actor.user.id, changed)
        _audit(
            actor,
            "settings.update",
            "shop",
            shop.id,
            {k: old for k, (old, _) in changed.items()},
            {k: new for k, (_, new) in changed.items()},
        )
    return shop_settings(shop)


def update_modules(actor: Actor, modules: dict[str, bool]) -> dict[str, bool]:
    """`settings.modules_update`: switch features on or off (FR-CFG-02)."""
    shop = Shop.objects.select_for_update().get(id=actor.shop_id)
    current = {m: bool(shop.enabled_modules.get(m, False)) for m in MODULES}
    new = {**current, **{m: v for m, v in modules.items() if m in MODULES}}
    if new != current:
        shop.enabled_modules = new
        shop.save(update_fields=["enabled_modules", "updated_at"])
        record_setting_changes(shop.id, actor.user.id, {"enabled_modules": (current, new)})
        _audit(actor, "settings.modules_update", "shop", shop.id, current, new)
    return new


SHOP_SELF_EDITABLE = ("name", "name_bn", "bin_number", "phone", "email")


def update_shop_details(actor: Actor, changes: dict[str, Any]) -> Shop:
    """`shop.update` by the shop itself (FR-ST-01)."""
    shop = Shop.objects.select_for_update().get(id=actor.shop_id)
    old, new = _apply(shop, {k: v for k, v in changes.items() if k in SHOP_SELF_EDITABLE})
    if new:
        shop.save()
        _audit(actor, "shop.update", "shop", shop.id, old, new)
    return shop


def terms_accepted(shop: Shop) -> bool:
    return shop.terms_version == settings.CURRENT_TERMS_VERSION


def accept_terms(actor: Actor, version: str) -> Shop:
    """`shop.accept_terms` (D-067): an owner accepts the current version."""
    if not actor.is_owner:
        raise Forbidden("Only an owner can accept the terms.")
    if version != settings.CURRENT_TERMS_VERSION:
        raise InvalidInput("terms_version", "This is not the current version of the terms.")
    shop = Shop.objects.select_for_update().get(id=actor.shop_id)
    shop.terms_version = version
    shop.terms_accepted_at = timezone.now()
    shop.terms_accepted_by = actor.user
    shop.save(
        update_fields=["terms_version", "terms_accepted_at", "terms_accepted_by", "updated_at"]
    )
    _audit(actor, "shop.accept_terms", "shop", shop.id, new={"terms_version": version})
    return shop


def update_shop_type(actor: User, shop_type: ShopType, changes: dict[str, Any]) -> ShopType:
    """`platform.shop_types.update`: change a preset; it applies to shops created afterwards.
    Platform-level audit row. Must run inside a transaction."""
    old, new = _apply(shop_type, changes)
    if new:
        shop_type.save()
        _platform_context(None)
        record(
            "shop_type.update",
            "shop_type",
            shop_type.id,
            actor_user_id=actor.id,
            shop_id=None,
            old_data=old,
            new_data=new,
        )
    return shop_type


# ---- Shifts and cash (B1-04; rule 9, D-032, D-038, D-042, D-083) ----------------------------


class ShiftAlreadyOpen(Exception):
    """The user or the register already has an open shift (`SHIFT_ALREADY_OPEN`)."""


class ShiftRequired(Exception):
    """The shift is not open (`SHIFT_REQUIRED`)."""


class PaymentPending(Exception):
    """A payment of the shift is still pending (`PAYMENT_PENDING`, D-042)."""


def shift_totals(shift: Shift) -> dict[str, Any]:
    """Everything counted for a shift: its own cash movements, plus the parts that apps above
    `accounts` add through `settings.SHIFT_TOTALS_STEPS` (D-083). Needs the shop's context."""
    totals = shifts.empty_totals()
    moves = CashMovement.objects.filter(shift=shift).values("direction").annotate(s=Sum("amount"))
    shifts.add_totals(totals, {f"cash_{row['direction']}": row["s"] for row in moves})
    for path in settings.SHIFT_TOTALS_STEPS:
        step: Callable[[UUID], dict[str, Any]] = import_string(path)
        shifts.add_totals(totals, step(shift.id))
    return totals


def open_shift(
    actor: Actor, register_id: UUID, client_request_id: str, opening_cash: Decimal
) -> tuple[Shift, bool]:
    """`shifts.open` on the session's branch and register. Repeating the same
    `client_request_id` returns the first shift (D-032). Returns (shift, created)."""
    branch_id = actor.branch_id
    if branch_id is None:
        raise ShiftRequired("Choose a branch and register first.")
    existing = Shift.objects.filter(client_request_id=client_request_id).first()
    if existing is not None:
        if existing.user_id != actor.user.id:
            raise Conflict("This request ID belongs to another shift.")
        return existing, False
    if Shift.objects.filter(status=Shift.Status.OPEN, user=actor.user).exists():
        raise ShiftAlreadyOpen("You already have an open shift.")
    if Shift.objects.filter(status=Shift.Status.OPEN, register_id=register_id).exists():
        raise ShiftAlreadyOpen("This register already has an open shift.")
    try:
        with transaction.atomic():  # the partial unique indexes decide races (rule 9)
            shift = Shift.objects.create(
                shop_id=actor.shop_id,
                branch_id=branch_id,
                register_id=register_id,
                user=actor.user,
                membership=actor.membership,
                client_request_id=client_request_id,
                opening_cash=opening_cash,
            )
    except IntegrityError:
        again = Shift.objects.filter(client_request_id=client_request_id).first()
        if again is not None and again.user_id == actor.user.id:
            return again, False
        # Also when the user's open shift is in another shop, which RLS hides from this one.
        raise ShiftAlreadyOpen("You or this register already have an open shift.") from None
    _audit(actor, "shift.open", "shift", shift.id, new={"opening_cash": str(opening_cash)})
    return shift, True


def move_cash(
    actor: Actor,
    shift: Shift,
    direction: str,
    amount: Decimal,
    reason: str,
    approval_id: UUID | None = None,
) -> CashMovement:
    """`shifts.cash_move` (D-038). Cash out needs a manager's approval when the actor's role has
    `cash.move` marked as needing approval (D-083); cash in never does."""
    shift = Shift.objects.select_for_update().get(id=shift.id)
    if shift.status != Shift.Status.OPEN:
        raise ShiftRequired("This shift is closed.")
    if direction == CashMovement.Direction.OUT and not actor.is_owner:
        needs = RolePermission.objects.filter(
            role_id=actor.membership.role_id,
            permission__code="cash.move",
            requires_approval=True,
        ).exists()
        if needs:
            consume_approval(
                approval_id,
                Approval.Action.CASH_OUT,
                requested_by=actor.user.id,
                branch_id=shift.branch_id,
            )
    movement = CashMovement.objects.create(
        shop_id=actor.shop_id,
        branch_id=shift.branch_id,
        shift=shift,
        direction=direction,
        amount=amount,
        reason=reason,
        created_by=actor.user,
    )
    _audit(
        actor,
        "shift.cash_move",
        "cash_movement",
        movement.id,
        new={"direction": direction, "amount": str(amount), "reason": reason},
    )
    return movement


def close_shift(
    actor: Actor, shift: Shift, counted_cash: Decimal, note: str = ""
) -> tuple[Shift, ZReport]:
    """`shifts.close`: count the drawer, freeze the Z-report (D-038). Refused while a payment of
    the shift is pending (D-042)."""
    shift = Shift.objects.select_for_update().get(id=shift.id)
    if shift.status != Shift.Status.OPEN:
        raise Conflict("This shift is already closed.")
    totals = shift_totals(shift)
    if totals["pending_payments"]:
        raise PaymentPending("A payment of this shift is still pending.")
    expected = shifts.expected_cash(shift.opening_cash, totals)
    shift.status = Shift.Status.CLOSED
    shift.expected_cash = expected
    shift.counted_cash = counted_cash
    shift.cash_difference = (counted_cash - expected).quantize(shifts.ZERO)
    shift.close_note = note
    shift.closed_at = timezone.now()
    shift.save()
    report = ZReport.objects.create(
        shop_id=shift.shop_id,
        shift=shift,
        summary={
            **shifts.summary(shift.opening_cash, totals),
            "expected_cash": str(expected),
            "counted_cash": str(counted_cash.quantize(shifts.ZERO)),
            "cash_difference": str(shift.cash_difference),
        },
    )
    _audit(
        actor,
        "shift.close",
        "shift",
        shift.id,
        new={"expected_cash": str(expected), "counted_cash": str(counted_cash)},
    )
    shop_id, shift_id = shift.shop_id, shift.id
    transaction.on_commit(lambda: _queue_shift_alert(shop_id, shift_id))
    return shift, report


# ---- Approvals (B1-04; D-034, D-043, D-083) -------------------------------------------------


def create_approval(
    *,
    shop_id: UUID,
    branch_id: UUID,
    requested_by: UUID,
    action: str,
    manager_user_id: UUID,
    pin: str,
    entity_type: str = "",
    entity_id: UUID | None = None,
    note: str = "",
    ip_address: str = "",
) -> Approval:
    """`approvals.create`: a manager enters their PIN for the requester's action. Single use,
    valid for the shop's `approval_minutes` (D-083). The manager must be another person who can
    approve the action in this branch.

    Call it outside a request transaction: a wrong PIN counts toward the manager's PIN lockout
    (D-043) even though the request fails. Raises InvalidInput, Forbidden, PinLocked or
    InvalidCredentials."""
    if manager_user_id == requested_by:
        raise InvalidInput("manager_user_id", "Another person must approve your request.")
    with shop_context([shop_id]):
        manager = approvers(branch_id, action).filter(user_id=manager_user_id).first()
        if manager is None:
            raise Forbidden("This person cannot approve this action here.")
        membership_id = manager.id
    check_pin(shop_id, membership_id, pin)
    with shop_context([shop_id]):
        shop = Shop.objects.get(id=shop_id)
        minutes = int(shop_settings(shop)["approval_minutes"])
        approval = Approval.objects.create(
            shop_id=shop_id,
            branch_id=branch_id,
            requested_by_id=requested_by,
            approved_by_id=manager_user_id,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            note=note,
            expires_at=timezone.now() + timedelta(minutes=minutes),
        )
        record(
            "approval.create",
            "approval",
            approval.id,
            actor_user_id=manager_user_id,
            shop_id=shop_id,
            branch_id=branch_id,
            new_data={"action": action, "requested_by": str(requested_by)},
            ip_address=ip_address,
        )
    return approval


# ---- Number sequences (B2-04; D-026, D-049) -------------------------------------------------

# Short codes in the default prefix of each document type (D-084). Bills have none, so a bill
# number is "<branch code>-<register code>-<number>" (D-026).
SEQUENCE_CODES: dict[str, str] = {
    "bill": "",
    "return": "RT",
    "credit_note": "CN",
    "po": "PO",
    "receipt": "GR",
    "transfer": "TR",
    "adjustment": "ADJ",
    "purchase_return": "PR",
}


@dataclass(frozen=True)
class DocumentNumber:
    value: int
    text: str  # prefix + value, as printed


def default_prefix(branch: Branch, register: Register | None, sequence_type: str) -> str:
    parts = [branch.code, *([register.code] if register is not None else [])]
    if SEQUENCE_CODES[sequence_type]:
        parts.append(SEQUENCE_CODES[sequence_type])
    return "-".join(parts) + "-"


def next_number(
    branch_id: UUID, sequence_type: str, register_id: UUID | None = None
) -> DocumentNumber:
    """The next gap-free number of a branch's (or register's) sequence (D-049).

    Call it inside the transaction that creates the document, with the shop in the context: the
    sequence row stays locked until that transaction ends, and if it fails the number is not
    used. The first call creates the sequence (prefix per D-026/D-084, editable afterwards).
    """
    if not connection.in_atomic_block:
        raise RuntimeError("next_number must run inside the document's transaction.")
    if sequence_type not in SEQUENCE_CODES:
        raise ValueError(f"Unknown sequence type: {sequence_type}")
    sequences = NumberSequence.objects.filter(branch_id=branch_id, sequence_type=sequence_type)
    sequences = (
        sequences.filter(register_id=register_id)
        if register_id is not None
        else sequences.filter(register__isnull=True)
    )
    sequence = sequences.select_for_update().first()
    if sequence is None:
        branch = Branch.objects.get(id=branch_id)
        register = Register.objects.get(id=register_id) if register_id is not None else None
        try:
            with transaction.atomic():  # two first calls at once: the unique index picks one
                NumberSequence.objects.create(
                    shop_id=branch.shop_id,
                    branch=branch,
                    register=register,
                    sequence_type=sequence_type,
                    prefix=default_prefix(branch, register, sequence_type),
                )
        except IntegrityError:
            pass
        sequence = sequences.select_for_update().get()
    sequence.last_value += 1
    sequence.save(update_fields=["last_value", "updated_at"])
    return DocumentNumber(sequence.last_value, f"{sequence.prefix}{sequence.last_value}")


# ---- Notifications and background jobs (B1-12; FR-N-01, D-035, D-095) -------------------------


def notify(
    shop_id: UUID,
    user_ids: list[UUID],
    notification_type: str,
    title: str,
    message: str = "",
    *,
    branch_id: UUID | None = None,
    entity_type: str = "",
    entity_id: UUID | None = None,
) -> int:
    """Give each user an in-app alert. Jobs in the app that owns the data call this (D-034).
    Needs the shop in the context. Returns how many were written."""
    rows = [
        Notification(
            shop_id=shop_id,
            user_id=user_id,
            branch_id=branch_id,
            notification_type=notification_type,
            title=title[:200],
            message=message,
            entity_type=entity_type,
            entity_id=entity_id,
        )
        for user_id in dict.fromkeys(user_ids)
    ]
    Notification.objects.bulk_create(rows)
    return len(rows)


def mark_read(notification: Notification) -> Notification:
    if not notification.is_read:
        notification.is_read = True
        notification.read_at = timezone.now()
        notification.save(update_fields=["is_read", "read_at", "updated_at"])
    return notification


def mark_all_read(user_id: UUID) -> int:
    return Notification.objects.filter(user_id=user_id, is_read=False).update(
        is_read=True, read_at=timezone.now(), updated_at=timezone.now()
    )


def create_job(
    shop_id: UUID, user_id: UUID, job_type: str, params: dict[str, Any]
) -> BackgroundJob:
    """A queued job (D-035); the caller then starts its Celery task with the job's id."""
    return BackgroundJob.objects.create(
        shop_id=shop_id, job_type=job_type, params=params, requested_by_id=user_id
    )


def job_progress(job_id: UUID, percent: int) -> None:
    BackgroundJob.objects.filter(id=job_id).update(
        status=BackgroundJob.Status.RUNNING,
        progress=max(0, min(percent, 100)),
        updated_at=timezone.now(),
    )


def finish_job(job_id: UUID, result_path: str = "") -> None:
    """Done; `result_path` is a storage path starting with the shop id (D-036)."""
    BackgroundJob.objects.filter(id=job_id).update(
        status=BackgroundJob.Status.DONE,
        progress=100,
        result_path=result_path,
        finished_at=timezone.now(),
        updated_at=timezone.now(),
    )


def fail_job(job_id: UUID, errors: list[Any]) -> None:
    BackgroundJob.objects.filter(id=job_id).update(
        status=BackgroundJob.Status.FAILED,
        errors=errors,
        finished_at=timezone.now(),
        updated_at=timezone.now(),
    )


SESSION_KEEP_DAYS = 90  # D-054


def purge_old_sessions(now: datetime | None = None) -> int:
    """Delete `auth_sessions` rows that expired or were revoked more than 90 days ago (D-054).
    Returns how many went."""
    cutoff = (now or timezone.now()) - timedelta(days=SESSION_KEEP_DAYS)
    deleted, _ = AuthSession.objects.filter(
        Q(expires_at__lt=cutoff) | Q(revoked_at__lt=cutoff)
    ).delete()
    return deleted


def _queue_shift_alert(shop_id: UUID, shift_id: UUID) -> None:
    """Start the alert job once the close is saved. If Redis is down the close still stands;
    only the alert is lost (ARCHITECTURE failure row 10)."""
    from apps.accounts.tasks import shift_difference_alert as job  # tasks import this module

    try:
        job.delay(str(shop_id), str(shift_id))
    except Exception:
        log.exception("Could not queue the shift difference alert for %s", shift_id)


def shift_difference_alert(shift_id: UUID) -> int:
    """After a shift closes: alert the branch's managers when the counted cash is further off
    than the shop's `cash_difference_alert` (D-095). Needs the shop in the context."""
    shift = Shift.objects.select_related("user", "register").filter(id=shift_id).first()
    if shift is None or shift.cash_difference is None:
        return 0
    limit = Decimal(str(shop_settings(Shop.objects.get(id=shift.shop_id))["cash_difference_alert"]))
    if abs(shift.cash_difference) <= limit:
        return 0
    word = "short" if shift.cash_difference < 0 else "over"
    return notify(
        shift.shop_id,
        alert_recipients("shift.view_all", shift.branch_id),
        Notification.Type.SHIFT_DIFFERENCE,
        f"Cash {word} by {abs(shift.cash_difference)} on {shift.register.name}",
        f"{shift.user.full_name}'s shift closed with {shift.counted_cash} counted against "
        f"{shift.expected_cash} expected.",
        branch_id=shift.branch_id,
        entity_type="shift",
        entity_id=shift.id,
    )
