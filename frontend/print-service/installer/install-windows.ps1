# Installs the POS local print service to start automatically with Windows (D-065).
# Listens on 127.0.0.1:19100 by default. Pass -RelayLan to listen on 0.0.0.0 for Android tablets on the shop LAN.
param(
  [string]$InstallDir = "$env:LOCALAPPDATA\POSPrintService",
  [string]$AllowedOrigin = "https://pos.example.com",
  [switch]$RelayLan,
  [switch]$Uninstall
)

$ErrorActionPreference = "Stop"
$TaskName = "POS Local Print Service"

if ($Uninstall) {
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
  Write-Host "Removed startup task '$TaskName'."
  exit 0
}

$SourceDir = Split-Path -Parent $PSScriptRoot
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
Copy-Item -Path (Join-Path $SourceDir "*.mjs") -Destination $InstallDir -Force
Copy-Item -Path (Join-Path $SourceDir "package.json") -Destination $InstallDir -Force

$ConfigPath = Join-Path $InstallDir "config.json"
if (-not (Test-Path $ConfigPath)) {
  $TokenBytes = New-Object byte[] 24
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($TokenBytes)
  $Token = -join ($TokenBytes | ForEach-Object { $_.ToString("x2") })
  $BindHost = if ($RelayLan) { "0.0.0.0" } else { "127.0.0.1" }
  $Config = @{
    token          = $Token
    port           = 19100
    bindHost       = $BindHost
    allowedOrigins = @($AllowedOrigin, "http://localhost:3000", "http://127.0.0.1:3000")
  } | ConvertTo-Json -Depth 4
  Set-Content -Path $ConfigPath -Value $Config -Encoding UTF8
  Write-Host "Generated pairing token in ${ConfigPath}: $Token"
}

$NodePath = (Get-Command node).Source
$Action = New-ScheduledTaskAction -Execute $NodePath -Argument "`"$InstallDir\server.mjs`"" -WorkingDirectory $InstallDir
$Trigger = New-ScheduledTaskTrigger -AtLogOn
Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger -Force | Out-Null
Start-ScheduledTask -TaskName $TaskName

Write-Host "Installed and started '$TaskName' from $InstallDir."
