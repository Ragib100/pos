"""Django settings for the POS backend.

Values come from environment variables. In development they are loaded from backend/.env
(see backend/.env.example); variables already set in the environment win, so Docker, CI and the
VM can set them directly. Secrets are never committed (D-061).
"""

import os
from pathlib import Path

from celery.schedules import crontab
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent

load_dotenv(BASE_DIR / ".env", override=False)


def env(name: str, default: str | None = None) -> str:
    """Read a variable; an empty value counts as unset, so blank lines in .env fall back."""
    value = os.environ.get(name) or default
    if value is None:
        raise RuntimeError(f"Missing environment variable: {name}")
    return value


def env_bool(name: str, default: bool = False) -> bool:
    return env(name, str(default)).lower() in ("1", "true", "yes", "on")


def env_list(name: str, default: str = "") -> list[str]:
    return [item.strip() for item in env(name, default).split(",") if item.strip()]


APP_ENV = env("APP_ENV", "development")  # development | ci | staging | production
DEBUG = env_bool("DJANGO_DEBUG", APP_ENV == "development")
SECRET_KEY = env("DJANGO_SECRET_KEY", "dev-insecure-key" if DEBUG else None)
ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1")

# Staging and production sit behind Cloudflare Tunnel (D-056): TLS ends at Cloudflare and
# cloudflared, the only way in (no open ports), forwards X-Forwarded-Proto. Browser requests come
# through the Next.js proxy, so its origin must be trusted for CSRF (D-045).
CSRF_TRUSTED_ORIGINS = env_list("DJANGO_CSRF_TRUSTED_ORIGINS", "")
if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    CSRF_COOKIE_SECURE = True
    SECURE_CONTENT_TYPE_NOSNIFF = True
    SECURE_HSTS_SECONDS = 60 * 60 * 24 * 365

# No Django admin, Django sessions or messages: API sessions are our own (D-020), and the admin
# could not see tenant rows under RLS anyway (D-071).
INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.staticfiles",
    # Third party
    "rest_framework",
    "django_filters",
    "drf_spectacular",
    # Shared foundations, below every domain app (D-071)
    "apps.core",
    # Domain apps, in layer order (ARCHITECTURE.md, D-034)
    "apps.audit",
    "apps.accounts",
    "apps.catalog",
    "apps.inventory",
    "apps.customers",
    "apps.promotions",
    "apps.sales",
    "apps.purchasing",
    "apps.reports",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "apps.core.errors.RequestIdMiddleware",
    "apps.accounts.middleware.ProxySecretMiddleware",
    "django.middleware.locale.LocaleMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

# PostgreSQL 17 (CLAUDE.md rule 3, D-071). Two aliases on the same database:
#   default   the limited app role. Every request and test runs as it, so RLS applies.
#   migrator  the migration role, which owns the tables. Only `migrate --database=migrator`
#             and the test runner's database setup use it; app code never does.
# The roles are created by infra/postgres/init-roles.sh.
_DB = {
    "ENGINE": "django.db.backends.postgresql",
    "HOST": env("POSTGRES_HOST", "localhost"),
    "PORT": env("POSTGRES_PORT", "5432"),
    "NAME": env("POSTGRES_DB", "pos"),
}
DB_APP_ROLE = env("DB_APP_USER", "pos_app")
DATABASES = {
    "default": {
        **_DB,
        "USER": DB_APP_ROLE,
        "PASSWORD": env("DB_APP_PASSWORD", ""),
        "ATOMIC_REQUESTS": True,
    },
    "migrator": {
        **_DB,
        "USER": env("DB_MIGRATION_USER", "pos_migrator"),
        "PASSWORD": env("DB_MIGRATION_PASSWORD", ""),
    },
}

# Tests create the test database and migrate it as the migration role, then run as the app role.
TEST_RUNNER = "config.test_runner.PosTestRunner"

AUTH_USER_MODEL = "accounts.User"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# Language and time: store UTC, show the shop's time zone (default Asia/Dhaka, D-066)
LANGUAGE_CODE = "en"
LANGUAGES = [("en", "English"), ("bn", "Bangla")]
LOCALE_PATHS = [BASE_DIR / "locale"]
USE_I18N = True
TIME_ZONE = "UTC"
USE_TZ = True
# Default for a new shop's time zone (shops.timezone, D-066); times are shown per shop.
SHOP_DEFAULT_TIMEZONE = "Asia/Dhaka"

# make seed (D-058): dotted paths to seed steps, run in order. Each owning task adds its step.
SEED_STEPS: list[str] = []

