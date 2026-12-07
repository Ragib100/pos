# Deploying the backend (staging)

How the staging backend is set up and deployed (D-056, D-061, D-066). Production uses the same files on its own VM; its deploy job and zero-downtime restarts come with M14 (`make deploy`).

```
GitHub Actions ──build──> GitHub Container Registry (ghcr.io/<owner>/pos-backend:<sha>)
      │
      └─SSH via Cloudflare Access──> VM /opt/pos: compose.yml, .env (root-only), init-roles.sh
                                       db (PostgreSQL 17) ← app (Gunicorn, 127.0.0.1:8000) ← cloudflared service ← Cloudflare ← Vercel / native
```

- The VM has **no open inbound ports**. The API is reached only through the Cloudflare Tunnel; SSH only through Cloudflare Access.
- Every push to `main` that passes CI builds the image and deploys it ([deploy-staging.yml](../.github/workflows/deploy-staging.yml)). It can also be run by hand from the Actions tab.
- Each deploy: install the files, pull the image, start the database, **migrate as the migration role**, start the app and wait for `health.ready` ([remote-deploy.sh](../infra/deploy/remote-deploy.sh)). Migrations run before the new app starts, so they must work with the version still running.
- Until the secrets below exist, the deploy job is skipped and CI stays green.

## One-time setup

Done once by the infrastructure maintainer (Ragib). Accounts: DigitalOcean, Cloudflare (with the project's domain), GitHub admin on the repository.

### 1. VM

1. DigitalOcean Droplet: Ubuntu 24.04 LTS, **Singapore (SGP1)**, 2 vCPU / 4 GB (D-061). Add your own SSH key for the first login.
2. In the Droplet's firewall (or a DigitalOcean Cloud Firewall): **no inbound rules** once step 2 works. Keep port 22 open only until Cloudflare SSH works.
3. Install Docker Engine and the Compose plugin (Docker's apt repository).
4. Create the deploy user and give it Docker through sudo:
   ```bash
   sudo adduser --disabled-password --gecos "" deploy
   echo 'deploy ALL=(root) NOPASSWD: ALL' | sudo tee /etc/sudoers.d/deploy
   sudo -u deploy ssh-keygen -t ed25519 -N "" -f /home/deploy/.ssh/id_ed25519   # or generate locally
   sudo -u deploy sh -c 'cat ~/.ssh/id_ed25519.pub >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys'
   ```
   The private key becomes the `STAGING_SSH_PRIVATE_KEY` secret. Delete it from the VM afterwards.

### 2. Cloudflare

1. **Zero Trust → Networks → Tunnels:** create a tunnel (`pos-staging`, type cloudflared). On the VM, install `cloudflared` from Cloudflare's apt repository and run the install command the dashboard shows (`sudo cloudflared service install <token>`). It runs as a system service, outside Docker, so SSH keeps working while containers are replaced.
2. Add two **public hostnames** to the tunnel:
   - `api.staging.<domain>` → service `http://localhost:8000`
   - `ssh.staging.<domain>` → service `ssh://localhost:22`
3. **Zero Trust → Access → Applications:** a self-hosted application for `ssh.staging.<domain>` with a policy that allows a **service token** (create it under Access → Service credentials). Its ID and secret are `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET`. Add a second policy for the team's emails if you want to SSH in yourselves (`cloudflared access ssh`).
4. **Security → WAF:** enable the managed rules and a rate-limiting rule for `api.staging.<domain>` (D-056). **SSL/TLS → Edge Certificates:** turn on *Always Use HTTPS*; Django does not redirect itself, because its own health check calls it over plain HTTP inside the VM.
5. Now remove the port 22 inbound rule from the VM's firewall.

### 3. GitHub

1. **Settings → Environments → New environment** `staging`, with these secrets:

   | Secret | Value |
   |---|---|
   | `STAGING_SSH_HOST` | `ssh.staging.<domain>` |
   | `STAGING_SSH_USER` | `deploy` |
   | `STAGING_SSH_PRIVATE_KEY` | the deploy user's private key |
   | `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET` | the Access service token |
   | `STAGING_BACKEND_ENV` | the whole staging `.env` (below) |

2. `STAGING_BACKEND_ENV`, generated once with new random values (never reuse development values):
   ```
   APP_ENV=staging
   DJANGO_DEBUG=false
   DJANGO_SECRET_KEY=<random>
   DJANGO_ALLOWED_HOSTS=api.staging.<domain>,127.0.0.1,localhost
   DJANGO_CSRF_TRUSTED_ORIGINS=https://<vercel staging origin>
   POSTGRES_DB=pos
   POSTGRES_PASSWORD=<random>
   DB_MIGRATION_USER=pos_migrator
   DB_MIGRATION_PASSWORD=<random>
   DB_APP_USER=pos_app
   DB_APP_PASSWORD=<random>
   PROXY_SECRET=<random, same value in Vercel's PROXY_SECRET>
      GUNICORN_WORKERS=2
   ```
   `python3 -c 'import secrets; print(secrets.token_urlsafe(32))'` makes a random value.
3. **Vercel** (frontend lane): `BACKEND_URL=https://api.staging.<domain>` and the same `PROXY_SECRET` for preview deployments.
4. Run **Actions → Deploy staging → Run workflow** once, then open `https://api.staging.<domain>/api/v1/health/ready`.

### 4. Rules for `main` (D-064)

**Settings → Rules → Rulesets → New branch ruleset** for `main`, if the plan offers rulesets on this repository:
- Require a pull request with **1 approval**.
- Require status check **CI** (the final job of `ci.yml`).
- Block force pushes and deletion.
- Bypass list: the three team members, used only for the `[~]` status commits (D-029).

The repository is public, so rulesets are available. Without rulesets, `main` would stay unprotected and the rule is kept by agreement; the `Direct push changes only status boxes` job in CI flags any other direct push.

## Changing things later

- **A secret:** edit `STAGING_BACKEND_ENV` and rerun the deploy. Database role passwords also need `infra/postgres/init-roles.sh` run again on the VM (`sudo docker compose -f /opt/pos/compose.yml exec db ...`), because the database keeps the old ones.
- **Rotate** the proxy secret, R2 keys and database passwords yearly and when a member leaves (D-061).
- **Reset staging** (it never holds real data, D-066): `sudo docker compose -f /opt/pos/compose.yml down --volumes`, then rerun the deploy.
