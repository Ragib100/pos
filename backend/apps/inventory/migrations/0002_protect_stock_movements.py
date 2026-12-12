"""`stock_movements` is append-only (rule 5, B1-03, D-089): the app role may insert and read it,
never change or delete it, and a trigger refuses updates and deletes from any role, the owner
included. Mistakes are fixed with new, opposite movements."""

from django.conf import settings
from django.db import migrations

APP_ROLE = '"' + settings.DB_APP_ROLE.replace('"', '""') + '"'

FORBID = """
CREATE FUNCTION stock_movements_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'stock_movements is append-only: % is not allowed', TG_OP
        USING ERRCODE = 'insufficient_privilege';
END;
$$;
CREATE TRIGGER stock_movements_append_only
    BEFORE UPDATE OR DELETE ON stock_movements
    FOR EACH ROW EXECUTE FUNCTION stock_movements_append_only();
"""

UNFORBID = """
DROP TRIGGER stock_movements_append_only ON stock_movements;
DROP FUNCTION stock_movements_append_only();
"""


class Migration(migrations.Migration):
    dependencies = [("inventory", "0001_initial")]

    operations = [
        migrations.RunSQL(
            sql=f"REVOKE UPDATE, DELETE ON stock_movements FROM {APP_ROLE}",
            reverse_sql=f"GRANT UPDATE, DELETE ON stock_movements TO {APP_ROLE}",
        ),
        migrations.RunSQL(sql=FORBID, reverse_sql=UNFORBID),
    ]
