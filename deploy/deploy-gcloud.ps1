<#
.SYNOPSIS
  Deploys DMeet to a Google Cloud VM, from this laptop, in one go.

.DESCRIPTION
  Does every step of deploy/README.md:
    - installs the Google Cloud CLI if it's missing, then signs you in
    - enables Compute Engine, reserves a static IP, opens the firewall ports
    - creates the VM (e2-medium, Ubuntu 24.04, Mumbai)
    - points your DuckDNS name at the VM (when you pass -DuckDnsToken)
    - packs this repo, uploads it, and runs deploy/install.sh on the VM

  The domain comes from apps/web/.env.production (VITE_DMEET_SERVER_URL), so the
  web app, HTTPS and TURN all use the same one. To move to a new domain, change it there.

  Safe to run again. The first run installs everything (about 20 minutes);
  later runs upload your latest code and update the app (about 3 minutes).

.EXAMPLE
  npm run deploy
  npm run deploy -- -DuckDnsToken xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx   # also re-points DuckDNS at the VM
#>
param(
  # Optional. Must match the domain in apps/web/.env.production if given.
  [string]$Domain,
  # Optional. The token shown at the top of duckdns.org. Only needed the first time, or if the IP changes.
  [string]$DuckDnsToken,
  # Google Cloud project id. Default: the one gcloud is set to, or your first project.
  [string]$Project,
  [string]$Zone = 'asia-south1-a',
  [string]$MachineType = 'e2-medium',
  [string]$VmName = 'dmeet'
)

$ErrorActionPreference = 'Continue'   # gcloud writes progress to stderr; we check exit codes instead.
$Repo = Split-Path -Parent $PSScriptRoot
$Region = $Zone -replace '-[a-z]$', ''

function Write-Step($text) { Write-Host "`n==> $text" -ForegroundColor Cyan }
function Stop-Deploy($text) { Write-Host "`nERROR: $text" -ForegroundColor Red; exit 1 }

# The domain lives in one place: the production server URL of the web app.
$EnvProd = Join-Path $Repo 'apps\web\.env.production'
if (-not (Test-Path $EnvProd)) { Stop-Deploy "Missing $EnvProd. Create it with: VITE_DMEET_SERVER_URL=wss://<your-domain>/ws" }
$UrlLine = Get-Content $EnvProd | Where-Object { $_ -match '^\s*VITE_DMEET_SERVER_URL\s*=' } | Select-Object -First 1
if ($UrlLine -notmatch '=\s*wss://([^/:\s]+)') { Stop-Deploy "VITE_DMEET_SERVER_URL in $EnvProd must look like wss://<your-domain>/ws" }
$Fqdn = $Matches[1].ToLower()
if ($Domain) {
  $given = $Domain.Trim().ToLower(); if ($given -notlike '*.*') { $given = "$given.duckdns.org" }
  if ($given -ne $Fqdn) { Stop-Deploy "-Domain $given doesn't match $Fqdn in apps/web/.env.production. Change the file, not the command." }
}
$Sub = $Fqdn -replace '\.duckdns\.org$', ''

# ---------------------------------------------------------------- Google Cloud CLI
function Find-Gcloud {
  $cmd = Get-Command gcloud -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  foreach ($dir in @("$env:LOCALAPPDATA\Google\Cloud SDK", "${env:ProgramFiles(x86)}\Google\Cloud SDK", "$env:ProgramFiles\Google\Cloud SDK")) {
    $p = Join-Path $dir 'google-cloud-sdk\bin\gcloud.cmd'
    if (Test-Path $p) { return $p }
  }
  return $null
}

$Gcloud = Find-Gcloud
if (-not $Gcloud) {
  Write-Step 'Installing the Google Cloud CLI (a setup window may open: accept the defaults)'
  winget install --id Google.CloudSDK -e --accept-source-agreements --accept-package-agreements
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
  $Gcloud = Find-Gcloud
  if (-not $Gcloud) { Stop-Deploy 'Google Cloud CLI not found after install. Install it from https://cloud.google.com/sdk/docs/install, open a new PowerShell window, and run this script again.' }
}

