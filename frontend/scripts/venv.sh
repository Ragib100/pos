# Activates frontend/.venv in this shell (macOS, Linux, Git Bash). Source it:
#   source scripts/venv.sh
# Node.js, pnpm, the pnpm store, caches and Playwright's browser all live in frontend/.venv.
_frontend="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")/.." && pwd)"
_venv="$_frontend/.venv"
if [ ! -f "$_venv/bin/activate" ]; then
  echo "frontend/.venv not found. Run: bash scripts/setup-venv.sh" >&2
  return 1 2>/dev/null || exit 1
fi
# shellcheck disable=SC1091
. "$_venv/bin/activate"

export XDG_DATA_HOME="$_venv/data"
export XDG_CACHE_HOME="$_venv/cache"
export XDG_STATE_HOME="$_venv/state"
export XDG_CONFIG_HOME="$_venv/config"
export npm_config_cache="$_venv/npm-cache"
export npm_config_prefix="$_venv"          # npm -g installs land in .venv/bin
export PLAYWRIGHT_BROWSERS_PATH="$_venv/ms-playwright"
export NEXT_TELEMETRY_DISABLED=1
unset _frontend _venv