# Steps run when a platform admin creates a shop, after the shop, its roles and first owner exist
# (D-082): dotted paths to `step(shop_id, shop_type_code, preset_settings)`, in the shop's context.
# Apps above `accounts` add theirs (the catalog adds units, tax rates and custom fields).
SHOP_CREATED_STEPS: list[str] = [
    "apps.catalog.services.apply_shop_preset",
    "apps.inventory.services.add_default_reasons",
    "apps.sales.services.add_default_payment_methods",
]

# Data `variants.lookup` needs from apps above the catalog (D-087): dotted paths, empty until the
# owning app sets them. VARIANT_LOOKUP_CUSTOMER_GROUP: `fn(customer_id) -> customer_group_id or
# None` (customers, B2-08). VARIANT_LOOKUP_STOCK: `fn(branch_id, variant_ids) -> {variant_id:
# Decimal}` in base units (inventory, set by B2-03). While empty, lookup ignores `customer_id`
# and returns `stock_on_hand` null.
VARIANT_LOOKUP_CUSTOMER_GROUP = "apps.customers.selectors.customer_group_id"
VARIANT_LOOKUP_STOCK = "apps.inventory.selectors.on_hand_by_variant"

# Parts of a shift's totals that live in apps above `accounts` (D-083): dotted paths to
# `step(shift_id) -> dict` returning some of the keys in `apps.accounts.shifts.TOTAL_KEYS`
# (amounts as Decimal). Their sums make the summary, the expected cash and the Z-report. Sales
# (B1-05), customers (B2-08), expenses (B1-12) and supplier payments (B1-10) add theirs.
SHIFT_TOTALS_STEPS: list[str] = [
    "apps.sales.selectors.shift_totals",
    "apps.customers.selectors.shift_totals",
    "apps.purchasing.selectors.shift_totals",
]

# The terms and privacy version owners must accept (D-067). It must equal the version of the terms
# text bundled with the frontend; changing it makes every owner accept again.
CURRENT_TERMS_VERSION = env("TERMS_VERSION", "2026-12-draft")

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

# Web clients: CSRF token in X-CSRFToken / csrftoken cookie (D-045)
CSRF_COOKIE_NAME = "csrftoken"
CSRF_HEADER_NAME = "HTTP_X_CSRFTOKEN"

# Shared secret the Next.js proxy sends as X-Proxy-Secret (D-056). /api/ requests must carry it
# or a Bearer token (native clients). Required outside development.
PROXY_SECRET = env("PROXY_SECRET", "" if DEBUG else None)
# /api/ paths that need neither: the public health checks (uptime monitor) and the login and
# terminal endpoints a native client calls before it has a token (D-080). A secret that is
# sent is still checked, so web logins through the proxy keep the browser's IP.
PROXY_SECRET_EXEMPT_PATHS = [
    "/api/v1/health/",
    "/api/v1/auth/login",
    "/api/v1/auth/device/",
    "/api/v1/auth/terminal/",
    "/api/v1/auth/pin-login",
    "/api/v1/files/",  # local signed file URLs (D-036): the token is the permission
]
if DEBUG:  # open the API docs straight from Django in development
    PROXY_SECRET_EXEMPT_PATHS += ["/api/schema/", "/api/docs/"]

REST_FRAMEWORK = {
    # Opaque session tokens on auth_sessions (D-020). The default permission needs a signed-in
    # user with a chosen shop context; auth views that work before that choose their own.
    "DEFAULT_AUTHENTICATION_CLASSES": ["apps.accounts.authentication.SessionTokenAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["apps.accounts.permissions.HasShopContext"],
    "UNAUTHENTICATED_USER": None,
    "EXCEPTION_HANDLER": "apps.core.errors.exception_handler",
    # `format` is an ordinary query parameter here (products.export, import_template: csv or
    # xlsx), not DRF's renderer switch, which would answer 404 for an unknown renderer.
    "URL_FORMAT_OVERRIDE": None,
    "DEFAULT_THROTTLE_RATES": {
        "login": env("LOGIN_THROTTLE_RATE", "20/minute"),
        "pin": env("PIN_THROTTLE_RATE", "30/minute"),
    },
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_FILTER_BACKENDS": ["django_filters.rest_framework.DjangoFilterBackend"],
    "COERCE_DECIMAL_TO_STRING": True,  # money and quantity are strings in the API
}

# Sessions (D-020, D-043, D-045). The cookie is set through the Next.js proxy, so it is
# first-party for the browser. Lifetimes and idle limits per client type, in minutes (idle None:
# no server-side idle expiry; the terminal's screen lock covers it).
AUTH_SESSION_COOKIE = "__Host-pos_session"
AUTH_SESSION_LIMITS: dict[str, dict[str, int | None]] = {
    "terminal": {"lifetime": 12 * 60, "idle": None},
    "web": {"lifetime": 12 * 60, "idle": 2 * 60},
    "platform": {"lifetime": 8 * 60, "idle": 30},
    "mobile": {"lifetime": 30 * 24 * 60, "idle": 7 * 24 * 60},
}
# Password lockout (D-043): 5 wrong passwords lock the account 15 minutes, doubling each time in a
# row, up to 24 hours.
LOGIN_MAX_FAILURES = 5
LOGIN_LOCK_MINUTES = 15
LOGIN_LOCK_MAX_MINUTES = 24 * 60
# PIN lockout (D-043): 5 wrong PINs lock the membership's PIN for 5 minutes.
PIN_MAX_FAILURES = 5
PIN_LOCK_MINUTES = 5

SPECTACULAR_SETTINGS = {
    "TITLE": "POS API",
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
    # Clear names for the status choice sets in the generated TypeScript types.
    "ENUM_NAME_OVERRIDES": {
        "ActiveInactiveStatusEnum": "apps.accounts.models.Branch.Status",
        "ActiveSuspendedStatusEnum": ["active", "suspended"],
        "MembershipStatusEnum": ["active", "suspended", "removed"],
        "LanguageEnum": ["bn", "en"],
        "PromotionScopeEnum": ["item", "category", "bill"],
        "ScopeEnum": ["all", "own"],  # reports; named here since promotions also have a scope
        "PromoTypeEnum": ["percent", "fixed", "bogo", "min_purchase"],
    },
}

# Logs go to stdout for Docker to collect (D-055). Never log tokens or passwords (D-020).
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "plain": {"format": "%(asctime)s %(levelname)s %(name)s %(message)s"},
    },
    "handlers": {"console": {"class": "logging.StreamHandler", "formatter": "plain"}},
    "root": {"handlers": ["console"], "level": env("DJANGO_LOG_LEVEL", "INFO")},
}


