from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.test import TestCase, tag

from apps.accounts.models import User


@tag("integration")
class UserModelTests(TestCase):
    """The custom user model (users, a global table) works as the limited app role."""

    def test_is_the_auth_user_model(self) -> None:
        self.assertIs(get_user_model(), User)

    def test_create_user_hashes_the_password_and_uses_uuid7(self) -> None:
        user = User.objects.create_user("01711000000", "s3cret-pass", full_name="Karim")
        self.assertEqual(user.id.version, 7)
        self.assertNotEqual(user.password, "s3cret-pass")
        self.assertTrue(user.check_password("s3cret-pass"))
        self.assertTrue(user.is_active)
        self.assertFalse(user.is_platform_admin)

    def test_password_column_is_password_hash(self) -> None:
        self.assertEqual(User._meta.get_field("password").column, "password_hash")
        self.assertEqual(User._meta.db_table, "users")

    def test_disabled_user_is_not_active(self) -> None:
        user = User.objects.create_user(
            "01711000001", "x-pass-123", full_name="Rahim", status=User.Status.DISABLED
        )
        self.assertFalse(user.is_active)

    def test_phone_is_unique(self) -> None:
        User.objects.create_user("01711000002", "x-pass-123", full_name="A")
        with self.assertRaises(IntegrityError), transaction.atomic():
            User.objects.create_user("01711000002", "x-pass-123", full_name="B")

    def test_email_is_optional_but_unique_ignoring_case(self) -> None:
        User.objects.create_user("01711000003", "x-pass-123", full_name="A")
        User.objects.create_user("01711000004", "x-pass-123", full_name="B")  # two without email
        User.objects.create_user("01711000005", "x-pass-123", full_name="C", email="a@x.com")
        with self.assertRaises(IntegrityError), transaction.atomic():
            User.objects.create_user("01711000006", "x-pass-123", full_name="D", email="A@X.COM")

    def test_create_superuser_makes_a_platform_admin(self) -> None:
        admin = User.objects.create_superuser("01711000007", "x-pass-123", full_name="Admin")
        self.assertTrue(admin.is_platform_admin)
