"""Audit log (DATA-DICTIONARY 9.1). Append-only: the app role may insert and read, never update or
delete (migration 0001). Other apps write through `audit.services.record`, never this model."""

from django.db import models

from apps.core.indexes import shop_index
from apps.core.models import uuid7


class AuditLog(models.Model):
    """One sensitive action. `shop_id` is null for platform-level actions, which only platform
    admins can see (D-031). Not a `TenantModel`: the shop is optional and rows never change."""

    id = models.UUIDField(primary_key=True, default=uuid7, editable=False)
    # Referenced by name: audit sits below accounts and imports none of its code (D-034).
    shop = models.ForeignKey(
        "accounts.Shop", on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    branch = models.ForeignKey(
        "accounts.Branch", on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    actor_user = models.ForeignKey("accounts.User", on_delete=models.PROTECT, related_name="+")
    action = models.CharField(max_length=100)
    entity_type = models.CharField(max_length=100)
    entity_id = models.UUIDField(null=True, blank=True)
    old_data = models.JSONField(null=True, blank=True)
    new_data = models.JSONField(null=True, blank=True)
    ip_address = models.CharField(max_length=45, blank=True, default="")
    device = models.CharField(max_length=300, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "audit_logs"
        indexes = [shop_index("-created_at", name="audit_logs_shop_created_idx")]

    def __str__(self) -> str:
        return f"{self.action} {self.entity_type} {self.entity_id}"


class AppSettingsHistory(models.Model):
    """Before and after of each changed shop setting (DATA-DICTIONARY 9.7, D-068). Written by
    `audit.services.record_setting_changes`; `audit_logs` records the same change."""

    id = models.UUIDField(primary_key=True, default=uuid7, editable=False)
    shop = models.ForeignKey("accounts.Shop", on_delete=models.PROTECT, related_name="+")
    setting_key = models.CharField(max_length=100)
    old_value = models.JSONField(null=True, blank=True)
    new_value = models.JSONField(null=True, blank=True)
    changed_by = models.ForeignKey("accounts.User", on_delete=models.PROTECT, related_name="+")
    changed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "app_settings_history"
        indexes = [shop_index("setting_key", "-changed_at", name="settings_history_shop_idx")]

    def __str__(self) -> str:
        return f"{self.setting_key} changed"
