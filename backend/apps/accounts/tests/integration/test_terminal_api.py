"""Terminal login (API.md 4.1; D-031, D-033, D-043): device check, PIN screen, PIN login, screen
lock and setting a PIN. Through APIClient as the app role, so RLS applies."""

from django.contrib.auth.hashers import make_password
from django.test import tag
from rest_framework.test import APIClient

from apps.accounts import services
from apps.accounts.models import AuthSession, Membership, MembershipBranch, Register
from apps.accounts.tests.integration.test_auth_api import COOKIE, PASSWORD, AuthApiTestCase


class TerminalTestCase(AuthApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.device = services.rotate_device_code(self.r1)
        Membership.objects.filter(pk=self.alice_a.pk).update(pin_hash=make_password("1234"))

    def terminal(self, device: str | None = None, **kwargs: object) -> APIClient:
        """A terminal calling the API directly (native), with its device code."""
        return APIClient(HTTP_X_DEVICE_ID=device or self.device, **kwargs)

    def pin_login(self, client: APIClient, user, pin: str = "1234", **headers):
        return client.post(
            "/api/v1/auth/pin-login",
            {"user_id": str(user.id), "pin": pin},
            format="json",
            **headers,
        )


@tag("integration")
class DeviceTests(TerminalTestCase):
    def test_device_check_names_the_register_branch_and_shop(self) -> None:
        response = self.terminal().post("/api/v1/auth/device/check")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["register"]["name"], "Counter 1")
        self.assertEqual(response.data["branch"]["name"], "Main")
        self.assertEqual(response.data["shop"]["id"], str(self.shop_a.id))

    def test_unknown_missing_or_inactive_device_is_not_found(self) -> None:
        for client in (self.terminal("not-a-device"), APIClient()):
            response = client.post("/api/v1/auth/device/check")
            self.assertEqual((response.status_code, self.error_code(response)), (404, "NOT_FOUND"))
        Register.objects.filter(pk=self.r1.pk).update(status="inactive")
        self.assertEqual(self.terminal().post("/api/v1/auth/device/check").status_code, 404)

    def test_rotating_the_code_retires_the_old_one(self) -> None:
        new = services.rotate_device_code(self.r1)
        self.assertEqual(self.terminal().post("/api/v1/auth/device/check").status_code, 404)
        self.assertEqual(self.terminal(new).post("/api/v1/auth/device/check").status_code, 200)
        self.r1.refresh_from_db()
        self.assertNotIn(new, self.r1.device_token_hash)  # only the hash is stored


@tag("integration")
class TerminalStaffTests(TerminalTestCase):
    def staff(self) -> list[str]:
        response = self.terminal().get("/api/v1/auth/terminal/staff")
        self.assertEqual(response.status_code, 200, response.data)
        return [row["full_name"] for row in response.data]

    def test_lists_members_of_the_branch_who_have_a_pin(self) -> None:
        self.assertEqual(self.staff(), ["Alice"])  # Bob has no PIN and only branch A2
        Membership.objects.filter(pk=self.bob_a.pk).update(pin_hash=make_password("5678"))
        self.assertEqual(self.staff(), ["Alice"])  # still not allowed at branch A1
        MembershipBranch.objects.create(
            shop_id=self.shop_a.id, membership=self.bob_a, branch=self.a1
        )
        self.assertEqual(self.staff(), ["Alice", "Bob"])

    def test_suspended_members_are_not_listed(self) -> None:
        Membership.objects.filter(pk=self.bob_a.pk).update(
            pin_hash=make_password("5678"), all_branches=True, status="suspended"
        )
        self.assertEqual(self.staff(), ["Alice"])


