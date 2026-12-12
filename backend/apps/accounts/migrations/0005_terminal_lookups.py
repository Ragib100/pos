"""D-031 lookups for terminal login, before any shop context exists.

Each is SECURITY DEFINER, owned by pos_auth (BYPASSRLS, SELECT only on the tables it reads), and
returns only the columns the caller needs. The app role may execute them; nothing else lets it
past RLS. The shop of a terminal request comes only from a verified device code (D-033).
"""

from django.conf import settings
from django.db import migrations

APP_ROLE = '"' + settings.DB_APP_ROLE.replace('"', '""') + '"'

# Members of the register's shop who may work in its branch: active membership, active user,
# and either all branches or the branch listed for them.
MAY_WORK_IN_BRANCH = """
    m.status = 'active' AND u.status = 'active'
    AND (m.all_branches OR EXISTS (
        SELECT 1 FROM membership_branches mb
        WHERE mb.membership_id = m.id AND mb.branch_id = g.branch_id))
"""

FUNCTIONS = {
    "auth_register_by_device(text)": """
CREATE FUNCTION auth_register_by_device(p_token_hash text)
RETURNS TABLE (
    register_id uuid, register_name text, branch_id uuid, branch_name text,
    shop_id uuid, shop_name text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT g.id, g.name, b.id, b.name, s.id, s.name
    FROM registers g
    JOIN branches b ON b.id = g.branch_id
    JOIN shops s ON s.id = g.shop_id
    WHERE g.device_token_hash = p_token_hash
      AND g.status = 'active' AND b.status = 'active' AND s.status = 'active'
$$;""",
    "auth_terminal_staff(uuid)": f"""
CREATE FUNCTION auth_terminal_staff(p_register_id uuid)
RETURNS TABLE (user_id uuid, full_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT u.id, u.full_name
    FROM registers g
    JOIN memberships m ON m.shop_id = g.shop_id
    JOIN users u ON u.id = m.user_id
    WHERE g.id = p_register_id AND m.pin_hash <> '' AND {MAY_WORK_IN_BRANCH}
    ORDER BY u.full_name, u.id
$$;""",
    "auth_pin_membership(uuid, uuid)": f"""
CREATE FUNCTION auth_pin_membership(p_register_id uuid, p_user_id uuid)
RETURNS TABLE (membership_id uuid, shop_id uuid, branch_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT m.id, g.shop_id, g.branch_id
    FROM registers g
    JOIN memberships m ON m.shop_id = g.shop_id AND m.user_id = p_user_id
    JOIN users u ON u.id = m.user_id
    WHERE g.id = p_register_id AND m.pin_hash <> '' AND {MAY_WORK_IN_BRANCH}
$$;""",
}

TABLES = "registers, branches, users, membership_branches"


def _forward() -> str:
    parts = [f"GRANT SELECT ON {TABLES} TO pos_auth;", "GRANT CREATE ON SCHEMA public TO pos_auth;"]
    for signature, body in FUNCTIONS.items():
        parts += [
            body,
            f"ALTER FUNCTION {signature} OWNER TO pos_auth;",
            f"REVOKE ALL ON FUNCTION {signature} FROM PUBLIC;",
            f"GRANT EXECUTE ON FUNCTION {signature} TO {APP_ROLE};",
        ]
    # A new owner needs CREATE on the schema at the moment of the change; pos_auth keeps none.
    parts.append("REVOKE CREATE ON SCHEMA public FROM pos_auth;")
    return "\n".join(parts)


def _reverse() -> str:
    drops = [f"DROP FUNCTION IF EXISTS {signature};" for signature in FUNCTIONS]
    return "\n".join([*drops, f"REVOKE SELECT ON {TABLES} FROM pos_auth;"])


class Migration(migrations.Migration):
    dependencies = [("accounts", "0004_auth_sessions")]

    operations = [migrations.RunSQL(sql=_forward(), reverse_sql=_reverse())]
