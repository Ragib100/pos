"""Shared test fixtures for several shops (D-030). Use from any app's unit or integration tests.

Tests run as the limited app role (config/test_runner.py), so RLS applies: a test sees a shop's
rows only after `use_shops`. Every tenant table needs a cross-shop case; `TenantTestCase` gives
three shops so a test can check one shop, a multi-shop owner (two shops) and a stranger.

Until the `shops` table exists (B1-01), the shops are fixed ids; B1-01 makes `setUpTestData`
create the matching `shops` rows (one per preset type), keeping these ids and names.
"""

from collections.abc import Iterable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from uuid import UUID

from django.db import connection
from django.test import TestCase

from apps.core.tenancy import set_shop_context
from config.test_runner import migrator_connection


@dataclass(frozen=True)
class TestShop:
    id: UUID
    name: str
    shop_type: str  # preset code: generic, grocery, pharmacy, clothing


SHOP_A = TestShop(UUID("0192f0c1-0000-7000-8000-00000000000a"), "Shop A", "grocery")
SHOP_B = TestShop(UUID("0192f0c1-0000-7000-8000-00000000000b"), "Shop B", "pharmacy")
SHOP_C = TestShop(UUID("0192f0c1-0000-7000-8000-00000000000c"), "Shop C", "clothing")
TEST_SHOPS = (SHOP_A, SHOP_B, SHOP_C)


def _ids(shops: Iterable[TestShop | UUID]) -> list[UUID]:
    return [shop.id if isinstance(shop, TestShop) else shop for shop in shops]


class TenantTestCase(TestCase):
    """`TestCase` with three shops and helpers to switch the tenant context inside a test."""

    shop_a = SHOP_A
    shop_b = SHOP_B
    shop_c = SHOP_C

    def use_shops(self, *shops: TestShop | UUID) -> None:
        """Make only these shops visible for the rest of the test (no shops: see nothing)."""
        set_shop_context(_ids(shops))

    def visible_shop_ids(self, table: str) -> set[UUID]:
        """Which shops' rows the current context can read in `table`."""
        with connection.cursor() as cursor:
            cursor.execute(f'SELECT DISTINCT shop_id FROM "{table}"')
            return {row[0] for row in cursor.fetchall()}

    def assertOnlyShops(self, table: str, *shops: TestShop | UUID) -> None:  # noqa: N802
        """The current context reads rows of exactly these shops in `table`."""
        self.assertEqual(self.visible_shop_ids(table), set(_ids(shops)))


@contextmanager
def migrator_table(create_sql: str, table: str) -> Iterator[None]:
    """Create a throwaway table as the migration role (committed) and drop it afterwards.

    For tests of database rules (RLS, indexes) that need a table the app role cannot create.
    Enter it before the test transaction opens (`setUpClass`), since that transaction would hold
    a lock that blocks the drop.
    """
    conn = migrator_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(create_sql)
        yield
    finally:
        with conn.cursor() as cursor:
            cursor.execute(f'DROP TABLE IF EXISTS "{table}"')
        conn.close()
