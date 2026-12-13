"""Background jobs of the customers app (B1-12, FR-C-05, FR-N-01, D-095)."""

from datetime import timedelta
from uuid import UUID

from celery import shared_task
from django.utils import timezone

from apps.accounts.selectors import (
    alert_recipients,
    recently_alerted,
    shop_setting,
    shop_timezone,
    shop_today,
)
from apps.accounts.services import notify
from apps.core.tasks import for_each_shop
from apps.customers.selectors import dues

REPEAT_DAYS = 7  # an overdue customer is reminded at most once a week


def alert_overdue_dues(shop_id: UUID) -> int:
    """Alert the people who see customers about each due older than the shop's
    `due_alert_days`. Needs the shop in the context. Returns how many alerts were written."""
    days = int(shop_setting(shop_id, "due_alert_days"))
    since = timezone.now() - timedelta(days=REPEAT_DAYS)
    recipients = alert_recipients("customer.view")
    written = 0
    for due in dues(shop_today(shop_id), shop_timezone(shop_id), overdue_days=days):
        customer = due.customer
        if not recipients or recently_alerted("due_overdue", customer.id, since):
            continue
        written += notify(
            shop_id,
            recipients,
            "due_overdue",
            f"{customer.name} owes {due.due_balance}",
            f"Unpaid since {due.oldest_due_date} ({due.days_overdue} days).",
            entity_type="customer",
            entity_id=customer.id,
        )
    return written


@shared_task
def due_overdue_alerts() -> int:
    """Daily, for every active shop."""
    return sum(n or 0 for n in for_each_shop(alert_overdue_dues).values())