function Invoke-Gcloud {
  & $Gcloud @args
  if ($LASTEXITCODE -ne 0) { Stop-Deploy "gcloud $($args -join ' ') failed (see the message above)." }
}
function Test-Gcloud { & $Gcloud @args *> $null; return ($LASTEXITCODE -eq 0) }
function Get-Gcloud { $out = & $Gcloud @args 2> $null; if ($LASTEXITCODE -eq 0 -and $out) { return ([string]$out).Trim() }; return '' }

Write-Step 'Signing in to Google Cloud'
if (-not (Get-Gcloud auth list --filter=status:ACTIVE '--format=value(account)')) {
  Write-Host 'A browser window opens: sign in with the Google account that has the free trial.'
  Invoke-Gcloud auth login
}

if (-not $Project) { $Project = Get-Gcloud config get-value project }
if (-not $Project) { $Project = Get-Gcloud projects list '--format=value(projectId)' --limit=1 }
if (-not $Project) { Stop-Deploy 'No Google Cloud project found. Open https://console.cloud.google.com once, then run this again.' }
Invoke-Gcloud config set project $Project --quiet
Write-Host "Project: $Project   Zone: $Zone   Domain: $Fqdn"

Write-Step 'Enabling Compute Engine (first time takes a minute)'
Invoke-Gcloud services enable compute.googleapis.com

# ---------------------------------------------------------------- IP, firewall, VM
Write-Step 'Static IP address'
if (-not (Test-Gcloud compute addresses describe dmeet-ip --region=$Region)) {
  Invoke-Gcloud compute addresses create dmeet-ip --region=$Region
}
$Ip = Get-Gcloud compute addresses describe dmeet-ip --region=$Region '--format=value(address)'
if (-not $Ip) { Stop-Deploy 'Could not read the static IP address.' }
Write-Host "IP: $Ip"

Write-Step 'Firewall rules'
if (-not (Test-Gcloud compute firewall-rules describe dmeet-web)) {
  Invoke-Gcloud compute firewall-rules create dmeet-web --network=default --direction=INGRESS --action=ALLOW `
    '--rules=tcp:80,tcp:443' --target-tags=dmeet --source-ranges=0.0.0.0/0
}
if (-not (Test-Gcloud compute firewall-rules describe dmeet-media)) {
  Invoke-Gcloud compute firewall-rules create dmeet-media --network=default --direction=INGRESS --action=ALLOW `
    '--rules=tcp:3478,udp:443,udp:3478,udp:20000-41000' --target-tags=dmeet --source-ranges=0.0.0.0/0
}

Write-Step "Virtual machine '$VmName'"
$Status = Get-Gcloud compute instances describe $VmName --zone=$Zone '--format=value(status)'
if (-not $Status) {
  Invoke-Gcloud compute instances create $VmName --zone=$Zone --machine-type=$MachineType `
    --image-family=ubuntu-2404-lts-amd64 --image-project=ubuntu-os-cloud `
    --boot-disk-size=20GB --boot-disk-type=pd-balanced --tags=dmeet --address=$Ip
} elseif ($Status -ne 'RUNNING') {
  Invoke-Gcloud compute instances start $VmName --zone=$Zone
} else {
  Write-Host 'Already running.'
}

