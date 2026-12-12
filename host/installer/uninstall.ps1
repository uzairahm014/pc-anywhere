# PC ANYWHERE uninstaller. Removes the app, the tray shortcut, the Start menu entry, the
# Windows uninstall entry and the firewall rules. Your pairings in %LOCALAPPDATA%\PCAnywhere
# stay unless you pass -PurgeData.
param(
  [string]$InstallDir = "$env:LOCALAPPDATA\Programs\PCAnywhere",
  [switch]$PurgeData,
  [switch]$Quiet
)

$logFile = Join-Path $env:TEMP 'pcanywhere-install.log'
function Write-Step([string]$text) {
  if (-not $Quiet) { Write-Host "  $text" }
  Add-Content -Path $logFile -Value "$(Get-Date -Format o) $text"
}

Add-Content -Path $logFile -Value "=== uninstall started $(Get-Date -Format o) ==="

Write-Step 'Stopping the host and the tray…'
Get-Process -Name 'PCAnywhere', 'PCAnywhere.Helper' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 700

# The Run key is only there when the owner ticked "Start with Windows".
$runKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
if (Test-Path $runKey) {
  Remove-ItemProperty -Path $runKey -Name 'PCAnywhere' -ErrorAction SilentlyContinue
  Remove-ItemProperty -Path $runKey -Name 'PCAnywhereHost' -ErrorAction SilentlyContinue
}

# The uninstall entry in Windows > Settings > Apps.
Remove-Item 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\PCAnywhere' -Recurse -Force -ErrorAction SilentlyContinue

# Only remove shortcuts that point at our own files. Never touch another product.
$shell = New-Object -ComObject WScript.Shell
$startMenu = Join-Path ([Environment]::GetFolderPath('Programs')) 'PCAnywhere'
foreach ($lnk in @(
  (Join-Path $startMenu 'PC ANYWHERE.lnk'),
  (Join-Path $startMenu 'Uninstall PC ANYWHERE.lnk'),
  (Join-Path ([Environment]::GetFolderPath('Desktop')) 'PCAnywhere.lnk')
)) {
  if (Test-Path $lnk) { Remove-Item $lnk -Force -ErrorAction SilentlyContinue }
}
if (Test-Path $startMenu) {
  $left = @(Get-ChildItem $startMenu -ErrorAction SilentlyContinue)
  if ($left.Count -eq 0) { Remove-Item $startMenu -Recurse -Force -ErrorAction SilentlyContinue }
}

# Firewall rules need administrator. A per-user install usually has none, so this may not run.
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Write-Step 'Removing the firewall rules…'
  netsh advfirewall firewall delete rule name="PC ANYWHERE" | Out-Null
  netsh advfirewall firewall delete rule name="PC ANYWHERE WebRTC" | Out-Null
}

if (Test-Path $InstallDir) {
  # The host binary may still be locked for a moment.
  Start-Sleep -Milliseconds 800
  Remove-Item $InstallDir -Recurse -Force -ErrorAction SilentlyContinue
}

if ($PurgeData) {
  Remove-Item (Join-Path $env:LOCALAPPDATA 'PCAnywhere') -Recurse -Force -ErrorAction SilentlyContinue
  Write-Step 'Pairing data removed.'
}

$leftover = Test-Path $InstallDir
$keyLeft = Test-Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\PCAnywhere'
$menuLeft = Test-Path $startMenu
Write-Step "Uninstalled. Folder left: $leftover · uninstall entry left: $keyLeft · Start menu folder left: $menuLeft"
if (-not $Quiet) {
  Write-Host '  Uninstalled. Your PC is unchanged otherwise.' -ForegroundColor Green
}
