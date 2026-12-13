"""A job through the real broker (B1-12, D-095): Django puts the shift-difference alert on Redis,
a Celery worker takes it off and writes the notification with the shop context set. The other
tests run tasks inline (eager), which skips Redis, message serialization and the worker.

Needs Redis at REDIS_URL. Without it the test is skipped, unless REQUIRE_REDIS is set (CI sets
it, so CI cannot skip it silently)."""

import os
import time
from decimal import Decimal
from uuid import uuid4

import redis
from django.conf import settings
from django.test import TransactionTestCase, tag
from django.utils import timezone

from apps.accounts.models import (
    Branch,
    Membership,
    Notification,
    Register,
    Role,
    Shift,
    User,
)
from apps.accounts.tasks import shift_difference_alert
from apps.core.tenancy import shop_context
from apps.core.testing import SHOP_A, create_test_shops
from config.celery import app

D = Decimal


def _redis_up() -> bool:
    try:
        return bool(redis.Redis.from_url(settings.CELERY_BROKER_URL, socket_timeout=1).ping())
    except redis.RedisError:
        return False


@tag("integration", "broker")
class CeleryBrokerTests(TransactionTestCase):
    @classmethod
    def setUpClass(cls) -> None:
        super().setUpClass()
        if not _redis_up():
            if os.environ.get("REQUIRE_REDIS", "").lower() in ("1", "true", "yes"):
                raise RuntimeError(f"Redis is not reachable at {settings.CELERY_BROKER_URL}")
            cls._skip = True
        else:
            cls._skip = False

    def setUp(self) -> None:
        if self._skip:
            self.skipTest("Redis is not running (make up starts it)")
        create_test_shops()
        with shop_context([SHOP_A.id]):
            branch = Branch.objects.create(shop_id=SHOP_A.id, code="A1", name="Main")
            owner = Role.objects.create(shop_id=SHOP_A.id, name="Owner", is_owner=True)
            self.owner = User.objects.create_user("01700000401", full_name="Owner")
            Membership.objects.create(
                shop_id=SHOP_A.id, user=self.owner, role=owner, all_branches=True
            )
            cashier = User.objects.create_user("01700000402", full_name="Cashier")
            membership = Membership.objects.create(
                shop_id=SHOP_A.id, user=cashier, role=owner, all_branches=True
            )
            register = Register.objects.create(
                shop_id=SHOP_A.id,
                branch=branch,
                code="R1",
                name="Counter 1",
                device_token_hash="4" * 64,
            )
            self.shift = Shift.objects.create(
                shop_id=SHOP_A.id,
                branch=branch,
                register=register,
                user=cashier,
                membership=membership,
                client_request_id=str(uuid4()),
                status="closed",
                opening_cash=D("500"),
                expected_cash=D("1000"),
                counted_cash=D("950"),
                cash_difference=D("-50"),
                closed_at=timezone.now(),
            )

    def test_an_alert_goes_through_redis_to_a_worker(self) -> None:
        from celery.contrib.testing.worker import start_worker

        eager = app.conf.task_always_eager
        app.conf.task_always_eager = False
        try:
            # Its own queue, so a developer's `make worker` on the same Redis cannot take the job.
            queue = f"test-{uuid4()}"
            with start_worker(
                app, pool="solo", perform_ping_check=False, shutdown_timeout=10, queues=[queue]
            ):
                shift_difference_alert.apply_async(
                    args=(str(SHOP_A.id), str(self.shift.id)), queue=queue
                )
                deadline = time.monotonic() + 15
                alerts = 0
                while time.monotonic() < deadline:
                    with shop_context([SHOP_A.id]):
                        alerts = Notification.objects.filter(entity_id=self.shift.id).count()
                    if alerts:
                        break
                    time.sleep(0.2)
        finally:
            app.conf.task_always_eager = eager
        self.assertEqual(alerts, 2)  # both members are owners of the shift's shop
        with shop_context([SHOP_A.id]):
            users = set(Notification.objects.values_list("user_id", flat=True))
        self.assertIn(self.owner.id, users)
