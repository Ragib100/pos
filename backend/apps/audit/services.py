"""Write operations of the audit app. Any app may call these (D-034); none writes the model."""

from typing import Any
from uuid import UUID

from apps.audit.models import AppSettingsHistory, AuditLog


def record(
    action: str,
    entity_type: str,
    entity_id: UUID | None,
    *,
    actor_user_id: UUID,
    shop_id: UUID | None,
    branch_id: UUID | None = None,
    old_data: dict[str, Any] | None = None,
    new_data: dict[str, Any] | None = None,
    ip_address: str = "",
    device: str = "",
) -> AuditLog:
    """Append one audit row, e.g. `record("role.update", "role", role.id, actor_user_id=...,
    shop_id=...)`. Runs in the caller's transaction, so it is kept only if the change is.

    `shop_id` None is a platform-level action; the transaction must then run as a platform admin
    (`set_shop_context(..., platform_admin=True)`), or RLS refuses the row (D-031). Never put
    passwords, PINs or tokens in `old_data` or `new_data`.
    """
    return AuditLog.objects.create(
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        actor_user_id=actor_user_id,
        shop_id=shop_id,
        branch_id=branch_id,
        old_data=old_data,
        new_data=new_data,
        ip_address=ip_address[:45],
        device=device[:300],
    )


def record_setting_changes(
    shop_id: UUID, changed_by: UUID, changes: dict[str, tuple[Any, Any]]
) -> None:
    """One `app_settings_history` row per changed setting: `{key: (old, new)}` (D-068).
    Runs in the caller's transaction, with the shop in the context."""
    AppSettingsHistory.objects.bulk_create(
        AppSettingsHistory(
            shop_id=shop_id, setting_key=key, old_value=old, new_value=new, changed_by_id=changed_by
        )
        for key, (old, new) in changes.items()
    )
