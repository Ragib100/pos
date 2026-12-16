"""Background jobs of the inventory app (B2-12, FR-I-02, FR-I-03, FR-N-01, D-106)."""

from datetime import timedelta
from uuid import UUID

from celery import shared_task
from django.utils import timezone

from apps.accounts.selectors import (
    active_branch_ids,
    alert_recipients,
    recently_alerted,
    shop_setting,
    shop_today,
)
from apps.accounts.services import notify
from apps.catalog.selectors import variant_summaries
from apps.core.tasks import for_each_shop
from apps.inventory.selectors import expiring, low_stock_variant_ids, on_hand_by_variant

REPEAT_DAYS = 7  # the same stock is alerted about at most once a week per branch


def _label(summary: dict[str, object] | None) -> str:
    if summary is None:
        return "A product"
    name = str(summary["product_name"])
    variant = str(summary["name"] or "")
    return f"{name} {variant}".strip() if variant and variant != name else name


def alert_low_stock(shop_id: UUID) -> int:
    """Alert the people who see stock at a branch about each variant at or below its minimum
    there. Needs the shop in the context. Returns how many alerts were written."""
    since = timezone.now() - timedelta(days=REPEAT_DAYS)
    written = 0
    for branch_id in active_branch_ids():
        low = low_stock_variant_ids(branch_id)
        recipients = alert_recipients("stock.view", branch_id)
        if not low or not recipients:
            continue
        names = variant_summaries(low)
        on_hand = on_hand_by_variant(branch_id, low)
        for variant_id in low:
            if recently_alerted("low_stock", variant_id, since, branch_id=branch_id):
                continue
            written += notify(
                shop_id,
                recipients,
                "low_stock",
                f"{_label(names.get(variant_id))} is low",
                f"{on_hand.get(variant_id, 0)} left, at or below its minimum.",
                branch_id=branch_id,
                entity_type="variant",
                entity_id=variant_id,
            )
    return written


def alert_expiring(shop_id: UUID) -> int:
    """Alert the people who see stock at a branch about each batch there that expires within the
    shop's `expiry_warning_days`, or has expired with stock left. Needs the shop in the context.
    Returns how many alerts were written."""
    days = int(shop_setting(shop_id, "expiry_warning_days"))
    today = shop_today(shop_id)
    since = timezone.now() - timedelta(days=REPEAT_DAYS)
    written = 0
    for branch_id in active_branch_ids():
        rows = expiring([branch_id], today, days)
        recipients = alert_recipients("stock.view", branch_id)
        if not rows or not recipients:
            continue
        names = variant_summaries(list({r["variant_id"] for r in rows}))
        for r in rows:
            if recently_alerted("expiry", r["batch_id"], since, branch_id=branch_id):
                continue
            left = r["days_to_expiry"]
            when = (
                f"expired on {r['expiry_date']}"
                if left < 0
                else f"expires on {r['expiry_date']} ({left} days)"
            )
            written += notify(
                shop_id,
                recipients,
                "expiry",
                f"{_label(names.get(r['variant_id']))} batch {r['batch_no']} {when}",
                f"{r['quantity']} in stock.",
                branch_id=branch_id,
                entity_type="stock_batch",
                entity_id=r["batch_id"],
            )
    return written


@shared_task
def low_stock_alerts() -> int:
    """Daily, for every active shop."""
    return sum(n or 0 for n in for_each_shop(alert_low_stock).values())


@shared_task
def expiry_alerts() -> int:
    """Daily, for every active shop."""
    return sum(n or 0 for n in for_each_shop(alert_expiring).values())
