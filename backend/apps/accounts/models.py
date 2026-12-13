"""Accounts models: users (B1-00) and the tenancy tables (B1-01): shop types, shops, branches and
registers. Roles, memberships, sessions and the rest come later in B1-01."""

from typing import Any, ClassVar

from django.conf import settings as django_settings
from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.db import models
from django.db.models.functions import Lower
from django.utils.translation import gettext_lazy as _

from apps.core.indexes import shop_index
from apps.core.models import BaseModel, TenantModel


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
    last_login = None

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


class ShopType(BaseModel):
    """A preset such as grocery or pharmacy (DATA-DICTIONARY 1.2). Global: no shop_id, no RLS.
    Its defaults are copied into a new shop; the preset data itself comes with B2-01."""

    code = models.CharField(max_length=30, unique=True)
    name = models.CharField(max_length=100)
    default_modules = models.JSONField(default=dict, blank=True)
    default_attributes = models.JSONField(default=list, blank=True)
    default_settings = models.JSONField(default=dict, blank=True)

    class Meta:
        db_table = "shop_types"

    def __str__(self) -> str:
        return self.code


class Shop(BaseModel):
    """The tenant (DATA-DICTIONARY 1.3). Global: its id is the value RLS checks, and access to a
    shop is decided by memberships, not by RLS on this table (ER-DIAGRAM, global tables)."""

    class Status(models.TextChoices):
        ACTIVE = "active", _("Active")
        SUSPENDED = "suspended", _("Suspended")

    class Language(models.TextChoices):
        BANGLA = "bn", _("Bangla")
        ENGLISH = "en", _("English")

    shop_type = models.ForeignKey(ShopType, on_delete=models.PROTECT, related_name="shops")
    name = models.CharField(max_length=200)
    name_bn = models.CharField(max_length=200, blank=True, default="")
    bin_number = models.CharField(max_length=20, blank=True, default="")
    phone = models.CharField(max_length=20, blank=True, default="")
    email = models.CharField(max_length=254, blank=True, default="")
    currency_code = models.CharField(max_length=3, default="BDT")
    timezone = models.CharField(max_length=64, default=django_settings.SHOP_DEFAULT_TIMEZONE)
    default_language = models.CharField(
        max_length=2, choices=Language.choices, default=Language.BANGLA
    )
    enabled_modules = models.JSONField(default=dict, blank=True)
    settings = models.JSONField(default=dict, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)
    terms_version = models.CharField(max_length=20, blank=True, default="")
    terms_accepted_at = models.DateTimeField(null=True, blank=True)
    terms_accepted_by = models.ForeignKey(
        User, on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    is_demo = models.BooleanField(default=False)

    class Meta:
        db_table = "shops"
        constraints = [
            models.CheckConstraint(
                condition=models.Q(status__in=["active", "suspended"]), name="shops_status_valid"
            ),
            models.CheckConstraint(
                condition=models.Q(default_language__in=["bn", "en"]),
                name="shops_default_language_valid",
            ),
        ]

    def __str__(self) -> str:
        return self.name


class Branch(TenantModel):
    """A physical location of a shop (DATA-DICTIONARY 1.4). Tenant table with RLS."""

    class Status(models.TextChoices):
        ACTIVE = "active", _("Active")
        INACTIVE = "inactive", _("Inactive")

    code = models.CharField(max_length=10)
    name = models.CharField(max_length=200)
    address = models.TextField(blank=True, default="")
    phone = models.CharField(max_length=20, blank=True, default="")
    bin_number = models.CharField(max_length=20, blank=True, default="")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)

    class Meta:
        db_table = "branches"
        constraints = [
            models.UniqueConstraint(fields=["shop", "code"], name="branches_shop_code_unique"),
            # Target of the composite "same shop" foreign keys from branch-scoped tables.
            models.UniqueConstraint(fields=["shop", "id"], name="branches_shop_id_unique"),
            models.CheckConstraint(
                condition=models.Q(status__in=["active", "inactive"]), name="branches_status_valid"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.code} {self.name}"


class Register(TenantModel):
    """A POS terminal in a branch (DATA-DICTIONARY 1.5). Tenant table with RLS. The device code is
    shown once and only its SHA-256 hash is stored (D-033); a register is found by that hash
    before any shop context exists only through a SECURITY DEFINER function (D-031)."""

    class Status(models.TextChoices):
        ACTIVE = "active", _("Active")
        INACTIVE = "inactive", _("Inactive")

    branch = models.ForeignKey(Branch, on_delete=models.PROTECT, related_name="registers")
    code = models.CharField(max_length=10)
    name = models.CharField(max_length=100)
    device_token_hash = models.CharField(max_length=64, unique=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)

    class Meta:
        db_table = "registers"
        constraints = [
            models.UniqueConstraint(
                fields=["shop", "branch", "code"], name="registers_shop_branch_code_unique"
            ),
            models.CheckConstraint(
                condition=models.Q(status__in=["active", "inactive"]),
                name="registers_status_valid",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.code} {self.name}"


class Permission(BaseModel):
    """An action the system can control, e.g. `sale.create` (DATA-DICTIONARY 1.7). Global
    catalog: no shop_id, no RLS. The codes are seeded with the presets (B2-01)."""

    code = models.CharField(max_length=100, unique=True)
    description = models.CharField(max_length=300)

    class Meta:
        db_table = "permissions"

    def __str__(self) -> str:
        return self.code

    @property
    def area(self) -> str:
        """The group shown in the role editor: the code's first part (`sale` for `sale.void`)."""
        return self.code.split(".", 1)[0]


class Role(TenantModel):
    """A named permission set in one shop (DATA-DICTIONARY 1.6). Tenant table with RLS."""

    name = models.CharField(max_length=100)
    is_owner = models.BooleanField(default=False)
    is_system = models.BooleanField(default=False)
    max_discount_percent = models.DecimalField(max_digits=7, decimal_places=4, default=0)

    class Meta:
        db_table = "roles"
        constraints = [
            models.UniqueConstraint(fields=["shop", "name"], name="roles_shop_name_unique"),
            models.UniqueConstraint(fields=["shop", "id"], name="roles_shop_id_unique"),
            models.CheckConstraint(
                condition=models.Q(max_discount_percent__gte=0, max_discount_percent__lte=100),
                name="roles_max_discount_percent_range",
            ),
        ]

    def __str__(self) -> str:
        return self.name


class RolePermission(TenantModel):
    """A permission granted by a role (DATA-DICTIONARY 1.8). `shop_id` is kept so RLS applies."""

    role = models.ForeignKey(Role, on_delete=models.CASCADE, related_name="role_permissions")
    permission = models.ForeignKey(Permission, on_delete=models.PROTECT, related_name="+")
    requires_approval = models.BooleanField(default=False)

    class Meta:
        db_table = "role_permissions"
        constraints = [
            models.UniqueConstraint(
                fields=["shop", "role", "permission"], name="role_permissions_unique"
            ),
        ]


class Membership(TenantModel):
    """A user's place in one shop, with a role and an optional per-shop PIN
    (DATA-DICTIONARY 1.9). Tenant table with RLS. A shop always keeps at least one active owner
    (rule 10): a deferred trigger refuses any commit that would leave it without one."""

    class Status(models.TextChoices):
        ACTIVE = "active", _("Active")
        SUSPENDED = "suspended", _("Suspended")
        REMOVED = "removed", _("Removed")

    user = models.ForeignKey(User, on_delete=models.PROTECT, related_name="memberships")
    role = models.ForeignKey(Role, on_delete=models.PROTECT, related_name="memberships")
    all_branches = models.BooleanField(default=False)
    pin_hash = models.CharField(max_length=128, blank=True, default="")
    failed_pin_count = models.PositiveIntegerField(default=0)
    pin_locked_until = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)
    joined_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "memberships"
        constraints = [
            models.UniqueConstraint(fields=["shop", "user"], name="memberships_shop_user_unique"),
            models.UniqueConstraint(fields=["shop", "id"], name="memberships_shop_id_unique"),
            models.CheckConstraint(
                condition=models.Q(status__in=["active", "suspended", "removed"]),
                name="memberships_status_valid",
            ),
        ]


class MembershipBranch(TenantModel):
    """Limits a membership to some branches when `all_branches` is false
    (DATA-DICTIONARY 1.10). `shop_id` is kept so RLS applies."""

    membership = models.ForeignKey(
        Membership, on_delete=models.CASCADE, related_name="membership_branches"
    )
    branch = models.ForeignKey(Branch, on_delete=models.PROTECT, related_name="+")

    class Meta:
        db_table = "membership_branches"
        constraints = [
            models.UniqueConstraint(
                fields=["shop", "membership", "branch"], name="membership_branches_unique"
            ),
        ]


class AuthSession(BaseModel):
    """A server-side login session (DATA-DICTIONARY 1.11, D-020). Global table: it is looked up
    by token hash before the shop is known. Only the SHA-256 hash of the token is stored; the
    token itself is never stored or logged. It carries the chosen context (membership, branch,
    register), which is where every request's tenant comes from (rule 2)."""

    class ClientType(models.TextChoices):
        TERMINAL = "terminal", _("Terminal")
        WEB = "web", _("Web")
        PLATFORM = "platform", _("Platform")
        MOBILE = "mobile", _("Mobile")

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="sessions")
    membership = models.ForeignKey(
        Membership, on_delete=models.CASCADE, null=True, blank=True, related_name="+"
    )
    branch = models.ForeignKey(
        Branch, on_delete=models.CASCADE, null=True, blank=True, related_name="+"
    )
    register = models.ForeignKey(
        Register, on_delete=models.CASCADE, null=True, blank=True, related_name="+"
    )
    token_hash = models.CharField(max_length=64, unique=True)
    client_type = models.CharField(max_length=10, choices=ClientType.choices)
    last_seen_at = models.DateTimeField()
    ip_address = models.CharField(max_length=45, blank=True, default="")
    user_agent = models.CharField(max_length=300, blank=True, default="")
    expires_at = models.DateTimeField()
    revoked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "auth_sessions"
        constraints = [
            models.CheckConstraint(
                condition=models.Q(client_type__in=["terminal", "web", "platform", "mobile"]),
                name="auth_sessions_client_type_valid",
            ),
        ]
        indexes = [models.Index(fields=["user", "revoked_at"], name="auth_sessions_user_idx")]


