"""Index coverage (CLAUDE.md: every tenant table has an index that starts with shop_id)."""

from django.db import connection
from django.test import TestCase, tag

from apps.core.indexes import tables_missing_shop_index
from apps.core.testing import migrator_table


@tag("integration")
class ShopIndexCoverageTests(TestCase):
    def test_every_shop_table_has_a_shop_first_index(self) -> None:
        self.assertEqual(tables_missing_shop_index(connection), [])

    def test_check_catches_a_table_without_an_index(self) -> None:
        with migrator_table("CREATE TABLE idx_probe_bare (shop_id uuid)", "idx_probe_bare"):
            self.assertIn("idx_probe_bare", tables_missing_shop_index(connection))

    def test_check_catches_shop_id_only_as_a_later_column(self) -> None:
        sql = (
            "CREATE TABLE idx_probe_later (created_at timestamptz, shop_id uuid);"
            "CREATE INDEX ON idx_probe_later (created_at, shop_id);"
        )
        with migrator_table(sql, "idx_probe_later"):
            self.assertIn("idx_probe_later", tables_missing_shop_index(connection))

    def test_check_passes_a_shop_first_composite_index(self) -> None:
        sql = (
            "CREATE TABLE idx_probe_ok (shop_id uuid, created_at timestamptz);"
            "CREATE INDEX ON idx_probe_ok (shop_id, created_at);"
        )
        with migrator_table(sql, "idx_probe_ok"):
            self.assertNotIn("idx_probe_ok", tables_missing_shop_index(connection))