# File storage (D-036): R2 when R2_BUCKET is set (staging, production), else the local folder
# backend/media. Signed file URLs live FILE_URL_SECONDS. Uploads: PNG or JPEG up to 2 MB.
FILE_URL_SECONDS = int(env("FILE_URL_SECONDS", "300"))
UPLOAD_MAX_BYTES = 2 * 1024 * 1024
R2_BUCKET = env("R2_BUCKET", "")
FILES_ON_R2 = bool(R2_BUCKET)
MEDIA_ROOT = BASE_DIR / "media"
STORAGES = {
    "default": (
        {
            "BACKEND": "storages.backends.s3.S3Storage",
            "OPTIONS": {
                "bucket_name": R2_BUCKET,
                "endpoint_url": f"https://{env('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com",
                "access_key": env("R2_ACCESS_KEY_ID"),
                "secret_key": env("R2_SECRET_ACCESS_KEY"),
                "region_name": "auto",
                "signature_version": "s3v4",
                "querystring_auth": True,
                "querystring_expire": FILE_URL_SECONDS,
                "file_overwrite": False,
                "default_acl": None,
            },
        }
        if FILES_ON_R2
        else {
            "BACKEND": "django.core.files.storage.FileSystemStorage",
            "OPTIONS": {"location": MEDIA_ROOT},
        }
    ),
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
}


# ---- Background jobs (Celery, D-035, B1-12) -----------------------------------------------------
# Redis is the broker; results are not kept (jobs write their state to `background_jobs`).
# CELERY_TASK_ALWAYS_EAGER runs tasks in the caller, for tests and for a machine without Redis.
CELERY_BROKER_URL = env("REDIS_URL", "redis://localhost:6379/0")
CELERY_TASK_ALWAYS_EAGER = env_bool("CELERY_TASK_ALWAYS_EAGER", False)
CELERY_TASK_EAGER_PROPAGATES = True
CELERY_TASK_IGNORE_RESULT = True
CELERY_TASK_ACKS_LATE = True
CELERY_WORKER_PREFETCH_MULTIPLIER = 1
CELERY_TIMEZONE = "UTC"
CELERY_BEAT_SCHEDULE = {
    # Overdue customer dues, once a day in the morning (Asia/Dhaka 09:00 = 03:00 UTC).
    "due-overdue-alerts": {
        "task": "apps.customers.tasks.due_overdue_alerts",
        "schedule": crontab(hour=3, minute=0),
    },
    # Low stock and expiring batches, per branch, right after (B2-12, FR-I-02, FR-I-03).
    "low-stock-alerts": {
        "task": "apps.inventory.tasks.low_stock_alerts",
        "schedule": crontab(hour=3, minute=5),
    },
    "expiry-alerts": {
        "task": "apps.inventory.tasks.expiry_alerts",
        "schedule": crontab(hour=3, minute=10),
    },
    # Sessions ended more than 90 days ago are deleted (D-054).
    "purge-old-sessions": {
        "task": "apps.accounts.tasks.purge_old_sessions",
        "schedule": crontab(hour=21, minute=30),  # 03:30 in Dhaka
    },
}
