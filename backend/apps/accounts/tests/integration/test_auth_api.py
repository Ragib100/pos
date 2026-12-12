"""Auth API (API.md 4.1; D-020, D-031, D-043, D-045, D-063) through APIClient, as the app role."""

from datetime import timedelta
from unittest import mock

from django.conf import settings
from django.core.cache import cache
from django.db import connection
from django.test import override_settings, tag
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import (
    AuthSession,
    Branch,
    Membership,
    MembershipBranch,
    Permission,
    Register,
    Role,
    RolePermission,
    Shop,
    User,
)
from apps.accounts.views import LoginThrottle
from apps.core.testing import TenantTestCase

PASSWORD = "Tk-9!vQz-counter"
SECRET = "test-proxy-secret"
COOKIE = settings.AUTH_SESSION_COOKIE


@override_settings(
    PROXY_SECRET=SECRET,
    PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"],
)
class AuthApiTestCase(TenantTestCase):
    def setUp(self) -> None:
        cache.clear()  # login throttle counters
        self.use_shops(self.shop_a, self.shop_b)
        self.owner_a = Role.objects.create(shop_id=self.shop_a.id, name="Owner", is_owner=True)
        self.cashier_a = Role.objects.create(shop_id=self.shop_a.id, name="Cashier")
        self.owner_b = Role.objects.create(shop_id=self.shop_b.id, name="Owner", is_owner=True)
        sell = Permission.objects.create(code="sale.create", description="Sell")
        RolePermission.objects.create(shop_id=self.shop_a.id, role=self.owner_a, permission=sell)
        self.a1 = Branch.objects.create(shop_id=self.shop_a.id, code="A1", name="Main")
        self.a2 = Branch.objects.create(shop_id=self.shop_a.id, code="A2", name="Second")
        self.b1 = Branch.objects.create(shop_id=self.shop_b.id, code="B1", name="B main")
        self.r1 = Register.objects.create(
            shop_id=self.shop_a.id,
            branch=self.a1,
            code="R1",
            name="Counter 1",
            device_token_hash="1" * 64,
        )
        self.alice = User.objects.create_user("01700000001", PASSWORD, full_name="Alice")
        self.bob = User.objects.create_user("01700000002", PASSWORD, full_name="Bob")
        self.alice_a = Membership.objects.create(
            shop_id=self.shop_a.id, user=self.alice, role=self.owner_a, all_branches=True
        )
        Membership.objects.create(
            shop_id=self.shop_b.id, user=self.alice, role=self.owner_b, all_branches=True
        )
        self.bob_a = Membership.objects.create(
            shop_id=self.shop_a.id, user=self.bob, role=self.cashier_a
        )
        MembershipBranch.objects.create(
            shop_id=self.shop_a.id, membership=self.bob_a, branch=self.a2
        )
        self.client = self.web_client()

    def web_client(self, **kwargs: object) -> APIClient:
        return APIClient(HTTP_X_PROXY_SECRET=SECRET, **kwargs)

    def login(
        self, client: APIClient, phone: str = "01700000001", password: str = PASSWORD, **headers
    ):
        return client.post(
            "/api/v1/auth/login",
            {"identifier": phone, "password": password},
            format="json",
            **headers,
        )

    def native_token(self, phone: str = "01700000001") -> str:
        response = self.login(APIClient(), phone, HTTP_X_CLIENT_TYPE="native")
        self.assertEqual(response.status_code, 200, response.data)
        return response.data["token"]

    def bearer(self, token: str) -> APIClient:
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        return client

    def choose(self, client: APIClient, membership: Membership, branch: Branch, register=None):
        body = {"membership_id": str(membership.id), "branch_id": str(branch.id)}
        if register is not None:
            body["register_id"] = str(register.id)
        return client.post("/api/v1/auth/context", body, format="json")

    def error_code(self, response) -> str:
        return response.data["error"]["code"]


