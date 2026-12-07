"""Row-Level Security helpers (rule 1, D-031).

`enable_rls` is the shared policy helper for migrations: every tenant table's migration calls it.
`tables_missing_rls` is the coverage check behind the RLS coverage test (M0 exit criteria).
"""

from django.db import migrations
from django.db.backends.base.base import BaseDatabaseWrapper

POLICY_NAME = "tenant_isolation"

# The D-031 policy form: an unset or empty app.shop_ids means no rows, never an error.
SHOP_IDS_EXPR = "coalesce(nullif(current_setting('app.shop_ids', true), ''), '{}')::uuid[]"
TENANT_PREDICATE = f"shop_id = ANY ({SHOP_IDS_EXPR})"


def _quote(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def rls_sql(table: str, predicate: str = TENANT_PREDICATE) -> str:
    t = _quote(table)
    return (
        f"ALTER TABLE {t} ENABLE ROW LEVEL SECURITY;\n"
        f"ALTER TABLE {t} FORCE ROW LEVEL SECURITY;\n"
        f"CREATE POLICY {POLICY_NAME} ON {t} USING ({predicate}) WITH CHECK ({predicate});"
    )


def rls_reverse_sql(table: str) -> str:
    t = _quote(table)
    return (
        f"DROP POLICY IF EXISTS {POLICY_NAME} ON {t};\n"
        f"ALTER TABLE {t} NO FORCE ROW LEVEL SECURITY;\n"
        f"ALTER TABLE {t} DISABLE ROW LEVEL SECURITY;"
    )


def enable_rls(table: str, predicate: str = TENANT_PREDICATE) -> migrations.RunSQL:
    """Migration operation: enable and force RLS on a tenant table with the shop policy.

    Pass `predicate` only for the documented exceptions, such as `audit_logs` (D-031):
    `f"{TENANT_PREDICATE} OR (shop_id IS NULL AND current_setting('app.is_platform_admin',
    true) = 'on')"`.
    """
    return migrations.RunSQL(sql=rls_sql(table, predicate), reverse_sql=rls_reverse_sql(table))


# Global tables (rule 1) that may never carry tenant RLS even if they gain a shop_id column.
GLOBAL_TABLES = frozenset({"users", "permissions", "shop_types", "shops", "auth_sessions"})

_MISSING_RLS_SQL = """
SELECT c.relname
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = current_schema()
  AND c.relkind IN ('r', 'p')
  AND EXISTS (
      SELECT 1 FROM pg_attribute a
      WHERE a.attrelid = c.oid AND a.attname = 'shop_id' AND NOT a.attisdropped
  )
  AND NOT (
      c.relrowsecurity
      AND c.relforcerowsecurity
      AND EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid)
  )
ORDER BY c.relname
"""


def tables_missing_rls(connection: BaseDatabaseWrapper) -> list[str]:
    """Tables with a `shop_id` column that lack enabled and forced RLS with a policy."""
    with connection.cursor() as cursor:
        cursor.execute(_MISSING_RLS_SQL)
        return [name for (name,) in cursor.fetchall() if name not in GLOBAL_TABLES]
