param(
  [Parameter(Mandatory=$true)][string]$ApiKey,
  [string]$ApiUrl = "https://nexo-cloud.vercel.app",
  [string]$ServerId = $env:COMPUTERNAME,
  [string]$InstallDir = "$env:ProgramData\NexoAgent"
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
Copy-Item -Force ".\agents\nexo-agent.js" "$InstallDir\nexo-agent.js"

$node = (Get-Command node).Source
$agent = Join-Path $InstallDir "nexo-agent.js"
$command = "`$env:NEXO_API_URL='$ApiUrl'; `$env:NEXO_API_KEY='$ApiKey'; `$env:NEXO_SERVER_ID='$ServerId'; & '$node' '$agent'"
$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -Command $command"
$trigger = New-ScheduledTaskTrigger -AtStartup
$principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -RunLevel Highest
Register-ScheduledTask -TaskName "NexoAgent" -Action $action -Trigger $trigger -Principal $principal -Force
Start-ScheduledTask -TaskName "NexoAgent"
Write-Host "NexoAgent scheduled task installed and started."
