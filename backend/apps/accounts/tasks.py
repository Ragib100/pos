"""Background jobs of the accounts app (B1-12, D-054, D-095)."""

from uuid import UUID

from celery import shared_task

from apps.accounts import services
from apps.core.tenancy import shop_context


@shared_task
def purge_old_sessions() -> int:
    """Daily: sessions that ended more than 90 days ago are deleted (D-054). `auth_sessions`
    is a global table, so no shop context is needed."""
    return services.purge_old_sessions()


@shared_task
def shift_difference_alert(shop_id: str, shift_id: str) -> int:
    """Queued when a shift closes: alert the branch's managers about a cash difference."""
    with shop_context([UUID(shop_id)]):
        return services.shift_difference_alert(UUID(shift_id))