class Approval(TenantModel):
    """A manager's override, written only after their PIN was correct (DATA-DICTIONARY 9.2).
    Single-use and short-lived: the operation that needs it consumes it (`services.consume_
    approval`). Owned by accounts because it checks manager PINs on memberships (D-034)."""

    class Action(models.TextChoices):
        DISCOUNT_OVER_LIMIT = "discount_over_limit", _("Discount over the role limit")
        VOID_SALE = "void_sale", _("Void a sale")
        RETURN = "return", _("Return")
        RETURN_WINDOW = "return_window", _("Return after the return window")
        CREDIT_LIMIT = "credit_limit", _("Credit over the limit")
        STOCK_ADJUSTMENT = "stock_adjustment", _("Stock adjustment")
        STOCK_COUNT = "stock_count", _("Stock count")
        CASH_OUT = "cash_out", _("Cash out of the drawer")
        PAYMENT_FAILED = "payment_failed", _("Mark a payment failed")
        SUPPLIER_PAYMENT = "supplier_payment", _("Pay a supplier")
        SUPPLIER_OVERPAY = "supplier_overpay", _("Pay a supplier more than is owed")
        PURCHASE_RETURN = "purchase_return", _("Return goods to a supplier")

    branch = models.ForeignKey(Branch, on_delete=models.PROTECT, related_name="+")
    requested_by = models.ForeignKey(User, on_delete=models.PROTECT, related_name="+")
    approved_by = models.ForeignKey(User, on_delete=models.PROTECT, related_name="+")
    action = models.CharField(max_length=30, choices=Action.choices)
    entity_type = models.CharField(max_length=100, blank=True, default="")
    entity_id = models.UUIDField(null=True, blank=True)
    note = models.TextField(blank=True, default="")
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "approvals"
        constraints = [
            models.CheckConstraint(
                condition=models.Q(
                    action__in=[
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
                ),
                name="approvals_action_valid",
            ),
        ]
        indexes = [shop_index("-created_at", name="approvals_shop_created_idx")]


class Shift(TenantModel):
    """One cashier on one register for a period (DATA-DICTIONARY 7.1). Tenant table with RLS.
    One open shift per user and per register (rule 9, partial unique indexes). `shifts.open` is
    idempotent through `client_request_id` (D-032)."""

    class Status(models.TextChoices):
        OPEN = "open", _("Open")
        CLOSED = "closed", _("Closed")

    branch = models.ForeignKey(Branch, on_delete=models.PROTECT, related_name="+")
    register = models.ForeignKey(Register, on_delete=models.PROTECT, related_name="+")
    user = models.ForeignKey(User, on_delete=models.PROTECT, related_name="+")
    membership = models.ForeignKey(Membership, on_delete=models.PROTECT, related_name="+")
    client_request_id = models.CharField(max_length=64)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.OPEN)
    opening_cash = models.DecimalField(max_digits=14, decimal_places=2)
    expected_cash = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    counted_cash = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    cash_difference = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    close_note = models.TextField(blank=True, default="")
    opened_at = models.DateTimeField(auto_now_add=True)
    closed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "shifts"
        constraints = [
            models.UniqueConstraint(
                fields=["shop", "client_request_id"], name="shifts_shop_client_request_unique"
            ),
            models.UniqueConstraint(fields=["shop", "id"], name="shifts_shop_id_unique"),
            models.UniqueConstraint(
                fields=["user"], condition=models.Q(status="open"), name="shifts_one_open_per_user"
            ),
            models.UniqueConstraint(
                fields=["register"],
                condition=models.Q(status="open"),
                name="shifts_one_open_per_register",
            ),
            models.CheckConstraint(
                condition=models.Q(status__in=["open", "closed"]), name="shifts_status_valid"
            ),
            models.CheckConstraint(
                condition=models.Q(opening_cash__gte=0), name="shifts_opening_cash_not_negative"
            ),
        ]
        indexes = [shop_index("-opened_at", name="shifts_shop_opened_idx")]


