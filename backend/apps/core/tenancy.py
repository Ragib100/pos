"""Tenant context for Row-Level Security (D-004, D-031).

Every tenant table's policy reads the transaction-local setting `app.shop_ids`. It is set here and
nowhere else, always from a verified session or membership, never from a client-sent `shop_id`
(rule 2). The setting is local to the transaction (`set_config(..., true)`), so it ends with the
transaction and cannot leak to the next request on a reused connection.

- API requests run inside a transaction (`ATOMIC_REQUESTS`); the authentication class calls
  `set_shop_context` after it has verified the session (B1-01).
- Celery tasks and management commands use `shop_context`, which opens the transaction itself.
"""

from collections.abc import Iterable, Iterator
from contextlib import contextmanager
from uuid import UUID

from django.db import DEFAULT_DB_ALIAS, connections, transaction

SHOP_IDS_SETTING = "app.shop_ids"
PLATFORM_ADMIN_SETTING = "app.is_platform_admin"


class TenantContextError(RuntimeError):
    """Raised when the context would be set outside a transaction."""


def _format_shop_ids(shop_ids: Iterable[UUID]) -> str:
    # A PostgreSQL uuid[] literal. UUID() normalises the value, so nothing else can get in.
    return "{" + ",".join(str(UUID(str(shop_id))) for shop_id in shop_ids) + "}"


def set_shop_context(
    shop_ids: Iterable[UUID], *, platform_admin: bool = False, using: str = DEFAULT_DB_ALIAS
) -> None:
    """Allow the current transaction to see the given shops' rows (and nothing else).

    An empty list means no shop rows at all. `platform_admin` also shows platform-level audit
    rows (D-031); the caller must have checked `users.is_platform_admin`.
    """
    connection = connections[using]
    if not connection.in_atomic_block:
        raise TenantContextError(
            "The tenant context must be set inside a transaction (transaction.atomic)."
        )
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT set_config(%s, %s, true), set_config(%s, %s, true)",
            [
                SHOP_IDS_SETTING,
                _format_shop_ids(shop_ids),
                PLATFORM_ADMIN_SETTING,
                "on" if platform_admin else "off",
            ],
        )


def clear_shop_context(using: str = DEFAULT_DB_ALIAS) -> None:
    """Remove access to every shop for the rest of the current transaction."""
    set_shop_context([], using=using)


@contextmanager
def shop_context(
    shop_ids: Iterable[UUID], *, platform_admin: bool = False, using: str = DEFAULT_DB_ALIAS
) -> Iterator[None]:
    """Run a block in its own transaction with the given shops visible (tasks, commands)."""
    with transaction.atomic(using=using):
        set_shop_context(shop_ids, platform_admin=platform_admin, using=using)
        yield
