# Deploying (staging and production)

How the system is hosted and deployed (D-076, which replaces the VM and Cloudflare Tunnel of D-056; secrets D-061; staging data D-066). Staging is set up at the end, before M14 (D-072); production the same way in M14 (B1-14).

```
Browser / terminal ──> Vercel (Next.js, sin1) ──/api + X-Proxy-Secret──> Render web service (Django, Gunicorn, Singapore)
                                                                            │  app role, pooled connection
                                                                            ▼
                                            Neon PostgreSQL 17 (AWS ap-southeast-1) <── migrations: migration role, direct connection
Files and daily database dumps ──> Cloudflare R2
```

- **Frontend:** a Vercel project (frontend lane). Pull requests get preview deployments that call the staging API; `main` deploys to production.
- **Backend:** a Render web service built from the production image (`infra/backend.Dockerfile`, target `prod`, Gunicorn, non-root). Render's health check calls `/api/v1/health/ready`; a new version takes traffic only once it passes, so a release does not stop sales (NFR-13).
- **Database:** one Neon project per environment, PostgreSQL 17, in Singapore. The app connects as the limited app role through Neon's **pooled** connection string; migrations run as the migration role on the **direct** one (rule 3, D-071).
- **Migrations** run before each release (`python manage.py migrate --database=migrator`), so they must work with the version still running.
- Later (M12): a Celery worker as a Render background worker, and Render Key Value as Redis.

## One-time setup per environment

Done by the infrastructure maintainer (Ragib). Accounts: Neon, Render and Vercel (team), Cloudflare (R2), GitHub admin on the repository. Check each provider's current screens and plan limits while doing this; the steps below say what is needed, not every click.

### 1. Neon (database)

1. Create a project `pos-staging`: PostgreSQL **17**, region **AWS Asia Pacific (Singapore)**. For production, turn off scale to zero so the first sale of the day does not wait for the database to wake up.
2. The role Neon creates (or one made in the console) is the **migration role**: it owns the database and the tables.
3. Create the app role and `pos_auth` with `infra/postgres/init-roles.sh`'s SQL, run once as the migration role on the **direct** connection. The app role must not own tables and must not have `BYPASSRLS` (check with `\du`). `pos_auth` needs `BYPASSRLS` for the D-031 lookup functions: confirm Neon allows it before B1-01's functions go live; if it does not, record the alternative in `DECISIONS.md` (B1-14 checks this).
4. Note both connection strings with `sslmode=require`: the **pooled** host (contains `-pooler`) for the app role, the **direct** host for the migration role.

The tenant context is local to each transaction (`set_config(..., true)`), so it works through Neon's pooler, which works in transaction mode. Code must not rely on session state (no session-level `SET`, no server-side cursors on the pooled connection).

### 2. Render (backend)

1. New **web service** from this repository (or from the image the CI builds), region **Singapore**, Docker, Dockerfile `infra/backend.Dockerfile` with target `prod` and context `backend/`.
2. **Health check path:** `/api/v1/health/ready`.
3. **Pre-deploy command:** `python manage.py migrate --database=migrator` (needs a paid instance type; on a free instance, run migrations from a one-off job before deploying).
4. **Auto-deploy** only after CI passes on `main` (Render's setting, or a deploy hook called by GitHub Actions after green CI).
5. **Environment variables** (new random values for each environment, never development values):
   ```
   APP_ENV=staging                      # production in production (make seed refuses it, D-058)
   DJANGO_DEBUG=false
   DJANGO_SECRET_KEY=<random>
   DJANGO_ALLOWED_HOSTS=<render hostname>
   DJANGO_CSRF_TRUSTED_ORIGINS=https://<vercel origin>
   POSTGRES_DB=<neon database>
   DB_APP_USER=pos_app
   DB_APP_PASSWORD=<random>
   DB_MIGRATION_USER=<neon owner role>
   DB_MIGRATION_PASSWORD=<from Neon>
   # pooled host for the app role, direct host for the migration role (settings change below)
   PROXY_SECRET=<random, the same value in Vercel>
   GUNICORN_WORKERS=2
   ```
   `python3 -c 'import secrets; print(secrets.token_urlsafe(32))'` makes a random value.
6. Free Render instances sleep when idle; use a paid instance for production and for any staging that people test on.

**Backend changes this needs** (BE1, before the first deploy): separate host settings for the app role (pooled) and the migration role (direct), `sslmode=require`, `DISABLE_SERVER_SIDE_CURSORS` on the pooled connection, and the client IP taken from the address Render adds when the proxy secret is missing (B1-01). The VM files (`infra/compose.server.yml`, `infra/deploy/`) and the VM deploy workflow are replaced by the Render setup.

### 3. Vercel (frontend, frontend lane)

Project with functions in **Singapore (`sin1`)**; `BACKEND_URL=https://<render hostname>` and the same `PROXY_SECRET` for preview (staging) and production.

### 4. Cloudflare R2 (files and dumps)

One bucket per environment for files (D-036) and one for database dumps. Its keys go into Render's environment (`R2_*`, see `backend/.env.example`).

### 5. Check

Open `https://<render hostname>/api/v1/health/ready` (expects 200), then the Vercel URL.

Then create the first platform admin once (D-063), from a Render shell: `PLATFORM_ADMIN_PASSWORD=<strong password> python manage.py create_platform_admin --phone <phone> --full-name "<name>"`. Without the variable it asks for the password.

### 6. Rules for `main` (D-077)

Active since 2026-12-12 as the repository ruleset **main** (Settings → Rules → Rulesets), for the default branch:
- Changes only through a pull request (no direct pushes).
- Required status check **CI** (the final job of `ci.yml`), on a branch that is up to date with `main` (turned on 2026-12-12 after two PRs that passed alone broke `main` together).
- No force pushes, no deletion.
- No bypass list (D-074).
- **No required approval yet.** Raise "Required approvals" to 1 once all three members are active on the repository (D-077).

## Backups (D-053, D-076)

- Neon keeps a history window for point-in-time restore (its length depends on the plan; production needs at least 7 days).
- A daily encrypted `pg_dump` goes to the R2 dumps bucket and is kept 30 days (B2-14).
- Monthly restore drill: restore a dump or a Neon branch at a past time into a new database and check it (15 minutes of data loss at most, 4 hours to restore).

## Changing things later

- **A secret:** change it in Render or Vercel and redeploy. A database role password is also changed in Neon (or with `ALTER ROLE` as the migration role).
- **Rotate** the proxy secret, R2 keys and database passwords yearly and when a member leaves (D-061).
- **Reset staging** (it never holds real data, D-066): reset the Neon staging branch, redeploy (migrations run), then `make seed` against staging.
