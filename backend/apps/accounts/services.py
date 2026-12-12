"""Write operations of the accounts app. Other apps call these, never its models directly."""

import hashlib
import re
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta
from uuid import UUID

from django.conf import settings
from django.contrib.auth import password_validation
from django.contrib.auth.hashers import check_password, make_password
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from apps.accounts.models import Approval, AuthSession, Membership, Register, User
from apps.accounts.selectors import (
    DeviceRegister,
    allowed_branches,
    pin_member,
    register_by_device_hash,
    usable_membership,
)
from apps.core.tenancy import set_shop_context, shop_context

# A password hash checked when the login name is unknown, so both cases take the same time.
_DUMMY_PASSWORD_HASH = make_password(secrets.token_urlsafe(16))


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
