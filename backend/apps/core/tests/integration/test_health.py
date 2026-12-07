from unittest import mock

from django.db import DatabaseError
from django.test import TestCase, tag
from rest_framework.test import APIClient


@tag("integration")
class HealthTests(TestCase):
    """Public: no session and no proxy secret (the uptime monitor calls them directly)."""

    def setUp(self) -> None:
        self.client = APIClient()

    def test_live(self) -> None:
        response = self.client.get("/api/v1/health/live")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok"})

    def test_ready_with_database(self) -> None:
        response = self.client.get("/api/v1/health/ready")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok", "database": "ok"})

    def test_ready_without_database_is_503(self) -> None:
        with mock.patch("apps.core.views.connection.cursor", side_effect=DatabaseError):
            response = self.client.get("/api/v1/health/ready")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json(), {"status": "error", "database": "error"})


@tag("integration")
class ApiDefaultsTests(TestCase):
    def test_other_api_paths_still_need_the_proxy_secret_or_a_bearer_token(self) -> None:
        response = APIClient().get("/api/v1/anything")
        self.assertEqual(response.status_code, 403)
