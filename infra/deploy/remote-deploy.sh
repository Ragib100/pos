#!/usr/bin/env bash
# Runs ON THE VM, started over SSH by .github/workflows/deploy-staging.yml (D-056, D-061).
# Expects in /tmp/pos-deploy: compose.server.yml, init-roles.sh, env (the backend .env) and
# ghcr-token (the workflow's short-lived token, used only to pull the image).
# Expects in the environment: BACKEND_IMAGE, GHCR_USER.
#
# Steps: install the files into /opt/pos (.env root-only), pull the image, start the database,
# migrate as the migration role, start the app and wait for health.ready.
# Migrations run before the new app starts (D-056), so they must stay backward compatible with
# the running version.
set -euo pipefail

: "${BACKEND_IMAGE:?}" "${GHCR_USER:?}"
SRC=/tmp/pos-deploy
DIR=/opt/pos
GHCR_TOKEN=$(cat "$SRC/ghcr-token")

sudo install -d -m 755 "$DIR"
sudo install -m 644 "$SRC/compose.server.yml" "$DIR/compose.yml"
sudo install -m 755 "$SRC/init-roles.sh" "$DIR/init-roles.sh"
{ cat "$SRC/env"; echo; echo "BACKEND_IMAGE=$BACKEND_IMAGE"; } | sudo install -m 600 -o root -g root /dev/stdin "$DIR/.env"
rm -rf "$SRC"

compose() { sudo docker compose --project-directory "$DIR" -f "$DIR/compose.yml" "$@"; }

echo "$GHCR_TOKEN" | sudo docker login ghcr.io -u "$GHCR_USER" --password-stdin >/dev/null
compose pull app migrate
sudo docker logout ghcr.io >/dev/null

compose up -d --wait db
compose run --rm migrate
compose up -d --wait app

compose exec -T app python -c "import urllib.request, sys; r = urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health/ready', timeout=5); sys.stdout.write(r.read().decode() + '\n')"

# TODO(M1): reseed staging with demo shops after each release (D-066) once `make seed` exists.
sudo docker image prune -f >/dev/null
echo "Deployed $BACKEND_IMAGE"