# ---------------------------------------------------------------- domain
if ($DuckDnsToken -and $Fqdn -like '*.duckdns.org') {
  Write-Step "Pointing $Fqdn at $Ip"
  try {
    $r = Invoke-RestMethod "https://www.duckdns.org/update?domains=$Sub&token=$DuckDnsToken&ip=$Ip"
  } catch { $r = $_.Exception.Message }
  if ("$r".Trim() -ne 'OK') { Stop-Deploy "DuckDNS said '$r'. Check the subdomain exists on duckdns.org and the token is right." }
  Write-Host 'OK'
} else {
  Write-Step "Checking $Fqdn points at $Ip"
  $dns = (Resolve-DnsName $Fqdn -Type A -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress } | Select-Object -First 1).IPAddress
  if ($dns -ne $Ip) {
    Stop-Deploy "$Fqdn points at '$dns', not $Ip. Run again with -DuckDnsToken <token>, or fix the IP on duckdns.org."
  }
  Write-Host 'OK'
}

# ---------------------------------------------------------------- pack and upload
Write-Step 'Packing the project'
$Work = Join-Path $env:TEMP 'dmeet-deploy'
New-Item -ItemType Directory -Force $Work | Out-Null
Push-Location $Repo
# Windows' own tar (bsdtar). Git's GNU tar may come first on PATH and reads "C:\..." as a remote host.
& "$env:SystemRoot\System32\tar.exe" -czf (Join-Path $Work 'dmeet.tgz') --exclude=node_modules --exclude=dist --exclude=tests/e2e/shots --exclude=.claude --exclude=*.local .
$tarExit = $LASTEXITCODE
Pop-Location
if ($tarExit -ne 0) { Stop-Deploy 'Packing failed.' }

$Remote = @'
#!/usr/bin/env bash
set -euo pipefail
sudo mkdir -p /opt/dmeet
sudo tar -xzf /tmp/dmeet.tgz -C /opt/dmeet
sudo find /opt/dmeet/deploy /opt/dmeet/setup -name '*.sh' -exec sed -i 's/\r$//' {} +
if [ -x /opt/dmeet-streamhub/bin/dmeet-streamhub ] && [ -f /etc/dmeet/dmeet.env ]; then
  echo "==> Already installed: updating the app"
  sudo ARCHIVE=/tmp/dmeet.tgz DOMAIN=__DOMAIN__ bash /opt/dmeet/deploy/update.sh
else
  echo "==> First install (10-20 minutes)"
  sudo DOMAIN=__DOMAIN__ bash /opt/dmeet/deploy/install.sh
fi
'@
$Remote = ($Remote -replace "`r`n", "`n").Replace('__DOMAIN__', $Fqdn)
[IO.File]::WriteAllText((Join-Path $Work 'run.sh'), $Remote, (New-Object Text.UTF8Encoding $false))

Write-Step 'Waiting for the VM to accept SSH (the first time, gcloud makes an SSH key: leave any passphrase empty)'
$ready = $false
for ($i = 1; $i -le 12; $i++) {
  & $Gcloud compute ssh $VmName --zone=$Zone --quiet --strict-host-key-checking=no --command='echo ready' *> $null
  if ($LASTEXITCODE -eq 0) { $ready = $true; break }
  Write-Host "  not yet ($i/12)..."
  Start-Sleep -Seconds 10
}
if (-not $ready) { Stop-Deploy 'Could not connect to the VM over SSH. Wait a minute and run this script again.' }

Write-Step 'Uploading'
Push-Location $Work
& $Gcloud compute scp dmeet.tgz run.sh "${VmName}:/tmp/" --zone=$Zone --quiet --strict-host-key-checking=no
$scpExit = $LASTEXITCODE
Pop-Location
if ($scpExit -ne 0) { Stop-Deploy 'Upload failed.' }

Write-Step 'Installing on the VM (output below)'
Invoke-Gcloud compute ssh $VmName --zone=$Zone --quiet --strict-host-key-checking=no --command='bash /tmp/run.sh'

Write-Host "`n============================================================" -ForegroundColor Green
Write-Host " DMeet is live:  https://$Fqdn" -ForegroundColor Green
Write-Host " Health check:   https://$Fqdn/health"
Write-Host " Test it from your phone on mobile data before the demo."
Write-Host " To deploy new code later, run this same command again."
Write-Host "============================================================" -ForegroundColor Green
