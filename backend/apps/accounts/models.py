"""Accounts models. B1-00 adds only the custom user model, which must exist before the first
migration (AUTH_USER_MODEL). Shops, memberships, sessions and the rest come in B1-01."""

from typing import Any, ClassVar

from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.db import models
from django.db.models.functions import Lower
from django.utils.translation import gettext_lazy as _

from apps.core.models import BaseModel


class UserManager(BaseUserManager["User"]):
    def create_user(self, phone: str, password: str | None = None, **extra: Any) -> User:
        if not phone:
            raise ValueError("A user needs a phone number.")
        email = extra.pop("email", None)
        user = self.model(phone=phone, email=self.normalize_email(email) or None, **extra)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, phone: str, password: str | None = None, **extra: Any) -> User:
        extra["is_platform_admin"] = True
        return self.create_user(phone, password, **extra)


class User(AbstractBaseUser, BaseModel):
    """One global login identity per person (DATA-DICTIONARY 1.1). Global table: no shop_id,
    no RLS. Shop access is granted through memberships (B1-01)."""

    class Status(models.TextChoices):
        ACTIVE = "active", _("Active")
        DISABLED = "disabled", _("Disabled")

    full_name = models.CharField(_("full name"), max_length=200)
    phone = models.CharField(_("phone"), max_length=20, unique=True)
    # NULL, not "", when missing, so the unique index allows many users without an email.
    email = models.EmailField(_("email"), null=True, blank=True)  # noqa: DJ001
    password = models.CharField(_("password"), max_length=128, db_column="password_hash")
    is_platform_admin = models.BooleanField(default=False)
    failed_login_count = models.PositiveIntegerField(default=0)
    lockout_count = models.PositiveIntegerField(default=0)
    locked_until = models.DateTimeField(null=True, blank=True)
    must_change_password = models.BooleanField(default=False)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)

    # Not in the design; sessions record activity in auth_sessions.last_seen_at (D-020).
    last_login = None  # type: ignore[assignment]

    USERNAME_FIELD = "phone"
    EMAIL_FIELD = "email"
    REQUIRED_FIELDS: ClassVar[list[str]] = ["full_name"]

    objects = UserManager()

    class Meta:
        db_table = "users"
        constraints = [
            # Email is optional, but unique (case-insensitive) when given.
            models.UniqueConstraint(Lower("email"), name="users_email_unique_ci"),
            models.CheckConstraint(
                condition=models.Q(status__in=["active", "disabled"]), name="users_status_valid"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.full_name} ({self.phone})"

    @property
    def is_active(self) -> bool:  # type: ignore[override]
        return self.status == self.Status.ACTIVE
