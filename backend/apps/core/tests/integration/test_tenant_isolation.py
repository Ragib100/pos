"""Database safety rails for M0 (PLAN.md): the app role is limited, every shop table has RLS
(coverage check), and a cross-shop read finds nothing. These run as the app role, like every test
(config/test_runner.py); DDL for throwaway tables goes through a migration-role connection."""

from collections.abc import Iterator
from contextlib import contextmanager
from uuid import UUID

from django.conf import settings
from django.db import DatabaseError, connection, transaction
from django.test import TestCase, TransactionTestCase, tag

from apps.core.rls import rls_sql, tables_missing_rls
from apps.core.tenancy import TenantContextError, set_shop_context, shop_context
from config.test_runner import migrator_connection

SHOP_A = UUID("0192f0c1-0000-7000-8000-00000000000a")
SHOP_B = UUID("0192f0c1-0000-7000-8000-00000000000b")


@contextmanager
def migrator_table(create_sql: str, table: str) -> Iterator[None]:
    """Create a table as the migration role (committed), and drop it afterwards."""
    conn = migrator_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(create_sql)
        yield
    finally:
        with conn.cursor() as cursor:
            cursor.execute(f'DROP TABLE IF EXISTS "{table}"')
        conn.close()


def _visible_shops(table: str) -> list[UUID]:
    with connection.cursor() as cursor:
        cursor.execute(f'SELECT shop_id FROM "{table}" ORDER BY note')
        return [row[0] for row in cursor.fetchall()]


@tag("integration")
class AppRoleTests(TestCase):
    def test_connects_as_the_limited_app_role(self) -> None:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT current_user, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole "
                "FROM pg_roles WHERE rolname = current_user"
            )
            user, superuser, bypassrls, createdb, createrole = cursor.fetchone()
        self.assertEqual(user, settings.DB_APP_ROLE)
        self.assertFalse(superuser)
        self.assertFalse(bypassrls)
        self.assertFalse(createdb)
        self.assertFalse(createrole)

    def test_does_not_own_the_tables(self) -> None:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT count(*) FROM pg_tables "
                "WHERE schemaname = 'public' AND tableowner = current_user"
            )
            self.assertEqual(cursor.fetchone()[0], 0)

    def test_cannot_create_tables(self) -> None:
        with self.assertRaises(DatabaseError), transaction.atomic():
            with connection.cursor() as cursor:
                cursor.execute("CREATE TABLE should_fail (id int)")

    def test_cannot_switch_off_rls(self) -> None:
        with self.assertRaises(DatabaseError), transaction.atomic():
            with connection.cursor() as cursor:
                cursor.execute("ALTER TABLE users DISABLE ROW LEVEL SECURITY")


@tag("integration")
class RlsCoverageTests(TestCase):
    """Fails when any table with shop_id lacks enabled and forced RLS with a policy."""

    def test_every_shop_table_has_rls(self) -> None:
        self.assertEqual(tables_missing_rls(connection), [])

    def test_check_catches_a_table_without_rls(self) -> None:
        with migrator_table("CREATE TABLE rls_probe_bare (shop_id uuid)", "rls_probe_bare"):
            self.assertIn("rls_probe_bare", tables_missing_rls(connection))

    def test_check_catches_rls_that_is_not_forced(self) -> None:
        sql = (
            "CREATE TABLE rls_probe_unforced (shop_id uuid);"
            "ALTER TABLE rls_probe_unforced ENABLE ROW LEVEL SECURITY;"
            "CREATE POLICY p ON rls_probe_unforced USING (true);"
        )
        with migrator_table(sql, "rls_probe_unforced"):
            self.assertIn("rls_probe_unforced", tables_missing_rls(connection))

    def test_check_passes_a_table_made_with_the_helper(self) -> None:
        sql = "CREATE TABLE rls_probe_ok (shop_id uuid);" + rls_sql("rls_probe_ok")
        with migrator_table(sql, "rls_probe_ok"):
            self.assertNotIn("rls_probe_ok", tables_missing_rls(connection))


