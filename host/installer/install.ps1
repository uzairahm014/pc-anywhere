# PC ANYWHERE installer.
# Runs from the extracted setup package. One UAC prompt, then everything is configured.
param(
  [string]$InstallDir = "$env:ProgramFiles\PCAnywhere",
  [switch]$SkipSystem,
  [switch]$NoLaunch,
  [switch]$SkipSetup,
  [switch]$Quiet
)

$ErrorActionPreference = 'Continue'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$logFile = Join-Path $env:TEMP 'pcanywhere-install.log'

function Write-Step([string]$text) {
  Write-Host "  $text"
  Add-Content -Path $logFile -Value "$(Get-Date -Format o) $text"
}

function Test-Admin {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  $principal = New-Object Security.Principal.WindowsPrincipal($identity)
  return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

Write-Host ''
Write-Host '  PC ANYWHERE setup' -ForegroundColor Cyan
Write-Host '  -----------------'
Add-Content -Path $logFile -Value "=== install started $(Get-Date -Format o) ==="

if (-not $SkipSystem -and -not (Test-Admin)) {
  Write-Step 'Requesting administrator rights for the firewall rule…'
  $arguments = @(
    '-NoProfile',
    '-ExecutionPolicy', 'Bypass',
    '-File', "`"$PSCommandPath`"",
    '-InstallDir', "`"$InstallDir`""
  )
  try {
    Start-Process -FilePath 'powershell.exe' -ArgumentList $arguments -Verb RunAs -Wait
    Write-Step 'Administrator step finished.'
    exit 0
  } catch {
    Write-Step 'Administrator rights were declined. Continuing without firewall changes.'
  }
}

try {
  Write-Step "Installing to $InstallDir"
  New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null

  # Stop a previous instance so files can be replaced.
  Get-Process -Name 'PCAnywhere' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 400

  foreach ($file in @('PCAnywhere.exe', 'PCAnywhere.Helper.exe')) {
    $source = Join-Path $here $file
    if (Test-Path $source) {
      Copy-Item $source (Join-Path $InstallDir $file) -Force
      Write-Step "  installed $file"
    } else {
      Write-Step "  missing $file in the package"
    }
  }

  foreach ($extra in @('README.txt', 'uninstall.ps1')) {
    $source = Join-Path $here $extra
    if (Test-Path $source) { Copy-Item $source (Join-Path $InstallDir $extra) -Force }
  }

  $exe = Join-Path $InstallDir 'PCAnywhere.exe'
  if (-not (Test-Path $exe)) { throw "PCAnywhere.exe was not installed" }

  if (-not $SkipSystem) {
    Write-Step 'Adding firewall rules…'
    netsh advfirewall firewall delete rule name="PC ANYWHERE" | Out-Null
    netsh advfirewall firewall delete rule name="PC ANYWHERE WebRTC" | Out-Null
    netsh advfirewall firewall add rule name="PC ANYWHERE" dir=in action=allow protocol=TCP localport=8788,8789 profile=any | Out-Null
    netsh advfirewall firewall add rule name="PC ANYWHERE WebRTC" dir=in action=allow protocol=UDP localport=42000-42100 profile=any | Out-Null

    Write-Step 'Registering start at login…'
    $runKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
    if (-not (Test-Path $runKey)) { New-Item -Path $runKey -Force | Out-Null }
    Set-ItemProperty -Path $runKey -Name 'PCAnywhere' -Value "`"$exe`" --headless"
  }

  Write-Step 'Creating shortcuts…'
  $shell = New-Object -ComObject WScript.Shell
  $desktop = [Environment]::GetFolderPath('Desktop')
  $shortcut = $shell.CreateShortcut((Join-Path $desktop 'PCAnywhere.lnk'))
  $shortcut.TargetPath = $exe
  $shortcut.Arguments = '--open'
  $shortcut.WorkingDirectory = $InstallDir
  $shortcut.IconLocation = "$exe,0"
  $shortcut.Description = 'PC ANYWHERE host'
  $shortcut.Save()

  # Keep our own folder name so an unrelated product called "PC Anywhere" is never touched.
  $startMenu = Join-Path ([Environment]::GetFolderPath('Programs')) 'PCAnywhere'
  New-Item -ItemType Directory -Force -Path $startMenu | Out-Null
  $shortcut2 = $shell.CreateShortcut((Join-Path $startMenu 'PCAnywhere.lnk'))
  $shortcut2.TargetPath = $exe
  $shortcut2.Arguments = '--open'
  $shortcut2.WorkingDirectory = $InstallDir
  $shortcut2.Save()

  if (-not $SkipSetup) {
    Write-Step 'Detecting GPU, ffmpeg and Tailscale…'
    & $exe --setup --headless 2>&1 | ForEach-Object { Add-Content -Path $logFile -Value $_; if (-not $Quiet) { Write-Host "  $_" } }
  }

  if (-not $NoLaunch) {
    Write-Step 'Starting the host…'
    # Launch in the interactive user session, not elevated.
    Start-Process -FilePath 'explorer.exe' -ArgumentList "`"$exe`""
    Start-Sleep -Seconds 3
    Start-Process 'http://127.0.0.1:8788/'
  }

  Write-Host ''
  Write-Host '  Done. The PC panel shows a QR code for your phone.' -ForegroundColor Green
  Write-Host '  Panel: http://127.0.0.1:8788/' -ForegroundColor Green
  Write-Host '  Log:   ' -NoNewline; Write-Host $logFile
  Write-Host ''
} catch {
  Write-Step "Install failed: $($_.Exception.Message)"
  Write-Host "Setup failed. See $logFile" -ForegroundColor Red
  exit 1
}
