# Activates frontend/.venv in this PowerShell session (Windows). Dot-source it:
#   . .\scripts\venv.ps1
# Node.js, pnpm, the pnpm store, caches and Playwright's browser all live in frontend/.venv,
# so nothing is installed into your user profile. Create the folder first with setup-venv.ps1.
$Frontend = Split-Path -Parent $PSScriptRoot
$Venv = Join-Path $Frontend ".venv"
$Activate = Join-Path $Venv "Scripts\Activate.ps1"
if (-not (Test-Path $Activate)) {
  throw "frontend/.venv not found. Run: powershell -ExecutionPolicy Bypass -File scripts\setup-venv.ps1"
}
. $Activate

# pnpm (store, cache, state, config) and npm follow these, so they write inside .venv.
$env:XDG_DATA_HOME = Join-Path $Venv "data"
$env:XDG_CACHE_HOME = Join-Path $Venv "cache"
$env:XDG_STATE_HOME = Join-Path $Venv "state"
$env:XDG_CONFIG_HOME = Join-Path $Venv "config"
$env:npm_config_cache = Join-Path $Venv "npm-cache"
$env:npm_config_prefix = Join-Path $Venv "Scripts"   # npm -g installs land next to node.exe
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path $Venv "ms-playwright"
$env:NEXT_TELEMETRY_DISABLED = "1"
