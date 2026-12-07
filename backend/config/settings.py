"""Django settings for the POS backend.

Values come from environment variables. In development they are loaded from backend/.env
(see backend/.env.example); variables already set in the environment win, so Docker, CI and the
VM can set them directly. Secrets are never committed (D-061).
"""

import os
from pathlib import Path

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

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

# Web clients: CSRF token in X-CSRFToken / csrftoken cookie (D-045)
CSRF_COOKIE_NAME = "csrftoken"
CSRF_HEADER_NAME = "HTTP_X_CSRFTOKEN"

# Shared secret the Next.js proxy sends as X-Proxy-Secret (D-056). /api/ requests must carry it
# or a Bearer token (native clients). Required outside development.
PROXY_SECRET = env("PROXY_SECRET", "" if DEBUG else None)
# /api/ paths that need neither: the public health checks, called by the uptime monitor.
PROXY_SECRET_EXEMPT_PATHS = ["/api/v1/health/"]
if DEBUG:  # open the API docs straight from Django in development
    PROXY_SECRET_EXEMPT_PATHS += ["/api/schema/", "/api/docs/"]

REST_FRAMEWORK = {
    # The session authentication class arrives in B1-01 (D-020). Until then, and for any view
    # that forgets to choose, nothing is authenticated and everything but public views is denied.
    "DEFAULT_AUTHENTICATION_CLASSES": [],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "UNAUTHENTICATED_USER": None,
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_FILTER_BACKENDS": ["django_filters.rest_framework.DjangoFilterBackend"],
    "COERCE_DECIMAL_TO_STRING": True,  # money and quantity are strings in the API
}

SPECTACULAR_SETTINGS = {
    "TITLE": "POS API",
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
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
