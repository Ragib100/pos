"""Write operations of the accounts app. Other apps call these, never its models directly."""

import hashlib
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta
from uuid import UUID

from django.conf import settings
from django.contrib.auth import password_validation
from django.contrib.auth.hashers import make_password
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from apps.accounts.models import AuthSession, Membership, Register, User
from apps.accounts.selectors import allowed_branches, usable_membership
from apps.core.tenancy import set_shop_context

# A password hash checked when the login name is unknown, so both cases take the same time.
_DUMMY_PASSWORD_HASH = make_password(secrets.token_urlsafe(16))


class InvalidCredentials(Exception):
    """Wrong login name or password (`AUTH_INVALID_CREDENTIALS`)."""


class AccountLocked(Exception):
    """Too many wrong passwords (`AUTH_LOCKED`, D-043)."""

    def __init__(self, locked_until: datetime) -> None:
        super().__init__("Account locked.")
        self.locked_until = locked_until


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