class CashMovement(TenantModel):
    """Cash put into or taken out of the drawer outside sales, refunds, due collections, drawer
    expenses and drawer supplier payments (DATA-DICTIONARY 7.2, D-038)."""

    class Direction(models.TextChoices):
        IN = "in", _("In")
        OUT = "out", _("Out")

    branch = models.ForeignKey(Branch, on_delete=models.PROTECT, related_name="+")
    shift = models.ForeignKey(Shift, on_delete=models.PROTECT, related_name="cash_movements")
    direction = models.CharField(max_length=3, choices=Direction.choices)
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    reason = models.CharField(max_length=300)
    created_by = models.ForeignKey(User, on_delete=models.PROTECT, related_name="+")

    class Meta:
        db_table = "cash_movements"
        constraints = [
            models.CheckConstraint(
                condition=models.Q(direction__in=["in", "out"]), name="cash_movements_direction"
            ),
            models.CheckConstraint(
                condition=models.Q(amount__gt=0), name="cash_movements_amount_positive"
            ),
        ]
        indexes = [shop_index("shift", name="cash_movements_shop_shift_idx")]


class ZReport(TenantModel):
    """The frozen end-of-shift summary (DATA-DICTIONARY 7.5, D-038). Never changes after the
    shift closes: the app role may not update or delete it."""

    shift = models.OneToOneField(Shift, on_delete=models.PROTECT, related_name="z_report")
    summary = models.JSONField()
    generated_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "z_reports"
        indexes = [shop_index("-generated_at", name="z_reports_shop_generated_idx")]