PROBE = "rls_probe_tenant"
PROBE_SQL = (
    f"CREATE TABLE {PROBE} (shop_id uuid NOT NULL, note text NOT NULL);"
    + rls_sql(PROBE)
    # The owner is subject to forced RLS too, so it must set a context to seed both shops.
    + f"SELECT set_config('app.shop_ids', '{{{SHOP_A},{SHOP_B}}}', true);"
    + f"INSERT INTO {PROBE} VALUES ('{SHOP_A}', 'a1'), ('{SHOP_A}', 'a2'), ('{SHOP_B}', 'b1');"
)


@tag("integration")
class CrossShopIsolationTests(TestCase):
    """A table protected by the shared policy: one shop's context never reaches another's rows."""

    # The probe table is created before the class transaction opens and dropped after it ends:
    # the test transaction keeps a lock on the table, so dropping it earlier would wait forever.
    @classmethod
    def setUpClass(cls) -> None:
        cls._probe = migrator_table(f"BEGIN;{PROBE_SQL}COMMIT;", PROBE)
        cls._probe.__enter__()
        super().setUpClass()

    @classmethod
    def tearDownClass(cls) -> None:
        super().tearDownClass()
        cls._probe.__exit__(None, None, None)

    def test_no_context_sees_nothing(self) -> None:
        self.assertEqual(_visible_shops(PROBE), [])

    def test_shop_a_sees_only_its_rows(self) -> None:
        set_shop_context([SHOP_A])
        self.assertEqual(_visible_shops(PROBE), [SHOP_A, SHOP_A])

    def test_cross_shop_read_finds_nothing(self) -> None:
        set_shop_context([SHOP_A])
        with connection.cursor() as cursor:
            cursor.execute(f"SELECT count(*) FROM {PROBE} WHERE shop_id = %s", [SHOP_B])
            self.assertEqual(cursor.fetchone()[0], 0)

    def test_both_shops_for_a_multi_shop_owner(self) -> None:
        set_shop_context([SHOP_A, SHOP_B])
        self.assertEqual(len(_visible_shops(PROBE)), 3)

    def test_cannot_write_into_another_shop(self) -> None:
        set_shop_context([SHOP_A])
        with self.assertRaises(DatabaseError), transaction.atomic():
            with connection.cursor() as cursor:
                cursor.execute(f"INSERT INTO {PROBE} VALUES (%s, 'x')", [SHOP_B])

    def test_cannot_update_or_delete_another_shops_rows(self) -> None:
        set_shop_context([SHOP_A])
        with connection.cursor() as cursor:
            cursor.execute(f"UPDATE {PROBE} SET note = 'hacked' WHERE shop_id = %s", [SHOP_B])
            self.assertEqual(cursor.rowcount, 0)
            cursor.execute(f"DELETE FROM {PROBE} WHERE shop_id = %s", [SHOP_B])
            self.assertEqual(cursor.rowcount, 0)

    def test_cannot_move_a_row_to_another_shop(self) -> None:
        set_shop_context([SHOP_A])
        with self.assertRaises(DatabaseError), transaction.atomic():
            with connection.cursor() as cursor:
                cursor.execute(f"UPDATE {PROBE} SET shop_id = %s", [SHOP_B])


@tag("integration")
class TenantContextTransactionTests(TransactionTestCase):
    """The context needs a transaction and ends with it (no leaking between requests)."""

    def _current_setting(self) -> str | None:
        with connection.cursor() as cursor:
            cursor.execute("SELECT current_setting('app.shop_ids', true)")
            return cursor.fetchone()[0]

    def test_refused_outside_a_transaction(self) -> None:
        with self.assertRaises(TenantContextError):
            set_shop_context([SHOP_A])

    def test_ends_with_the_transaction(self) -> None:
        with shop_context([SHOP_A]):
            self.assertEqual(self._current_setting(), f"{{{SHOP_A}}}")
        self.assertIn(self._current_setting(), (None, ""))
