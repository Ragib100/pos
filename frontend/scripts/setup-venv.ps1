# Creates frontend/.venv (Windows): a Python virtual environment that holds its own Node.js 24
# (through nodeenv), pnpm, the pnpm store and Playwright's Chromium, then installs the frontend's
# dependencies. Nothing is installed globally. Needs Python 3 on PATH.
#   powershell -ExecutionPolicy Bypass -File scripts\setup-venv.ps1
# Safe to run again; it skips what is already there. Delete frontend/.venv to start over.
$ErrorActionPreference = "Stop"
$Frontend = Split-Path -Parent $PSScriptRoot
$Venv = Join-Path $Frontend ".venv"

# Runs a program and stops only if it exits with an error code. Windows PowerShell turns anything
# a program writes to stderr (pip, nodeenv and npm log there) into an error, so that is not used.
function Invoke-Native {
  param([Parameter(Mandatory)] [string] $Exe, [string[]] $Arguments = @())
  $previous = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    & $Exe @Arguments 2>&1 | ForEach-Object { "$_" }
    $code = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $previous
  }
  if ($code -ne 0) { throw "$Exe $($Arguments -join ' ') failed with exit code $code" }
}

if (-not (Test-Path (Join-Path $Venv "Scripts\python.exe"))) {
  Write-Host "Creating $Venv"
  Invoke-Native python @("-m", "venv", $Venv)
}
. (Join-Path $PSScriptRoot "venv.ps1")

Invoke-Native python @("-m", "pip", "install", "--quiet", "--upgrade", "pip", "nodeenv")

if (-not (Test-Path (Join-Path $Venv "Scripts\node.exe"))) {
  # Newest Node.js 24 release (package.json requires >=24 <25), from the official release list.
  $releases = Invoke-RestMethod -Uri "https://nodejs.org/dist/index.json"
  $node = $releases |
    ForEach-Object { $_.version.TrimStart("v") } |
    Where-Object { $_ -match '^24\.\d+\.\d+$' } |
    Sort-Object { [version]$_ } | Select-Object -Last 1
  if (-not $node) { throw "Could not find a Node.js 24 release" }
  Write-Host "Installing Node.js $node into .venv"
  Invoke-Native python @("-m", "nodeenv", "--python-virtualenv", "--prebuilt", "--node=$node")
}

$pnpm = ((Get-Content (Join-Path $Frontend "package.json") -Raw | ConvertFrom-Json).packageManager) -replace '^pnpm@', ''
Write-Host "Installing pnpm $pnpm into .venv"
Invoke-Native npm @("install", "--global", "pnpm@$pnpm")

Push-Location $Frontend
try {
  Invoke-Native pnpm @("install", "--frozen-lockfile")
  Invoke-Native pnpm @("exec", "playwright", "install", "chromium")
} finally {
  Pop-Location
}

Write-Host ""
Write-Host "Done. In each new terminal: cd frontend; Set-ExecutionPolicy -Scope Process Bypass; . .\scripts\venv.ps1"
Write-Host "node $(node --version), pnpm $(pnpm --version)"