@tag("integration")
class LoginTests(AuthApiTestCase):
    def test_web_login_sets_an_httponly_cookie_and_lists_the_choices(self) -> None:
        response = self.login(self.client)
        self.assertEqual(response.status_code, 200, response.data)
        cookie = response.cookies[COOKIE]
        self.assertTrue(cookie["httponly"])
        self.assertTrue(cookie["secure"])
        self.assertEqual(cookie["samesite"], "Lax")
        self.assertIn("csrftoken", response.cookies)
        self.assertNotIn("token", response.data)
        self.assertTrue(response.data["needs_context"])
        shops = {m["shop"]["id"]: m for m in response.data["memberships"]}
        self.assertEqual(set(shops), {str(self.shop_a.id), str(self.shop_b.id)})
        a = shops[str(self.shop_a.id)]
        self.assertEqual([b["name"] for b in a["branches"]], ["Main", "Second"])
        self.assertEqual([r["name"] for r in a["registers"]], ["Counter 1"])
        session = AuthSession.objects.get(user=self.alice)
        self.assertEqual(session.client_type, "web")
        self.assertIsNone(session.membership_id)
        self.assertNotEqual(session.token_hash, cookie.value)  # only the hash is stored

    def test_login_by_email_ignores_case(self) -> None:
        self.alice.email = "alice@example.com"
        self.alice.save()
        self.assertEqual(self.login(self.client, "ALICE@example.com").status_code, 200)

    def test_native_login_returns_the_token(self) -> None:
        token = self.native_token()
        self.assertEqual(self.bearer(token).get("/api/v1/auth/me").status_code, 200)
        self.assertEqual(AuthSession.objects.get(user=self.alice).client_type, "mobile")

    def test_branch_limits_show_only_allowed_branches(self) -> None:
        memberships = self.login(self.client, "01700000002").data["memberships"]
        self.assertEqual([b["name"] for b in memberships[0]["branches"]], ["Second"])
        self.assertEqual(memberships[0]["registers"], [])

    def test_wrong_password_and_unknown_user_look_the_same(self) -> None:
        wrong = self.login(self.client, password="nope")
        unknown = self.login(self.client, "01999999999")
        self.assertEqual((wrong.status_code, unknown.status_code), (401, 401))
        self.assertEqual(self.error_code(wrong), "AUTH_INVALID_CREDENTIALS")
        self.assertEqual(self.error_code(unknown), "AUTH_INVALID_CREDENTIALS")
        self.assertTrue(wrong.data["error"]["request_id"])
        self.assertEqual(wrong["X-Request-ID"], wrong.data["error"]["request_id"])

    def test_disabled_user_cannot_sign_in(self) -> None:
        User.objects.filter(pk=self.alice.pk).update(status="disabled")
        self.assertEqual(self.login(self.client).status_code, 401)

    def test_five_wrong_passwords_lock_the_account(self) -> None:
        for _ in range(4):
            self.assertEqual(self.login(self.client, password="nope").status_code, 401)
        locked = self.login(self.client, password="nope")
        self.assertEqual((locked.status_code, self.error_code(locked)), (403, "AUTH_LOCKED"))
        self.assertIn("locked_until", locked.data["error"]["details"])
        still = self.login(self.client)  # the right password waits for the lock too
        self.assertEqual(self.error_code(still), "AUTH_LOCKED")
        self.alice.refresh_from_db()
        self.assertEqual(self.alice.lockout_count, 1)
        minutes = (self.alice.locked_until - timezone.now()).total_seconds() / 60
        self.assertAlmostEqual(minutes, 15, delta=1)

    def test_the_next_lockout_doubles_and_success_resets(self) -> None:
        User.objects.filter(pk=self.alice.pk).update(
            lockout_count=1,
            failed_login_count=4,
            locked_until=timezone.now() - timedelta(seconds=1),
        )
        self.login(self.client, password="nope")
        self.alice.refresh_from_db()
        minutes = (self.alice.locked_until - timezone.now()).total_seconds() / 60
        self.assertAlmostEqual(minutes, 30, delta=1)
        User.objects.filter(pk=self.alice.pk).update(locked_until=None)
        self.assertEqual(self.login(self.client).status_code, 200)
        self.alice.refresh_from_db()
        self.assertEqual((self.alice.failed_login_count, self.alice.lockout_count), (0, 0))

    def test_login_is_throttled_per_client_ip(self) -> None:
        with mock.patch.object(LoginThrottle, "THROTTLE_RATES", {"login": "3/minute"}):
            for _ in range(3):
                self.login(self.client, password="nope")
            response = self.login(self.client)
        self.assertEqual((response.status_code, self.error_code(response)), (429, "THROTTLED"))

    def test_other_endpoints_need_the_proxy_secret_or_a_bearer_token(self) -> None:
        response = APIClient().get("/api/v1/auth/me")
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["error"]["code"], "PERMISSION_DENIED")

    def test_a_wrong_proxy_secret_is_refused_even_on_login(self) -> None:
        response = self.login(APIClient(HTTP_X_PROXY_SECRET="wrong"))
        self.assertEqual(response.status_code, 403)


