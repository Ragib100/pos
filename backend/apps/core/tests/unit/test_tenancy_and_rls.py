from uuid import UUID

from django.test import SimpleTestCase, tag

from apps.core.models import uuid7
from apps.core.rls import TENANT_PREDICATE, rls_reverse_sql, rls_sql
from apps.core.tenancy import _format_shop_ids

A = UUID("0192f0c1-0000-7000-8000-000000000001")
B = UUID("0192f0c1-0000-7000-8000-000000000002")


@tag("unit")
class ShopIdsFormatTests(SimpleTestCase):
    def test_formats_a_uuid_array_literal(self) -> None:
        self.assertEqual(_format_shop_ids([A, B]), f"{{{A},{B}}}")

    def test_empty_list_means_no_shops(self) -> None:
        self.assertEqual(_format_shop_ids([]), "{}")

    def test_accepts_strings_but_normalises_them(self) -> None:
        self.assertEqual(_format_shop_ids([str(A).upper()]), f"{{{A}}}")

    def test_rejects_anything_that_is_not_a_uuid(self) -> None:
        with self.assertRaises(ValueError):
            _format_shop_ids(["1}, {2"])  # type: ignore[list-item]


@tag("unit")
class RlsSqlTests(SimpleTestCase):
    def test_enables_forces_and_adds_the_d031_policy(self) -> None:
        sql = rls_sql("sales")
        self.assertIn('ALTER TABLE "sales" ENABLE ROW LEVEL SECURITY;', sql)
        self.assertIn('ALTER TABLE "sales" FORCE ROW LEVEL SECURITY;', sql)
        self.assertIn(f"USING ({TENANT_PREDICATE}) WITH CHECK ({TENANT_PREDICATE})", sql)
        self.assertIn(
            "coalesce(nullif(current_setting('app.shop_ids', true), ''), '{}')::uuid[]", sql
        )

    def test_reverse_undoes_all_three(self) -> None:
        sql = rls_reverse_sql("sales")
        self.assertIn('DROP POLICY IF EXISTS tenant_isolation ON "sales";', sql)
        self.assertIn("NO FORCE ROW LEVEL SECURITY", sql)
        self.assertIn("DISABLE ROW LEVEL SECURITY", sql)

    def test_quotes_table_names(self) -> None:
        self.assertIn('"we""ird"', rls_sql('we"ird'))


@tag("unit")
class Uuid7Tests(SimpleTestCase):
    def test_is_version_7_and_time_ordered(self) -> None:
        first, second = uuid7(), uuid7()
        self.assertEqual(first.version, 7)
        self.assertLess(first, second)
