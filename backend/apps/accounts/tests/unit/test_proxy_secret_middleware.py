import json

from django.http import HttpRequest, HttpResponse
from django.test import RequestFactory, SimpleTestCase, override_settings, tag

from apps.accounts.middleware import ProxySecretMiddleware

SECRET = "test-proxy-secret"


def _ok(request: HttpRequest) -> HttpResponse:
    return HttpResponse("ok")


@tag("unit")
@override_settings(PROXY_SECRET=SECRET, PROXY_SECRET_EXEMPT_PATHS=["/api/v1/health/"])
class ProxySecretMiddlewareTests(SimpleTestCase):
    def setUp(self) -> None:
        self.factory = RequestFactory()
        self.middleware = ProxySecretMiddleware(_ok)

    def call(self, path: str, method: str = "get", **headers: str) -> tuple[HttpResponse, object]:
        request = getattr(self.factory, method)(path, headers=headers)
        return self.middleware(request), request

    def assert_denied(self, response: HttpResponse) -> None:
        self.assertEqual(response.status_code, 403)
        self.assertEqual(json.loads(response.content)["error"]["code"], "PERMISSION_DENIED")

    def test_correct_secret_passes_and_marks_request(self) -> None:
        response, request = self.call("/api/v1/sales/", "post", X_Proxy_Secret=SECRET)
        self.assertEqual(response.status_code, 200)
        self.assertTrue(request.from_proxy)  # type: ignore[attr-defined]

    def test_wrong_secret_is_denied(self) -> None:
        response, _ = self.call("/api/v1/sales/", X_Proxy_Secret="wrong")
        self.assert_denied(response)

    def test_wrong_secret_is_denied_even_with_bearer(self) -> None:
        response, _ = self.call(
            "/api/v1/sales/", X_Proxy_Secret="wrong", Authorization="Bearer abc"
        )
        self.assert_denied(response)

    def test_no_secret_and_no_bearer_is_denied(self) -> None:
        response, _ = self.call("/api/v1/sales/")
        self.assert_denied(response)

    def test_bearer_without_secret_passes_but_is_not_from_proxy(self) -> None:
        response, request = self.call("/api/v1/sales/", Authorization="Bearer abc")
        self.assertEqual(response.status_code, 200)
        self.assertFalse(request.from_proxy)  # type: ignore[attr-defined]

    def test_empty_bearer_is_denied(self) -> None:
        response, _ = self.call("/api/v1/sales/", Authorization="Bearer ")
        self.assert_denied(response)

    def test_other_auth_scheme_is_denied(self) -> None:
        response, _ = self.call("/api/v1/sales/", Authorization="Basic abc")
        self.assert_denied(response)

    @override_settings(PROXY_SECRET="")
    def test_unset_secret_never_matches(self) -> None:
        response, _ = self.call("/api/v1/sales/", X_Proxy_Secret="")
        self.assert_denied(response)

    def test_exempt_path_needs_nothing(self) -> None:
        response, _ = self.call("/api/v1/health/live")
        self.assertEqual(response.status_code, 200)

    def test_non_api_path_is_not_checked(self) -> None:
        response, _ = self.call("/admin/")
        self.assertEqual(response.status_code, 200)
