"""Alerts, background jobs and session clean-up (B1-12; FR-N-01, D-035, D-054, D-095)."""

from datetime import timedelta
from decimal import Decimal
from unittest.mock import patch
from uuid import uuid4

from django.test import tag
from django.utils import timezone

from apps.accounts import selectors, services
from apps.accounts.models import (
    AuthSession,
    BackgroundJob,
    Branch,
    Membership,
    MembershipBranch,
    Notification,
    Permission,
    Register,
    Role,
    RolePermission,
    Shift,
    Shop,
    User,
)
from apps.core.testing import TenantTestCase

D = Decimal


class AlertTestCase(TenantTestCase):
    def setUp(self) -> None:
        self.use_shops(self.shop_a)
        shop = self.shop_a.id
        self.main = Branch.objects.create(shop_id=shop, code="A1", name="Main")
        self.second = Branch.objects.create(shop_id=shop, code="A2", name="Second")
        owner_role = Role.objects.create(shop_id=shop, name="Owner", is_owner=True)
        self.manager_role = Role.objects.create(shop_id=shop, name="Manager")
        self.cashier_role = Role.objects.create(shop_id=shop, name="Cashier")
        for code in ("notification.view", "shift.view_all", "customer.view"):
            self.grant(self.manager_role, code)
        self.grant(self.cashier_role, "notification.view")
        self.owner = self.member("01700000001", owner_role)
        self.manager = self.member("01700000002", self.manager_role, branch=self.second)
        self.cashier = self.member("01700000003", self.cashier_role, branch=self.main)

    def grant(self, role: Role, code: str) -> None:
        RolePermission.objects.create(
            shop_id=self.shop_a.id, role=role, permission=Permission.objects.get(code=code)
        )

    def member(self, phone: str, role: Role, branch: Branch | None = None) -> User:
        user = User.objects.create_user(phone, "x", full_name=phone)
        membership = Membership.objects.create(
            shop_id=self.shop_a.id, user=user, role=role, all_branches=branch is None
        )
        if branch is not None:
            MembershipBranch.objects.create(
                shop_id=self.shop_a.id, membership=membership, branch=branch
            )
        return user

    def closed_shift(self, difference: str) -> Shift:
        register = Register.objects.create(
            shop_id=self.shop_a.id,
            branch=self.main,
            code="R1",
            name="Counter 1",
            device_token_hash="1" * 64,
        )
        return Shift.objects.create(
            shop_id=self.shop_a.id,
            branch=self.main,
            register=register,
            user=self.cashier,
            membership=Membership.objects.get(user=self.cashier),
            client_request_id=str(uuid4()),
            status="closed",
            opening_cash=D("500"),
            expected_cash=D("1000"),
            counted_cash=D("1000") + D(difference),
            cash_difference=D(difference),
            closed_at=timezone.now(),
        )


@tag("unit")
class RecipientTests(AlertTestCase):
    def test_owners_and_holders_of_both_codes(self) -> None:
        everyone = set(selectors.alert_recipients("shift.view_all"))
        self.assertEqual(everyone, {self.owner.id, self.manager.id})
        in_main = set(selectors.alert_recipients("shift.view_all", self.main.id))
        self.assertEqual(in_main, {self.owner.id})  # the manager works in A2 only

    def test_notify_once_per_user(self) -> None:
        n = services.notify(self.shop_a.id, [self.owner.id, self.owner.id], "system", "Hello")
        self.assertEqual((n, Notification.objects.count()), (1, 1))


@tag("unit")
class ShiftDifferenceTests(AlertTestCase):
    def test_alert_over_the_limit_only(self) -> None:
        shift = self.closed_shift("-50.00")
        self.assertEqual(services.shift_difference_alert(shift.id), 1)  # the owner (branch A1)
        alert = Notification.objects.get()
        self.assertEqual((alert.notification_type, alert.entity_id), ("shift_difference", shift.id))
        self.assertIn("short by 50.00", alert.title)
        Shop.objects.filter(id=self.shop_a.id).update(settings={"cash_difference_alert": "100.00"})
        self.assertEqual(services.shift_difference_alert(shift.id), 0)

    def test_closing_a_shift_queues_the_alert(self) -> None:
        register = Register.objects.create(
            shop_id=self.shop_a.id,
            branch=self.main,
            code="R9",
            name="Counter 9",
            device_token_hash="9" * 64,
        )
        membership = Membership.objects.get(user=self.cashier)
        actor = services.Actor(self.cashier, membership, self.main.id)
        with self.captureOnCommitCallbacks(execute=True):
            shift, _ = services.open_shift(actor, register.id, "s1", D("500"))
        with self.captureOnCommitCallbacks(execute=True):
            services.close_shift(actor, shift, D("480.00"))
        self.assertEqual(Notification.objects.filter(entity_id=shift.id).count(), 1)

    def test_a_queue_failure_keeps_the_close(self) -> None:
        with (
            self.assertLogs("apps.accounts.services", "ERROR"),
            patch("apps.accounts.tasks.shift_difference_alert.delay", side_effect=OSError),
        ):
            services._queue_shift_alert(self.shop_a.id, uuid4())  # logs, does not raise


@tag("unit")
class JobAndSessionTests(AlertTestCase):
    def test_job_lifecycle(self) -> None:
        job = services.create_job(self.shop_a.id, self.owner.id, "shop_export", {"what": "all"})
        services.job_progress(job.id, 140)
        job.refresh_from_db()
        self.assertEqual((job.status, job.progress), ("running", 100))
        services.finish_job(job.id, f"{self.shop_a.id}/exports/x.zip")
        job.refresh_from_db()
        self.assertEqual((job.status, job.progress), ("done", 100))
        failed = services.create_job(self.shop_a.id, self.owner.id, "product_import", {})
        services.fail_job(failed.id, [{"row": 3, "message": "Bad SKU"}])
        self.assertEqual(BackgroundJob.objects.get(id=failed.id).status, "failed")

    def test_sessions_ended_90_days_ago_are_purged(self) -> None:
        now = timezone.now()

        def session(expires, revoked=None):
            return AuthSession.objects.create(
                user=self.owner,
                token_hash=uuid4().hex + uuid4().hex,
                client_type="web",
                last_seen_at=now,
                expires_at=expires,
                revoked_at=revoked,
            )

        old = session(now - timedelta(days=91))
        revoked = session(now + timedelta(days=1), revoked=now - timedelta(days=95))
        recent = session(now - timedelta(days=10))
        live = session(now + timedelta(hours=8))
        self.assertEqual(services.purge_old_sessions(), 2)
        left = set(AuthSession.objects.values_list("id", flat=True))
        self.assertEqual(left, {recent.id, live.id})
        self.assertNotIn(old.id, left)
        self.assertNotIn(revoked.id, left)
