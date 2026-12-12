"""B2-01: presets and the permission catalog (data), default roles, shop details, settings with
history, feature modules, terms acceptance and platform shop types. As the app role (RLS)."""

from django.conf import settings
from django.test import override_settings, tag

from apps.accounts.models import Permission, Role, RolePermission, Shop, ShopType
from apps.accounts.presets import PERMISSIONS
from apps.accounts.tests.integration.test_platform_api import PlatformTestCase
from apps.accounts.tests.integration.test_shop_admin_api import ShopAdminTestCase
from apps.audit.models import AppSettingsHistory, AuditLog
from apps.core.tenancy import set_shop_context

CALLS: list[tuple] = []


def record_shop_created(shop_id, shop_type_code: str, preset: dict) -> None:
    CALLS.append((shop_id, shop_type_code, preset.get("units")))


@tag("integration")
class PresetDataTests(PlatformTestCase):
    def test_four_presets_and_the_permission_catalog_are_in_the_database(self) -> None:
        types = {t.code: t for t in ShopType.objects.all()}
        self.assertTrue({"generic", "grocery", "pharmacy", "clothing"} <= set(types))
        self.assertEqual(types["pharmacy"].default_settings["stock_policy"], "block")  # D-025
        self.assertEqual(types["clothing"].default_settings["stock_policy"], "warn_allow")
        self.assertTrue(types["pharmacy"].default_modules["batch_expiry"])
        self.assertTrue(types["clothing"].default_modules["variants"])
        codes = set(Permission.objects.values_list("code", flat=True))
        self.assertTrue({code for code, _ in PERMISSIONS} <= codes)

    def test_a_pharmacy_gets_default_roles_and_its_preset(self) -> None:
        pharmacy = ShopType.objects.get(code="pharmacy")
        body = {
            "name": "Pharma",
            "shop_type_id": str(pharmacy.id),
            "first_owner": {"phone": "01900000009", "full_name": "P", "password": "Tk-9!vQz-x"},
        }
        response = self.platform.post("/api/v1/platform/shops", body, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        shop_id = response.data["id"]
        set_shop_context([shop_id])
        self.assertEqual(Shop.objects.get(id=shop_id).settings["stock_policy"], "block")
        grants = {
            (rp.role.name, rp.permission.code): rp.requires_approval
            for rp in RolePermission.objects.select_related("role", "permission")
        }
        self.assertTrue(grants[("Cashier", "sale.void")])  # needs approval (REQUIREMENTS 3.3)
        self.assertFalse(grants[("Cashier", "sale.create")])
        self.assertNotIn(("Stock keeper", "sale.create"), grants)
        self.assertNotIn(("Manager", "member.manage"), grants)  # owner only
        self.assertNotIn(("Manager", "shop.settings.update"), grants)

    @override_settings(SHOP_CREATED_STEPS=[f"{__name__}.record_shop_created"])
    def test_shop_created_steps_run_with_the_preset(self) -> None:
        CALLS.clear()
        response = self.new_shop()
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual([(str(c[0]), c[1]) for c in CALLS], [(response.data["id"], "grocery")])

    def test_platform_shop_types_list_and_update(self) -> None:
        listed = self.platform.get("/api/v1/platform/shop-types")
        self.assertIn("pharmacy", [t["code"] for t in listed.data])
        url = f"/api/v1/platform/shop-types/{self.grocery.id}"
        bad = self.platform.patch(
            url, {"default_settings": {"stock_policy": "never"}}, format="json"
        )
        self.assertEqual(self.error_code(bad), "VALIDATION_ERROR")
        ok = self.platform.patch(
            url,
            {
                "default_settings": {"return_days": 3, "units": ["kg"]},
                "default_modules": {"loyalty": True},
            },
            format="json",
        )
        self.assertEqual(ok.status_code, 200, ok.data)
        self.assertTrue(ok.data["default_modules"]["loyalty"])
        created = self.new_shop(phone="01900000002")
        set_shop_context([created.data["id"]])
        self.assertEqual(Shop.objects.get(id=created.data["id"]).settings["return_days"], 3)
        self.assertIn("shop_type.update", self.audit_actions())

    def test_shop_types_are_for_platform_admins_only(self) -> None:
        response = self.bearer(self.native_token()).get("/api/v1/platform/shop-types")
        self.assertEqual(self.error_code(response), "PERMISSION_DENIED")


@tag("integration")
class TermsTests(ShopAdminTestCase):
    def setUp(self) -> None:
        super().setUp()
        Shop.objects.filter(id=self.shop_a.id).update(terms_version="", terms_accepted_at=None)

    def test_until_accepted_only_the_shop_and_the_terms_work(self) -> None:
        blocked = self.owner.get("/api/v1/branches")
        self.assertEqual(
            (blocked.status_code, self.error_code(blocked)), (403, "TERMS_NOT_ACCEPTED")
        )
        shop = self.owner.get("/api/v1/shop")
        self.assertEqual(shop.status_code, 200)
        self.assertEqual(shop.data["current_terms_version"], settings.CURRENT_TERMS_VERSION)
        me = self.owner.get("/api/v1/auth/me")
        self.assertFalse(me.data["context"]["shop"]["terms_accepted"])

    def test_only_an_owner_accepts_the_current_version(self) -> None:
        body = {"terms_version": settings.CURRENT_TERMS_VERSION}
        cashier = self.cashier().post("/api/v1/shop/terms-acceptance", body, format="json")
        self.assertEqual(self.error_code(cashier), "PERMISSION_DENIED")
        old = self.owner.post(
            "/api/v1/shop/terms-acceptance", {"terms_version": "old"}, format="json"
        )
        self.assertEqual(self.error_code(old), "VALIDATION_ERROR")
        accepted = self.owner.post("/api/v1/shop/terms-acceptance", body, format="json")
        self.assertEqual(accepted.status_code, 204)
        self.assertEqual(self.owner.get("/api/v1/branches").status_code, 200)
        self.assertTrue(self.owner.get("/api/v1/auth/me").data["context"]["shop"]["terms_accepted"])
        self.assertIn("shop.accept_terms", self.actions())

    def test_a_new_version_asks_again(self) -> None:
        Shop.objects.filter(id=self.shop_a.id).update(terms_version=settings.CURRENT_TERMS_VERSION)
        with override_settings(CURRENT_TERMS_VERSION="2027-01"):
            response = self.owner.get("/api/v1/branches")
        self.assertEqual(self.error_code(response), "TERMS_NOT_ACCEPTED")


@tag("integration")
class ShopSettingsTests(ShopAdminTestCase):
    def test_shop_details(self) -> None:
        response = self.owner.patch(
            "/api/v1/shop", {"name": "Shop A Ltd", "bin_number": "001"}, format="json"
        )
        self.assertEqual((response.status_code, response.data["name"]), (200, "Shop A Ltd"))
        refused = self.cashier().patch("/api/v1/shop", {"name": "x"}, format="json")
        self.assertEqual(self.error_code(refused), "PERMISSION_DENIED")
        self.assertEqual(self.cashier().get("/api/v1/shop").status_code, 200)  # any member

    def test_settings_start_from_the_defaults_and_keep_history(self) -> None:
        current = self.owner.get("/api/v1/settings")
        self.assertEqual(current.status_code, 200, current.data)
        self.assertEqual(current.data["return_days"], 7)
        self.assertEqual(current.data["service_charge_percent"], "0.00")
        self.assertEqual(current.data["vat_regime"], "standard")
        self.assertIsNone(current.data["scale_barcode"])
        changed = self.owner.patch(
            "/api/v1/settings",
            {
                "return_days": 10,
                "service_charge_percent": "2.5",
                "scale_barcode": {
                    "prefix": "21",
                    "item_digits": 5,
                    "value_type": "weight",
                    "value_digits": 5,
                },
            },
            format="json",
        )
        self.assertEqual(changed.status_code, 200, changed.data)
        self.assertEqual(changed.data["return_days"], 10)
        self.assertEqual(changed.data["service_charge_percent"], "2.50")
        self.use_shops(self.shop_a)
        keys = set(AppSettingsHistory.objects.values_list("setting_key", flat=True))
        self.assertEqual(keys, {"return_days", "service_charge_percent", "scale_barcode"})
        self.assertEqual(
            Shop.objects.get(id=self.shop_a.id).settings["service_charge_percent"], "2.50"
        )  # a string, never a float (rule 4)
        self.assertIn("settings.update", self.actions())
        self.use_shops(self.shop_b)
        self.assertFalse(AppSettingsHistory.objects.exists())  # other shops see nothing

    def test_invalid_settings(self) -> None:
        for body in (
            {"stock_policy": "never"},
            {"return_days": -1},
            {"vat_regime": "magic"},
            {
                "scale_barcode": {
                    "prefix": "20",
                    "item_digits": 5,
                    "value_type": "weight",
                    "value_digits": 5,
                }
            },
            {
                "scale_barcode": {
                    "prefix": "21",
                    "item_digits": 5,
                    "value_type": "weight",
                    "value_digits": 4,
                }
            },
        ):
            response = self.owner.patch("/api/v1/settings", body, format="json")
            self.assertEqual(self.error_code(response), "VALIDATION_ERROR", body)

    def test_settings_need_the_permission(self) -> None:
        self.assertEqual(
            self.error_code(self.cashier().get("/api/v1/settings")), "PERMISSION_DENIED"
        )

    def test_modules_switch_on_and_off(self) -> None:
        response = self.owner.patch(
            "/api/v1/settings/modules", {"enabled_modules": {"loyalty": True}}, format="json"
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(response.data["loyalty"])
        self.assertFalse(response.data["variants"])
        self.use_shops(self.shop_a)
        self.assertTrue(AppSettingsHistory.objects.filter(setting_key="enabled_modules").exists())
        self.assertTrue(AuditLog.objects.filter(action="settings.modules_update").exists())
        self.assertTrue(Role.objects.exists())