@tag("integration")
class SessionTests(AuthApiTestCase):
    def test_no_session_means_session_ended(self) -> None:
        response = self.client.get("/api/v1/auth/me")
        self.assertEqual(
            (response.status_code, self.error_code(response)), (401, "AUTH_SESSION_ENDED")
        )

    def test_me_before_a_context(self) -> None:
        self.login(self.client)
        response = self.client.get("/api/v1/auth/me")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["user"]["phone"], "01700000001")
        self.assertIsNone(response.data["context"])

    def test_choosing_a_context_rotates_the_token(self) -> None:
        token = self.native_token()
        client = self.bearer(token)
        response = self.choose(client, self.alice_a, self.a1, self.r1)
        self.assertEqual(response.status_code, 200, response.data)
        context = response.data["context"]
        self.assertEqual(context["shop"]["id"], str(self.shop_a.id))
        self.assertEqual(context["shop"]["default_language"], "bn")
        self.assertEqual(context["branch"]["name"], "Main")
        self.assertEqual(context["register"]["name"], "Counter 1")
        self.assertEqual(context["role"]["is_owner"], True)
        self.assertEqual(context["role"]["max_discount_percent"], "0.0000")
        self.assertEqual(context["permissions"], ["sale.create"])
        self.assertIsNone(context["open_shift_id"])
        self.assertEqual(client.get("/api/v1/auth/me").status_code, 401)  # old token is gone
        new = self.bearer(response.data["token"]).get("/api/v1/auth/me")
        self.assertEqual(new.data["context"]["shop"]["name"], "Shop A")
        self.assertEqual(AuthSession.objects.get(user=self.alice).client_type, "terminal")

    def test_web_context_sets_a_new_cookie(self) -> None:
        old = self.login(self.client).cookies[COOKIE].value
        response = self.choose(self.client, self.alice_a, self.a2)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertNotEqual(response.cookies[COOKIE].value, old)
        self.assertNotIn("token", response.data)
        self.assertEqual(
            self.client.get("/api/v1/auth/me").data["context"]["branch"]["name"], "Second"
        )

    def test_cannot_choose_someone_elses_membership(self) -> None:
        response = self.choose(self.bearer(self.native_token("01700000002")), self.alice_a, self.a2)
        self.assertEqual(
            (response.status_code, self.error_code(response)), (403, "PERMISSION_DENIED")
        )

    def test_cannot_choose_a_branch_outside_the_members_limits(self) -> None:
        client = self.bearer(self.native_token("01700000002"))
        self.assertEqual(self.choose(client, self.bob_a, self.a1).status_code, 403)
        self.assertEqual(self.choose(client, self.bob_a, self.a2).status_code, 200)

    def test_cannot_choose_another_shops_branch_or_a_register_elsewhere(self) -> None:
        client = self.bearer(self.native_token())
        self.assertEqual(self.choose(client, self.alice_a, self.b1).status_code, 403)
        self.assertEqual(self.choose(client, self.alice_a, self.a2, self.r1).status_code, 403)

    def test_suspended_membership_or_shop_ends_the_session(self) -> None:
        token = self.choose(self.bearer(self.native_token()), self.alice_a, self.a1).data["token"]
        client = self.bearer(token)
        self.assertEqual(client.get("/api/v1/auth/me").status_code, 200)
        Shop.objects.filter(id=self.shop_a.id).update(status="suspended")
        self.assertEqual(self.error_code(client.get("/api/v1/auth/me")), "AUTH_SESSION_ENDED")
        Shop.objects.filter(id=self.shop_a.id).update(status="active")
        self.use_shops(self.shop_a)
        Membership.objects.filter(pk=self.bob_a.pk).update(role=self.owner_a)  # keep an owner
        Membership.objects.filter(pk=self.alice_a.pk).update(status="removed")
        self.assertEqual(client.get("/api/v1/auth/me").status_code, 401)

    def test_disabled_user_session_ends(self) -> None:
        client = self.bearer(self.native_token())
        User.objects.filter(pk=self.alice.pk).update(status="disabled")
        self.assertEqual(client.get("/api/v1/auth/me").status_code, 401)

    def test_idle_and_expired_sessions_end(self) -> None:
        client = self.bearer(self.native_token())
        AuthSession.objects.update(
            client_type="web", last_seen_at=timezone.now() - timedelta(hours=3)
        )
        self.assertEqual(client.get("/api/v1/auth/me").status_code, 401)
        client = self.bearer(self.native_token())
        AuthSession.objects.filter(
            revoked_at=None, last_seen_at__gt=timezone.now() - timedelta(minutes=5)
        ).update(expires_at=timezone.now())
        self.assertEqual(client.get("/api/v1/auth/me").status_code, 401)

    def test_logout_and_logout_everywhere(self) -> None:
        first, second = self.bearer(self.native_token()), self.bearer(self.native_token())
        self.assertEqual(first.post("/api/v1/auth/logout").status_code, 204)
        self.assertEqual(first.get("/api/v1/auth/me").status_code, 401)
        third = self.bearer(self.native_token())
        self.assertEqual(second.post("/api/v1/auth/logout-all").status_code, 204)
        self.assertEqual(second.get("/api/v1/auth/me").status_code, 401)
        self.assertEqual(third.get("/api/v1/auth/me").status_code, 401)

    def test_cookie_requests_need_the_csrf_token(self) -> None:
        client = self.web_client(enforce_csrf_checks=True)
        response = self.login(client)
        refused = client.post("/api/v1/auth/logout")
        self.assertEqual(
            (refused.status_code, self.error_code(refused)), (403, "PERMISSION_DENIED")
        )
        csrf = response.cookies["csrftoken"].value
        self.assertEqual(client.post("/api/v1/auth/logout", HTTP_X_CSRFTOKEN=csrf).status_code, 204)

    def test_bearer_requests_need_no_csrf_token(self) -> None:
        client = self.bearer(self.native_token())
        client.handler.enforce_csrf_checks = True
        self.assertEqual(client.post("/api/v1/auth/logout").status_code, 204)


