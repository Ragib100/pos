"""Table rights for the limited app role (CLAUDE.md rule 3, D-004).

Runs as the migration role, which owns every table. From here on, each table or sequence that the
migration role creates is readable and writable by the app role, and nothing more: no DDL, no
TRUNCATE, no ownership, so it cannot switch off RLS. Ledger tables later revoke UPDATE and DELETE
for themselves (rule 5).

The roles themselves are created outside migrations by infra/postgres/init-roles.sh.
"""

from django.conf import settings
from django.db import migrations


def _sql() -> tuple[str, str]:
    app = '"' + settings.DB_APP_ROLE.replace('"', '""') + '"'
    forward = f"""
        GRANT USAGE ON SCHEMA public TO {app}, pos_auth;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public
            GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO {app};
        ALTER DEFAULT PRIVILEGES IN SCHEMA public
            GRANT USAGE, SELECT ON SEQUENCES TO {app};
        GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO {app};
        GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO {app};
    """
    reverse = f"""
        ALTER DEFAULT PRIVILEGES IN SCHEMA public
            REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM {app};
        ALTER DEFAULT PRIVILEGES IN SCHEMA public
            REVOKE USAGE, SELECT ON SEQUENCES FROM {app};
        REVOKE USAGE ON SCHEMA public FROM pos_auth;
    """
    return forward, reverse


FORWARD, REVERSE = _sql()


class Migration(migrations.Migration):
    initial = True

    dependencies: list[tuple[str, str]] = []

    # Before any table exists, so the default privileges cover all of them.
    run_before = [
        ("contenttypes", "0001_initial"),
        ("auth", "0001_initial"),
    ]

    operations = [migrations.RunSQL(sql=FORWARD, reverse_sql=REVERSE)]
