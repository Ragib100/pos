"""Read queries of the audit app, for other apps and views."""

from datetime import date, datetime, time
from uuid import UUID
from zoneinfo import ZoneInfo

from django.db.models import QuerySet

from apps.audit.models import AuditLog


def audit_logs(
    *,
    actor_user_id: UUID | None = None,
    action: str | None = None,
    entity_type: str | None = None,
    entity_id: UUID | None = None,
    branch_id: UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    tz: str = "UTC",
) -> QuerySet[AuditLog]:
    """Audit rows visible in the current context (RLS limits them to the context's shops, and
    platform rows to platform admins), newest first. Dates are whole days in `tz`."""
    rows = AuditLog.objects.select_related("actor_user").order_by("-created_at", "-id")
    if actor_user_id is not None:
        rows = rows.filter(actor_user_id=actor_user_id)
    if action:
        rows = rows.filter(action=action)
    if entity_type:
        rows = rows.filter(entity_type=entity_type)
    if entity_id is not None:
        rows = rows.filter(entity_id=entity_id)
    if branch_id is not None:
        rows = rows.filter(branch_id=branch_id)
    zone = ZoneInfo(tz)
    if date_from is not None:
        rows = rows.filter(created_at__gte=datetime.combine(date_from, time.min, zone))
    if date_to is not None:
        rows = rows.filter(created_at__lte=datetime.combine(date_to, time.max, zone))
    return rows
