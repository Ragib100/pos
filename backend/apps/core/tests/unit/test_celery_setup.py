"""The Celery set-up (B1-12, D-095): every task in the daily schedule exists, under the name the
schedule uses. A renamed or misspelled task would otherwise fail only in production."""

from django.conf import settings
from django.test import SimpleTestCase, tag

from config.celery import app


@tag("unit")
class CelerySetupTests(SimpleTestCase):
    def test_scheduled_tasks_are_registered(self) -> None:
        app.loader.import_default_modules()  # what the worker does at start (autodiscovery)
        for name, entry in settings.CELERY_BEAT_SCHEDULE.items():
            with self.subTest(schedule=name):
                self.assertIn(entry["task"], app.tasks)

    def test_alert_tasks_are_registered(self) -> None:
        app.loader.import_default_modules()
        for task in (
            "apps.accounts.tasks.shift_difference_alert",
            "apps.accounts.tasks.purge_old_sessions",
            "apps.customers.tasks.due_overdue_alerts",
            "apps.inventory.tasks.low_stock_alerts",
            "apps.inventory.tasks.expiry_alerts",
        ):
            self.assertIn(task, app.tasks)