@tag("integration")
class PinLoginTests(TerminalTestCase):
    def test_pin_login_sets_the_devices_context(self) -> None:
        response = self.pin_login(self.terminal(), self.alice, HTTP_X_CLIENT_TYPE="native")
        self.assertEqual(response.status_code, 200, response.data)
        context = response.data["context"]
        self.assertEqual(context["register"]["name"], "Counter 1")
        self.assertEqual(context["branch"]["name"], "Main")
        self.assertEqual(context["shop"]["id"], str(self.shop_a.id))
        session = AuthSession.objects.get(user=self.alice)
        self.assertEqual((session.client_type, session.register_id), ("terminal", self.r1.id))
        me = self.bearer(response.data["token"]).get("/api/v1/auth/me")
        self.assertEqual(me.data["context"]["register"]["name"], "Counter 1")

    def test_web_terminal_gets_a_cookie(self) -> None:
        client = self.web_client(HTTP_X_DEVICE_ID=self.device)
        response = self.pin_login(client, self.alice)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertIn(COOKIE, response.cookies)
        self.assertNotIn("token", response.data)

    def test_wrong_pin_and_non_member_look_the_same(self) -> None:
        wrong = self.pin_login(self.terminal(), self.alice, "9999")
        stranger = self.pin_login(self.terminal(), self.bob)  # no PIN, other branch
        for response in (wrong, stranger):
            self.assertEqual(
                (response.status_code, self.error_code(response)), (401, "AUTH_INVALID_CREDENTIALS")
            )

    def test_five_wrong_pins_lock_the_pin(self) -> None:
        for _ in range(4):
            self.assertEqual(self.pin_login(self.terminal(), self.alice, "9999").status_code, 401)
        locked = self.pin_login(self.terminal(), self.alice, "9999")
        self.assertEqual((locked.status_code, self.error_code(locked)), (403, "AUTH_LOCKED"))
        still = self.pin_login(self.terminal(), self.alice)  # the right PIN waits too
        self.assertEqual(self.error_code(still), "AUTH_LOCKED")
        self.use_shops(self.shop_a)
        self.alice_a.refresh_from_db()
        self.assertIsNotNone(self.alice_a.pin_locked_until)
        self.assertEqual(self.alice_a.failed_pin_count, 0)

    def test_a_member_of_another_shop_cannot_use_this_terminal(self) -> None:
        self.use_shops(self.shop_b)
        Membership.objects.filter(shop_id=self.shop_b.id, user=self.alice).update(
            pin_hash=make_password("4321")
        )
        self.assertEqual(self.pin_login(self.terminal(), self.alice, "4321").status_code, 401)

    def test_unknown_device_is_not_found(self) -> None:
        response = self.pin_login(self.terminal("not-a-device"), self.alice)
        self.assertEqual(response.status_code, 404)


@tag("integration")
class ScreenLockAndSetPinTests(TerminalTestCase):
    def signed_in(self) -> APIClient:
        token = self.pin_login(self.terminal(), self.alice, HTTP_X_CLIENT_TYPE="native").data[
            "token"
        ]
        return self.bearer(token)

    def test_verify_pin_counts_wrong_pins(self) -> None:
        client = self.signed_in()
        self.assertEqual(client.post("/api/v1/auth/verify-pin", {"pin": "1234"}).status_code, 204)
        for _ in range(4):
            self.assertEqual(
                client.post("/api/v1/auth/verify-pin", {"pin": "0000"}).status_code, 401
            )
        locked = client.post("/api/v1/auth/verify-pin", {"pin": "0000"})
        self.assertEqual(self.error_code(locked), "AUTH_LOCKED")

    def test_verify_pin_needs_a_context(self) -> None:
        client = self.bearer(self.native_token())
        response = client.post("/api/v1/auth/verify-pin", {"pin": "1234"})
        self.assertEqual(self.error_code(response), "AUTH_CONTEXT_REQUIRED")

    def test_set_pin_needs_the_password_and_4_to_6_digits(self) -> None:
        client = self.signed_in()
        wrong = client.put(
            "/api/v1/auth/pin", {"current_password": "nope", "pin": "2468"}, format="json"
        )
        self.assertEqual(self.error_code(wrong), "AUTH_INVALID_CREDENTIALS")
        for bad in ("12", "12ab", "1234567"):
            response = client.put(
                "/api/v1/auth/pin", {"current_password": PASSWORD, "pin": bad}, format="json"
            )
            self.assertEqual(self.error_code(response), "VALIDATION_ERROR", bad)
        ok = client.put(
            "/api/v1/auth/pin", {"current_password": PASSWORD, "pin": "246813"}, format="json"
        )
        self.assertEqual(ok.status_code, 204)
        self.assertEqual(self.pin_login(self.terminal(), self.alice, "246813").status_code, 200)
        self.assertEqual(self.pin_login(self.terminal(), self.alice, "1234").status_code, 401)
