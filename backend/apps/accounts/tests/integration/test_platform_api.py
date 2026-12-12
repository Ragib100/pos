"""Platform admin (API.md 4.3; D-031, D-043, D-063): shops and user rescue, every access
audited. Through APIClient as the app role, so RLS applies."""

import os
from io import StringIO
from unittest import mock

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import tag
from django.utils import timezone

from apps.accounts.models import AuthSession, Membership, Role, Shop, ShopType, User
from apps.accounts.tests.integration.test_auth_api import PASSWORD, AuthApiTestCase
from apps.audit.models import AuditLog
from apps.core.tenancy import set_shop_context


class PlatformTestCase(AuthApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.admin = User.objects.create_user(
            "01800000000", PASSWORD, full_name="Platform", is_platform_admin=True
        )
        self.platform = self.bearer(self.native_token("01800000000"))
        ShopType.objects.filter(code="grocery").update(
            default_modules={"batch_expiry": True}, default_settings={"return_days": 7}
        )
        self.grocery = ShopType.objects.get(code="grocery")

    def audit_actions(self, shop_id=None) -> list[str]:
        set_shop_context([shop_id] if shop_id else [], platform_admin=True)
        rows = AuditLog.objects.filter(shop_id=shop_id).order_by("created_at", "id")
        return list(rows.values_list("action", flat=True))

    def new_shop(self, **owner: object):
        body = {
            "name": "New Shop",
            "shop_type_id": str(self.grocery.id),
            "first_owner": {
                "phone": "01900000001",
                "full_name": "Nadia",
                "password": PASSWORD,
                **owner,
            },
        }
        return self.platform.post("/api/v1/platform/shops", body, format="json")


@tag("integration")
class PlatformAccessTests(PlatformTestCase):
    def test_only_platform_admins(self) -> None:
        client = self.bearer(self.native_token())
        response = client.get("/api/v1/platform/shops")
        self.assertEqual(
            (response.status_code, self.error_code(response)), (403, "PERMISSION_DENIED")
        )

    def test_platform_sessions_have_the_platform_limits(self) -> None:
        self.assertEqual(AuthSession.objects.filter(user=self.admin).get().client_type, "platform")


@tag("integration")
class PlatformShopTests(PlatformTestCase):
    def test_create_a_shop_with_a_new_owner(self) -> None:
        response = self.new_shop()
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["type"]["code"], "grocery")
        self.assertEqual(response.data["enabled_modules"], {"batch_expiry": True})
        self.assertEqual(response.data["default_language"], "bn")
        self.assertEqual(response.data["owners_count"], 1)
        shop_id = response.data["id"]
        set_shop_context([shop_id])
        roles = {r.name: r for r in Role.objects.filter(shop_id=shop_id)}
        self.assertEqual(set(roles), {"Owner", "Manager", "Cashier", "Stock keeper"})
        self.assertTrue(all(r.is_system for r in roles.values()))
        self.assertTrue(roles["Owner"].is_owner)
        self.assertEqual(roles["Cashier"].max_discount_percent, 0)
        self.assertEqual(roles["Manager"].max_discount_percent, 100)
        member = Membership.objects.get(shop_id=shop_id)
        self.assertTrue(member.all_branches)
        self.assertEqual(member.role_id, roles["Owner"].id)
        settings = Shop.objects.get(id=shop_id).settings
        self.assertEqual(settings["return_days"], 7)  # from the type's default_settings
        self.assertNotIn("units", settings)  # catalog defaults stay with the type
        self.assertEqual(self.audit_actions(shop_id), ["shop.create"])
        login = self.login(self.client, "01900000001")  # the new owner can sign in
        (choice,) = login.data["memberships"]  # the shop is listed; it has no branch yet
        self.assertEqual((choice["shop"]["id"], choice["branches"]), (shop_id, []))

    def test_existing_user_keeps_their_password(self) -> None:
        response = self.new_shop(phone="01700000002", password="ignored-Pass-1")
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(self.login(self.client, "01700000002").status_code, 200)

    def test_invalid_owner_or_type(self) -> None:
        for owner in ({"password": ""}, {"password": "12345678"}, {"full_name": ""}):
            response = self.new_shop(**owner)
            self.assertEqual(self.error_code(response), "VALIDATION_ERROR", owner)
        body = {"name": "X", "shop_type_id": str(self.alice.id), "first_owner": {"phone": "1"}}
        response = self.platform.post("/api/v1/platform/shops", body, format="json")
        self.assertIn("shop_type_id", response.data["error"]["details"])

    def test_list_with_counts_and_filters(self) -> None:
        response = self.platform.get("/api/v1/platform/shops")
        self.assertEqual(response.status_code, 200, response.data)
        shops = {row["id"]: row for row in response.data["results"]}
        a = shops[str(self.shop_a.id)]
        self.assertEqual((a["owners_count"], a["branches_count"]), (1, 2))
        self.assertEqual(a["type"], "grocery")
        Shop.objects.filter(id=self.shop_b.id).update(status="suspended")
        suspended = self.platform.get("/api/v1/platform/shops", {"status": "suspended"})
        self.assertEqual([r["id"] for r in suspended.data["results"]], [str(self.shop_b.id)])
        page = self.platform.get("/api/v1/platform/shops", {"limit": 1})
        self.assertIsNotNone(page.data["next"])
        self.assertIn("platform.shops.list", self.audit_actions())

    def test_get_update_and_not_found(self) -> None:
        url = f"/api/v1/platform/shops/{self.shop_a.id}"
        detail = self.platform.get(url)
        self.assertEqual(detail.data["owners"][0]["full_name"], "Alice")
        updated = self.platform.patch(url, {"name": "Shop A+", "bin_number": "123"}, format="json")
        self.assertEqual((updated.status_code, updated.data["name"]), (200, "Shop A+"))
        self.assertEqual(self.audit_actions(self.shop_a.id), ["platform.shops.get", "shop.update"])
        missing = self.platform.get(f"/api/v1/platform/shops/{self.alice.id}")
        self.assertEqual((missing.status_code, self.error_code(missing)), (404, "NOT_FOUND"))

    def test_suspend_ends_member_sessions_and_reactivate_restores(self) -> None:
        member = self.choose(self.bearer(self.native_token()), self.alice_a, self.a1).data["token"]
        client = self.bearer(member)
        url = f"/api/v1/platform/shops/{self.shop_a.id}"
        refused = self.platform.post(f"{url}/suspend", {}, format="json")
        self.assertEqual(self.error_code(refused), "VALIDATION_ERROR")  # reason required
        suspended = self.platform.post(f"{url}/suspend", {"reason": "unpaid"}, format="json")
        self.assertEqual(suspended.data["status"], "suspended")
        self.assertEqual(client.get("/api/v1/auth/me").status_code, 401)
        self.platform.post(f"{url}/reactivate")
        self.assertEqual(client.get("/api/v1/auth/me").status_code, 200)

    def test_add_an_owner(self) -> None:
        url = f"/api/v1/platform/shops/{self.shop_a.id}/owners"
        response = self.platform.post(url, {"phone": "01700000002"}, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        set_shop_context([self.shop_a.id])
        self.assertTrue(Membership.objects.get(pk=self.bob_a.pk).role.is_owner)
        again = self.platform.post(url, {"phone": "01700000002"}, format="json")
        self.assertEqual(self.error_code(again), "VALIDATION_ERROR")


@tag("integration")
class PlatformUserTests(PlatformTestCase):
    def test_reset_password_gives_a_temporary_password(self) -> None:
        old = self.bearer(self.native_token())
        response = self.platform.post(
            "/api/v1/platform/users/reset-password",
            {"phone": "01700000001", "reason": "called from the shop"},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        temporary = response.data["temporary_password"]
        self.assertEqual(old.get("/api/v1/auth/me").status_code, 401)
        self.assertEqual(self.login(self.client, password=PASSWORD).status_code, 401)
        login = self.login(self.client, password=temporary)
        self.assertTrue(login.data["user"]["must_change_password"])
        self.assertEqual(
            self.error_code(self.client.get("/api/v1/auth/memberships")),
            "AUTH_PASSWORD_CHANGE_REQUIRED",
        )
        self.assertIn("user.reset_password", self.audit_actions())

    def test_unlock_clears_the_lockout(self) -> None:
        User.objects.filter(pk=self.alice.pk).update(
            locked_until=timezone.now() + timezone.timedelta(minutes=15), lockout_count=2
        )
        self.assertEqual(self.error_code(self.login(self.client)), "AUTH_LOCKED")
        response = self.platform.post(
            "/api/v1/platform/users/unlock", {"phone": "01700000001"}, format="json"
        )
        self.assertEqual(response.status_code, 204)
        self.assertEqual(self.login(self.client).status_code, 200)
        self.assertIn("user.unlock", self.audit_actions())

    def test_unknown_phone_is_not_found(self) -> None:
        response = self.platform.post(
            "/api/v1/platform/users/unlock", {"phone": "01999999999"}, format="json"
        )
        self.assertEqual(self.error_code(response), "NOT_FOUND")


@tag("integration")
class CreatePlatformAdminCommandTests(PlatformTestCase):
    def run_command(self, *args: str, password: str = "Strong-Admin-Pass-1") -> str:
        out = StringIO()
        with mock.patch.dict(os.environ, {"PLATFORM_ADMIN_PASSWORD": password}):
            call_command("create_platform_admin", *args, stdout=out)
        return out.getvalue()

    def test_creates_a_new_admin(self) -> None:
        self.assertIn("created", self.run_command("--phone", "01811111111", "--full-name", "Root"))
        user = User.objects.get(phone="01811111111")
        self.assertTrue(user.is_platform_admin)
        self.assertTrue(user.check_password("Strong-Admin-Pass-1"))
        self.assertIn("platform_admin.create", self.audit_actions())

    def test_promotes_an_existing_user_without_touching_the_password(self) -> None:
        self.assertIn("promoted", self.run_command("--phone", "01700000002"))
        bob = User.objects.get(pk=self.bob.pk)
        self.assertTrue(bob.is_platform_admin)
        self.assertTrue(bob.check_password(PASSWORD))

    def test_refuses_a_weak_password(self) -> None:
        with self.assertRaises(CommandError):
            self.run_command("--phone", "01811111112", "--full-name", "Weak", password="12345678")
