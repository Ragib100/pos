from datetime import timedelta

from django.test import RequestFactory, SimpleTestCase, override_settings, tag
from django.utils import timezone
from rest_framework import exceptions

from apps.accounts.middleware import client_ip
from apps.accounts.models import AuthSession
from apps.accounts.services import _lock_minutes, hash_token, new_token, session_is_live
from apps.core.errors import ApiError, exception_handler


@tag("unit")
class TokenTests(SimpleTestCase):
    def test_tokens_are_long_random_and_only_the_hash_is_kept(self) -> None:
        a, b = new_token(), new_token()
        self.assertNotEqual(a, b)
        self.assertGreaterEqual(len(a), 40)
        self.assertEqual(hash_token(a), hash_token(a))
        self.assertEqual(len(hash_token(a)), 64)
        self.assertNotIn(a, hash_token(a))


@tag("unit")
@override_settings(LOGIN_LOCK_MINUTES=15, LOGIN_LOCK_MAX_MINUTES=24 * 60)
class LockoutTests(SimpleTestCase):
    def test_lock_doubles_each_time_up_to_a_day(self) -> None:
        self.assertEqual([_lock_minutes(n) for n in range(4)], [15, 30, 60, 120])
        self.assertEqual(_lock_minutes(10), 24 * 60)


@tag("unit")
class SessionLiveTests(SimpleTestCase):
    def _session(self, client_type: str, **times: object) -> AuthSession:
        now = timezone.now()
        fields = {"last_seen_at": now, "expires_at": now + timedelta(hours=1), **times}
        return AuthSession(client_type=client_type, **fields)

    def test_live_session(self) -> None:
        self.assertTrue(session_is_live(self._session("web")))

    def test_revoked_or_expired(self) -> None:
        now = timezone.now()
        self.assertFalse(session_is_live(self._session("web", revoked_at=now)))
        self.assertFalse(session_is_live(self._session("web", expires_at=now)))

    def test_idle_limits_per_client_type(self) -> None:
        old = timezone.now() - timedelta(hours=3)
        self.assertFalse(session_is_live(self._session("web", last_seen_at=old)))  # 2 h idle
        self.assertTrue(session_is_live(self._session("terminal", last_seen_at=old)))  # none
        half_hour = timezone.now() - timedelta(minutes=31)
        self.assertFalse(session_is_live(self._session("platform", last_seen_at=half_hour)))


@tag("unit")
class ClientIpTests(SimpleTestCase):
    def _request(self, forwarded: str | None, from_proxy: bool):
        headers = {"HTTP_X_FORWARDED_FOR": forwarded} if forwarded else {}
        request = RequestFactory().get("/", REMOTE_ADDR="10.0.0.9", **headers)
        request.from_proxy = from_proxy
        return request

    def test_proxy_requests_use_the_first_forwarded_address(self) -> None:
        self.assertEqual(client_ip(self._request("1.1.1.1, 2.2.2.2", True)), "1.1.1.1")

    def test_direct_requests_use_the_address_render_added(self) -> None:
        self.assertEqual(client_ip(self._request("6.6.6.6, 3.3.3.3", False)), "3.3.3.3")

    def test_without_the_header_the_socket_address(self) -> None:
        self.assertEqual(client_ip(self._request(None, False)), "10.0.0.9")


@tag("unit")
class ErrorEnvelopeTests(SimpleTestCase):
    def _context(self) -> dict:
        request = RequestFactory().get("/")
        request.request_id = "req-1"
        return {"request": request, "view": None}

    def test_api_error(self) -> None:
        response = exception_handler(
            ApiError("LAST_OWNER", "Keep one owner.", 409), self._context()
        )
        self.assertEqual(response.status_code, 409)
        self.assertEqual(
            response.data,
            {
                "error": {
                    "code": "LAST_OWNER",
                    "message": "Keep one owner.",
                    "details": {},
                    "request_id": "req-1",
                }
            },
        )

    def test_validation_error_lists_fields(self) -> None:
        exc = exceptions.ValidationError({"phone": ["Required."]})
        body = exception_handler(exc, self._context()).data["error"]
        self.assertEqual(body["code"], "VALIDATION_ERROR")
        self.assertEqual(body["details"], {"phone": ["Required."]})

    def test_throttled_says_when_to_retry(self) -> None:
        body = exception_handler(exceptions.Throttled(wait=12), self._context()).data["error"]
        self.assertEqual(
            (body["code"], body["details"]), ("THROTTLED", {"retry_after_seconds": 12})
        )
