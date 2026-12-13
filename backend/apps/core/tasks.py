"""Helpers for Celery tasks (B1-12). A task runs outside any request, so it sets the shop context
itself (CLAUDE.md): `for_each_shop` runs a function once per active shop, each in its own
transaction with only that shop visible, and keeps going when one shop fails."""

import logging
from collections.abc import Callable
from typing import Any
from uuid import UUID

from django.apps import apps

from apps.core.tenancy import shop_context

log = logging.getLogger(__name__)


def active_shop_ids() -> list[UUID]:
    """`shops` is a global table (no RLS), so it can be read without a context."""
    shop = apps.get_model("accounts", "Shop")
    return list(shop.objects.filter(status="active").values_list("id", flat=True))


def for_each_shop(work: Callable[[UUID], Any]) -> dict[UUID, Any]:
    results: dict[UUID, Any] = {}
    for shop_id in active_shop_ids():
        try:
            with shop_context([shop_id]):
                results[shop_id] = work(shop_id)
        except Exception:  # one shop's failure must not stop the others
            log.exception("Background job failed for shop %s", shop_id)
            results[shop_id] = None
    return results