class NumberSequence(TenantModel):
    """Gap-free document numbers per branch, or per register (DATA-DICTIONARY, D-026, D-049).
    The number is taken inside the document's own transaction with this row locked, so a failed
    transaction uses no number. Read and changed only through `services.next_number`."""

    class Type(models.TextChoices):
        BILL = "bill", _("Bill")
        RETURN = "return", _("Return")
        CREDIT_NOTE = "credit_note", _("Credit note")
        PO = "po", _("Purchase order")
        RECEIPT = "receipt", _("Goods receipt")
        TRANSFER = "transfer", _("Transfer")
        ADJUSTMENT = "adjustment", _("Stock adjustment")
        PURCHASE_RETURN = "purchase_return", _("Purchase return")

    branch = models.ForeignKey(Branch, on_delete=models.PROTECT, related_name="+")
    register = models.ForeignKey(
        Register, on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    sequence_type = models.CharField(max_length=20, choices=Type.choices)
    prefix = models.CharField(max_length=30, blank=True, default="")
    last_value = models.BigIntegerField(default=0)

    class Meta:
        db_table = "number_sequences"
        constraints = [
            # One sequence per register and type, or per branch and type for branch-wide ones.
            models.UniqueConstraint(
                fields=["shop", "register", "sequence_type"],
                condition=models.Q(register__isnull=False),
                name="number_sequences_register_unique",
            ),
            models.UniqueConstraint(
                fields=["shop", "branch", "sequence_type"],
                condition=models.Q(register__isnull=True),
                name="number_sequences_branch_unique",
            ),
            models.CheckConstraint(
                condition=models.Q(
                    sequence_type__in=[
                        "bill",
                        "return",
                        "credit_note",
                        "po",
                        "receipt",
                        "transfer",
                        "adjustment",
                        "purchase_return",
                    ]
                ),
                name="number_sequences_type_valid",
            ),
            models.CheckConstraint(
                condition=models.Q(last_value__gte=0), name="number_sequences_value_not_negative"
            ),
        ]
        indexes = [shop_index("branch", "sequence_type", name="number_sequences_shop_idx")]


class Notification(TenantModel):
    """An in-app alert for one staff member (FR-N-01, DATA-DICTIONARY 9.6). Raised by background
    jobs in the app that owns the data, written through `accounts.services.notify` (D-034)."""

    class Type(models.TextChoices):
        LOW_STOCK = "low_stock", _("Low stock")
        EXPIRY = "expiry", _("Expiry")
        DUE_OVERDUE = "due_overdue", _("Overdue due")
        SHIFT_DIFFERENCE = "shift_difference", _("Shift cash difference")
        SYSTEM = "system", _("System")

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="+")
    branch = models.ForeignKey(
        Branch, on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    notification_type = models.CharField(max_length=20, choices=Type.choices)
    title = models.CharField(max_length=200)
    message = models.TextField(blank=True, default="")
    entity_type = models.CharField(max_length=50, blank=True, default="")
    entity_id = models.UUIDField(null=True, blank=True)
    is_read = models.BooleanField(default=False)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "notifications"
        constraints = [
            models.CheckConstraint(
                condition=models.Q(
                    notification_type__in=[
                        "low_stock",
                        "expiry",
                        "due_overdue",
                        "shift_difference",
                        "system",
                    ]
                ),
                name="notifications_type_valid",
            ),
        ]
        indexes = [
            shop_index("user", "is_read", "-created_at", name="notifications_shop_user_idx"),
            shop_index("notification_type", "entity_id", name="notifications_shop_entity_idx"),
        ]


class BackgroundJob(TenantModel):
    """Long-running work run by Celery, polled with `jobs.get` (D-035, DATA-DICTIONARY 9.8)."""

    class JobType(models.TextChoices):
        SHOP_EXPORT = "shop_export", _("Shop export")
        PRODUCT_IMPORT = "product_import", _("Product import")

    class Status(models.TextChoices):
        QUEUED = "queued", _("Queued")
        RUNNING = "running", _("Running")
        DONE = "done", _("Done")
        FAILED = "failed", _("Failed")

    job_type = models.CharField(max_length=20, choices=JobType.choices)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.QUEUED)
    progress = models.IntegerField(default=0)
    params = models.JSONField(default=dict, blank=True)
    result_path = models.CharField(max_length=300, blank=True, default="")
    errors = models.JSONField(null=True, blank=True)
    requested_by = models.ForeignKey(User, on_delete=models.PROTECT, related_name="+")
    finished_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "background_jobs"
        constraints = [
            models.CheckConstraint(
                condition=models.Q(job_type__in=["shop_export", "product_import"]),
                name="background_jobs_type_valid",
            ),
            models.CheckConstraint(
                condition=models.Q(status__in=["queued", "running", "done", "failed"]),
                name="background_jobs_status_valid",
            ),
            models.CheckConstraint(
                condition=models.Q(progress__gte=0, progress__lte=100),
                name="background_jobs_progress_range",
            ),
        ]
        indexes = [shop_index("-created_at", name="background_jobs_shop_idx")]
