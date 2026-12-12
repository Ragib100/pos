"""Permission catalog and shop-type presets (FR-CFG-01, D-082). Adds only what is missing; the
database is the source afterwards. Runs in every environment: presets are configuration."""

from django.db import migrations

from apps.accounts.presets import sync_presets


class Migration(migrations.Migration):
    dependencies = [("accounts", "0006_approvals")]

    operations = [migrations.RunPython(sync_presets, migrations.RunPython.noop)]
