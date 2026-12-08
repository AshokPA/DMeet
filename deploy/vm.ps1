<#
.SYNOPSIS
  Start, stop or check the DMeet server (the Google Cloud VM).

.DESCRIPTION
  npm run server:start    start the VM; DMeet comes up by itself about 30 seconds later
  npm run server:stop     stop the VM to save credit (the static IP, data and setup are kept)
  npm run server:status   show whether it's running, and check DMeet's health

  While stopped, Google doesn't charge for the VM's CPU and memory. The disk and the
  reserved IP still cost a little, a few rupees a day, taken from the credit.
#>
param(
  [Parameter(Mandatory = $true, Position = 0)][ValidateSet('start', 'stop', 'status')][string]$Action,
  [string]$VmName = 'dmeet',
  [string]$Zone = 'asia-south1-a',
  # Your DuckDNS name, for the health check. Read from the VM's settings if left out.
  [string]$Domain
)

$ErrorActionPreference = 'Continue'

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
if (-not $Gcloud) { Write-Host 'Google Cloud CLI not found. Run deploy\deploy-gcloud.ps1 first.' -ForegroundColor Red; exit 1 }

function Get-Status { $s = & $Gcloud compute instances describe $VmName --zone=$Zone '--format=value(status)' 2> $null; return ([string]$s).Trim() }
function Get-Ip { $s = & $Gcloud compute instances describe $VmName --zone=$Zone '--format=value(networkInterfaces[0].accessConfigs[0].natIP)' 2> $null; return ([string]$s).Trim() }

function Test-Health {
  if (-not $Domain) {
    $d = & $Gcloud compute ssh $VmName --zone=$Zone --quiet --strict-host-key-checking=no --command='sudo head -1 /etc/caddy/Caddyfile' 2> $null
    $script:Domain = (([string]$d) -replace '\{', '').Trim()
  }
  if (-not $Domain) { Write-Host 'Could not find the domain. Pass -Domain dmeet.duckdns.org'; return }
  $name = if ($Domain -like '*.*') { $Domain } else { "$Domain.duckdns.org" }
  for ($i = 1; $i -le 12; $i++) {
    try {
      $h = Invoke-RestMethod "https://$name/health" -TimeoutSec 5
      Write-Host "DMeet: $($h.status)   media server: $($h.mediaServer)   people connected: $($h.clients)   meetings: $($h.meetings)" -ForegroundColor Green
      Write-Host "Open: https://$name"
      return
    } catch { Start-Sleep -Seconds 5 }
  }
  Write-Host "https://$name/health is not answering yet. Wait a minute and run: npm run server:status" -ForegroundColor Yellow
}

$status = Get-Status
if (-not $status) { Write-Host "VM '$VmName' not found in zone $Zone. Run deploy\deploy-gcloud.ps1 first." -ForegroundColor Red; exit 1 }

switch ($Action) {
  'start' {
    if ($status -eq 'RUNNING') { Write-Host 'The server is already running.' }
    else {
      Write-Host 'Starting the server...'
      & $Gcloud compute instances start $VmName --zone=$Zone
      if ($LASTEXITCODE -ne 0) { exit 1 }
      Write-Host 'Waiting for DMeet to come up...'
    }
    Test-Health
  }
  'stop' {
    if ($status -eq 'TERMINATED') { Write-Host 'The server is already stopped.'; break }
    Write-Host 'Stopping the server. Any meeting in progress ends.'
    & $Gcloud compute instances stop $VmName --zone=$Zone
    if ($LASTEXITCODE -ne 0) { exit 1 }
    Write-Host 'Stopped. Start it again with: npm run server:start' -ForegroundColor Green
  }
  'status' {
    $label = if ($status -eq 'TERMINATED') { 'stopped' } else { $status.ToLower() }
    Write-Host "Server: $label   IP: $(Get-Ip)"
    if ($status -eq 'RUNNING') { Test-Health }
  }
}
