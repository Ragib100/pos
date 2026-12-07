from django.apps import AppConfig


class CoreConfig(AppConfig):
    """Shared foundations below every domain app (D-070): base models, tenant context, RLS
    helpers, database privileges and health checks. It owns no business tables."""

    name = "apps.core"
