#!/usr/bin/env bash
# Creates the three PostgreSQL roles of CLAUDE.md rule 3 and D-031, and hands the database to the
# migration role. Run once per cluster, as a superuser:
#   - by the postgres image on first start (mounted in /docker-entrypoint-initdb.d),
#   - by CI against its service container,
#   - by hand on a new VM.
# Safe to run again: existing roles get their attributes and passwords reset.
#
# Roles:
#   DB_MIGRATION_USER (pos_migrator) owns the database and every table and runs migrations.
#     CREATEDB lets the test runner create the test database.
#   DB_APP_USER (pos_app) is what Django connects as: not superuser, not owner, no BYPASSRLS.
#     Its table rights come from default privileges granted in the core migration.
#   pos_auth (no login) has BYPASSRLS and owns the SECURITY DEFINER lookup functions (D-031).
#     The migration role is a member so its migrations can create and own those functions.
#
# Needs: POSTGRES_DB, DB_MIGRATION_USER, DB_MIGRATION_PASSWORD, DB_APP_USER, DB_APP_PASSWORD.
# psql connection settings come from the usual PG* variables (or the image's local socket).
set -euo pipefail

: "${POSTGRES_DB:?}" "${DB_MIGRATION_USER:?}" "${DB_MIGRATION_PASSWORD:?}" "${DB_APP_USER:?}" "${DB_APP_PASSWORD:?}"

psql -v ON_ERROR_STOP=1 --no-psqlrc --dbname "$POSTGRES_DB" \
  -v db="$POSTGRES_DB" \
  -v migrator="$DB_MIGRATION_USER" -v migrator_pw="$DB_MIGRATION_PASSWORD" \
  -v app="$DB_APP_USER" -v app_pw="$DB_APP_PASSWORD" <<'SQL'
SELECT format('CREATE ROLE %I', :'migrator')
  WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'migrator') \gexec
SELECT format('CREATE ROLE %I', :'app')
  WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'app') \gexec
SELECT 'CREATE ROLE pos_auth'
  WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pos_auth') \gexec

ALTER ROLE :"migrator" WITH LOGIN CREATEDB NOSUPERUSER NOCREATEROLE NOBYPASSRLS PASSWORD :'migrator_pw';
ALTER ROLE :"app" WITH LOGIN NOCREATEDB NOSUPERUSER NOCREATEROLE NOBYPASSRLS PASSWORD :'app_pw';
ALTER ROLE pos_auth WITH NOLOGIN NOCREATEDB NOSUPERUSER NOCREATEROLE BYPASSRLS;

GRANT pos_auth TO :"migrator";

-- The migration role owns the database, so it owns the public schema (pg_database_owner) and
-- every table it creates. The app role may only connect.
ALTER DATABASE :"db" OWNER TO :"migrator";
REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
GRANT CONNECT, TEMPORARY ON DATABASE :"db" TO :"app";
SQL

echo "Roles ready: ${DB_MIGRATION_USER} (migrations), ${DB_APP_USER} (app), pos_auth (pre-context lookups)."
