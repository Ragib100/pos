"""Audit log (DATA-DICTIONARY 9.1, D-031): append-only, shop-scoped by RLS, platform rows only for
platform admins. Runs as the app role."""

from datetime import timedelta
from zoneinfo import ZoneInfo

from django.db import DatabaseError, IntegrityError, transaction
from django.test import tag
from django.utils import timezone

from apps.accounts.models import Branch, User
from apps.audit import selectors, services
from apps.audit.models import AuditLog
from apps.core.tenancy import set_shop_context
from apps.core.testing import TenantTestCase


@tag("integration")
class AuditLogTests(TenantTestCase):
    def setUp(self) -> None:
        self.actor = User.objects.create_user("01700000009", full_name="Auditor")
        self.use_shops(self.shop_a, self.shop_b)
        self.branch_a = Branch.objects.create(shop_id=self.shop_a.id, code="A1", name="A")
        self.branch_b = Branch.objects.create(shop_id=self.shop_b.id, code="B1", name="B")

    def write(self, shop_id, action: str = "role.update", **extra: object) -> AuditLog:
        return services.record(
            action, "role", None, actor_user_id=self.actor.id, shop_id=shop_id, **extra
        )

    def test_rows_are_scoped_to_the_shop(self) -> None:
        self.write(self.shop_a.id)
        self.write(self.shop_b.id)
        self.use_shops(self.shop_a)
        self.assertOnlyShops("audit_logs", self.shop_a)
        self.use_shops(self.shop_c)
        self.assertFalse(AuditLog.objects.exists())

    def test_rows_cannot_be_changed_or_deleted(self) -> None:
        row = self.write(self.shop_a.id, old_data={"name": "x"})
        for change in (
            lambda: AuditLog.objects.filter(pk=row.pk).update(action="hidden"),
            lambda: AuditLog.objects.filter(pk=row.pk).delete(),
        ):
            with self.assertRaises(DatabaseError), transaction.atomic():
                change()

    def test_cannot_write_into_another_shop(self) -> None:
        self.use_shops(self.shop_a)
        with self.assertRaises(DatabaseError), transaction.atomic():
            self.write(self.shop_b.id)

    def test_branch_must_be_in_the_same_shop(self) -> None:
        with self.assertRaises(IntegrityError), transaction.atomic():
            self.write(self.shop_a.id, branch_id=self.branch_b.id)

    def test_platform_rows_need_the_platform_admin_context(self) -> None:
        with self.assertRaises(DatabaseError), transaction.atomic():
            self.write(None, "shop_type.update")  # not a platform admin: refused
        set_shop_context([], platform_admin=True)
        self.write(None, "shop_type.update")
        self.assertEqual(AuditLog.objects.filter(shop__isnull=True).count(), 1)
        self.use_shops(self.shop_a)  # a shop context without the flag: hidden
        self.assertFalse(AuditLog.objects.filter(shop__isnull=True).exists())

    def test_filters_and_dates_in_the_shops_time_zone(self) -> None:
        self.write(self.shop_a.id, "role.update", branch_id=self.branch_a.id)
        self.write(self.shop_a.id, "member.update")
        self.use_shops(self.shop_a)
        self.assertEqual(selectors.audit_logs(action="member.update").count(), 1)
        self.assertEqual(selectors.audit_logs(branch_id=self.branch_a.id).count(), 1)
        dhaka_today = timezone.now().astimezone(ZoneInfo("Asia/Dhaka")).date()
        self.assertEqual(selectors.audit_logs(date_from=dhaka_today, tz="Asia/Dhaka").count(), 2)
        yesterday = dhaka_today - timedelta(days=1)
        self.assertEqual(selectors.audit_logs(date_to=yesterday, tz="Asia/Dhaka").count(), 0)
