#!/usr/bin/env bash
# Creates frontend/.venv (macOS, Linux): its own Node.js 24 (through nodeenv), pnpm, the pnpm
# store and Playwright's Chromium, then installs the frontend's dependencies. Nothing global.
#   bash scripts/setup-venv.sh
set -euo pipefail
frontend="$(cd "$(dirname "$0")/.." && pwd)"
venv="$frontend/.venv"

[ -x "$venv/bin/python" ] || python3 -m venv "$venv"
# shellcheck disable=SC1091
source "$frontend/scripts/venv.sh"

python -m pip install --quiet --upgrade pip nodeenv

if [ ! -x "$venv/bin/node" ]; then
  node_version="$(python -m nodeenv --list 2>&1 | tr -s ' \t' '\n' | grep -E '^24\.[0-9]+\.[0-9]+$' | sort -V | tail -1)"
  [ -n "$node_version" ] || { echo "No Node.js 24 release found" >&2; exit 1; }
  echo "Installing Node.js $node_version into .venv"
  python -m nodeenv --python-virtualenv --prebuilt --node="$node_version"
fi

pnpm_version="$(python -c 'import json,sys; print(json.load(open(sys.argv[1]))["packageManager"].split("@")[1])' "$frontend/package.json")"
npm install --global "pnpm@$pnpm_version"

cd "$frontend"
pnpm install --frozen-lockfile
pnpm exec playwright install chromium

echo
echo "Done. In each new terminal: cd frontend && source scripts/venv.sh"
echo "node $(node --version), pnpm $(pnpm --version)"
