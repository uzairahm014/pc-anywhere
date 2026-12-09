# PC ANYWHERE uninstaller. Removes the app, the autostart entry and the firewall rules.
# Your pairing data in %LOCALAPPDATA%\PCAnywhere stays unless you pass -PurgeData.
param(
  [string]$InstallDir = "$env:ProgramFiles\PCAnywhere",
  [switch]$PurgeData,
  [switch]$Quiet
)

function Test-Admin {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  $principal = New-Object Security.Principal.WindowsPrincipal($identity)
  return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

if (-not (Test-Admin)) {
  $arguments = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"", '-InstallDir', "`"$InstallDir`"")
  if ($PurgeData) { $arguments += '-PurgeData' }
  try {
    Start-Process -FilePath 'powershell.exe' -ArgumentList $arguments -Verb RunAs -Wait
    exit 0
  } catch {
    Write-Host 'Administrator rights are needed to remove firewall rules.'
  }
}

Write-Host '  Removing PC ANYWHERE…' -ForegroundColor Cyan

Get-Process -Name 'PCAnywhere', 'PCAnywhere.Helper' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 500

$runKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
if (Test-Path $runKey) { Remove-ItemProperty -Path $runKey -Name 'PCAnywhere' -ErrorAction SilentlyContinue }

netsh advfirewall firewall delete rule name="PC ANYWHERE" | Out-Null
netsh advfirewall firewall delete rule name="PC ANYWHERE WebRTC" | Out-Null

# Only remove shortcuts that point at our own binary. Never touch a differently named product.
$shell = New-Object -ComObject WScript.Shell
foreach ($lnk in @(
  (Join-Path ([Environment]::GetFolderPath('Desktop')) 'PCAnywhere.lnk'),
  (Join-Path ([Environment]::GetFolderPath('Programs')) 'PCAnywhere\PCAnywhere.lnk')
)) {
  if (Test-Path $lnk) {
    $target = $shell.CreateShortcut($lnk).TargetPath
    if ($target -like '*PCAnywhere.exe') { Remove-Item $lnk -Force -ErrorAction SilentlyContinue }
  }
}
$startMenuDir = Join-Path ([Environment]::GetFolderPath('Programs')) 'PCAnywhere'
if (Test-Path $startMenuDir) {
  $left = @(Get-ChildItem $startMenuDir -ErrorAction SilentlyContinue)
  if ($left.Count -eq 0) { Remove-Item $startMenuDir -Recurse -Force -ErrorAction SilentlyContinue }
}

if (Test-Path $InstallDir) {
  # The host binary may still be locked for a moment.
  Start-Sleep -Milliseconds 600
  Remove-Item $InstallDir -Recurse -Force -ErrorAction SilentlyContinue
}

if ($PurgeData) {
  Remove-Item (Join-Path $env:LOCALAPPDATA 'PCAnywhere') -Recurse -Force -ErrorAction SilentlyContinue
  Write-Host '  Pairing data removed.'
}

Write-Host '  Uninstalled. Your PC is unchanged otherwise.' -ForegroundColor Green
