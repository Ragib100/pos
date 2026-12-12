"""Add the `approval_minutes` setting (D-083) to the shop types that lack it. Existing shops
read the starting value until they change it."""

from django.db import migrations

from apps.accounts.presets import add_missing_settings


class Migration(migrations.Migration):
    dependencies = [("accounts", "0008_shifts")]

    operations = [migrations.RunPython(add_missing_settings, migrations.RunPython.noop)]