@tag("integration")
class PasswordTests(AuthApiTestCase):
    def test_change_password_ends_other_sessions(self) -> None:
        other = self.bearer(self.native_token())
        client = self.bearer(self.native_token())
        body = {"current_password": PASSWORD, "new_password": "Another-Strong-9!"}
        self.assertEqual(
            client.post("/api/v1/auth/change-password", body, format="json").status_code, 204
        )
        self.assertEqual(other.get("/api/v1/auth/me").status_code, 401)
        self.assertEqual(client.get("/api/v1/auth/me").status_code, 200)
        self.assertEqual(self.login(self.client, password="Another-Strong-9!").status_code, 200)

    def test_wrong_current_password_and_weak_new_password(self) -> None:
        client = self.bearer(self.native_token())
        wrong = client.post(
            "/api/v1/auth/change-password",
            {"current_password": "nope", "new_password": "Another-Strong-9!"},
            format="json",
        )
        self.assertEqual(self.error_code(wrong), "AUTH_INVALID_CREDENTIALS")
        weak = client.post(
            "/api/v1/auth/change-password",
            {"current_password": PASSWORD, "new_password": "12345678"},
            format="json",
        )
        self.assertEqual((weak.status_code, self.error_code(weak)), (400, "VALIDATION_ERROR"))
        self.assertIn("new_password", weak.data["error"]["details"])

    def test_temporary_password_allows_only_me_change_and_logout(self) -> None:
        User.objects.filter(pk=self.alice.pk).update(must_change_password=True)
        client = self.bearer(self.native_token())
        self.assertEqual(client.get("/api/v1/auth/me").status_code, 200)
        blocked = client.get("/api/v1/auth/memberships")
        self.assertEqual(
            (blocked.status_code, self.error_code(blocked)), (403, "AUTH_PASSWORD_CHANGE_REQUIRED")
        )
        body = {"current_password": PASSWORD, "new_password": "Another-Strong-9!"}
        self.assertEqual(
            client.post("/api/v1/auth/change-password", body, format="json").status_code, 204
        )
        self.assertEqual(client.get("/api/v1/auth/memberships").status_code, 200)


@tag("integration")
class PreContextLookupTests(AuthApiTestCase):
    """D-031: the lookup function gives one user's memberships, and nothing else gets past RLS."""

    def test_function_returns_only_that_users_memberships(self) -> None:
        self.use_shops()
        with connection.cursor() as cursor:
            cursor.execute("SELECT shop_id FROM auth_user_memberships(%s)", [self.bob.id])
            self.assertEqual([row[0] for row in cursor.fetchall()], [self.shop_a.id])
            cursor.execute("SELECT count(*) FROM memberships")
            self.assertEqual(cursor.fetchone()[0], 0)  # no context, no rows

    def test_app_role_cannot_change_the_function(self) -> None:
        from django.db import DatabaseError, transaction

        with self.assertRaises(DatabaseError), transaction.atomic():
            with connection.cursor() as cursor:
                cursor.execute("DROP FUNCTION auth_user_memberships(uuid)")
