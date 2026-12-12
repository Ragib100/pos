"""Import-boundary check (CLAUDE.md "Architecture", D-034). The last test checks the real code."""

import tempfile
from pathlib import Path

from django.conf import settings
from django.test import SimpleTestCase, tag

from apps.core.import_rules import LAYERS, check_import, find_violations

APPS_DIR = Path(settings.BASE_DIR) / "apps"


@tag("unit")
class CheckImportTests(SimpleTestCase):
    def test_own_app_and_non_app_modules_are_free(self) -> None:
        self.assertIsNone(check_import("sales", "apps.sales.models"))
        self.assertIsNone(check_import("sales", "django.db.models"))
        self.assertIsNone(check_import("sales", "config.settings"))

    def test_core_is_open_to_all_and_imports_none(self) -> None:
        self.assertIsNone(check_import("reports", "apps.core.models"))
        self.assertIsNotNone(check_import("core", "apps.accounts.models"))
        self.assertIsNotNone(check_import("core", "apps.audit.services"))

    def test_downwards_through_services_and_selectors(self) -> None:
        self.assertIsNone(check_import("sales", "apps.inventory.services"))
        self.assertIsNone(check_import("sales", "apps.catalog.selectors"))
        self.assertIsNone(check_import("reports", "apps.sales.selectors"))

    def test_not_models_views_or_serializers(self) -> None:
        for module in ("models", "views", "serializers"):
            with self.subTest(module=module):
                self.assertIsNotNone(check_import("sales", f"apps.inventory.{module}"))
        self.assertIsNotNone(check_import("sales", "apps.inventory"))

    def test_not_upwards_or_sideways(self) -> None:
        self.assertIsNotNone(check_import("inventory", "apps.sales.services"))
        self.assertIsNotNone(check_import("inventory", "apps.customers.selectors"))
        self.assertIsNotNone(check_import("catalog", "apps.reports.selectors"))

    def test_any_app_may_call_audit_services(self) -> None:
        self.assertIsNone(check_import("accounts", "apps.audit.services"))
        self.assertIsNone(check_import("reports", "apps.audit.services"))

    def test_unknown_app_is_reported(self) -> None:
        self.assertIn("unknown app", check_import("sales", "apps.loyalty.services") or "")

    def test_every_app_has_a_layer(self) -> None:
        apps = {p.name for p in APPS_DIR.iterdir() if (p / "apps.py").exists()}
        self.assertEqual(apps, set(LAYERS))


@tag("unit")
class FindViolationsTests(SimpleTestCase):
    def _write(self, root: Path, relative: str, source: str) -> None:
        path = root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(source, encoding="utf-8")

    def test_finds_each_import_form_and_skips_tests(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write(
                root,
                "inventory/services.py",
                "from apps.catalog import selectors\n"
                "from apps.catalog.models import Product\n"
                "import apps.sales.services\n"
                "from apps.sales import services\n",
            )
            self._write(root, "inventory/tests/test_x.py", "from apps.sales.models import Sale\n")
            self._write(root, "inventory/migrations/0001.py", "from apps.sales import models\n")
            found = [(v.line, v.module) for v in find_violations(root)]
        self.assertEqual(
            found,
            [(2, "apps.catalog.models"), (3, "apps.sales.services"), (4, "apps.sales.services")],
        )

    def test_the_project_keeps_the_boundaries(self) -> None:
        violations = find_violations(APPS_DIR)
        self.assertEqual(violations, [], "\n" + "\n".join(map(str, violations)))


@tag("unit")
class PermissionsModuleTests(SimpleTestCase):
    def test_accounts_permissions_is_public_to_higher_apps_only(self) -> None:
        self.assertIsNone(check_import("catalog", "apps.accounts.permissions"))
        self.assertIsNotNone(check_import("catalog", "apps.accounts.views"))
        self.assertIsNotNone(check_import("catalog", "apps.inventory.permissions"))
        self.assertIsNotNone(check_import("audit", "apps.accounts.permissions"))  # audit is lower
