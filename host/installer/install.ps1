# PC ANYWHERE installer.
# Runs from the extracted setup package. A per-user install, so Windows asks for no administrator.
# Start with Windows is off unless the owner ticks it. -Quiet installs with no window and no start.
param(
  [string]$InstallDir = "$env:LOCALAPPDATA\Programs\PCAnywhere",
  [switch]$Quiet,
  [switch]$NoLaunch,
  [switch]$StartWithWindows
)

$ErrorActionPreference = 'Continue'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$logFile = Join-Path $env:TEMP 'pcanywhere-install.log'
$version = '1.0.0'

function Write-Step([string]$text) {
  if (-not $Quiet) { Write-Host "  $text" }
  Add-Content -Path $logFile -Value "$(Get-Date -Format o) $text"
}

function Invoke-Host([string]$arguments) {
  # Start-Process with a wait limit: a console program that runs from a pipeline can hold the
  # pipe open, and the setup would then never end.
  $process = Start-Process -FilePath $exe -ArgumentList $arguments -PassThru -WindowStyle Hidden
  if (-not $process.WaitForExit(60000)) { $process.Kill() }
}

function Test-Admin {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  $principal = New-Object Security.Principal.WindowsPrincipal($identity)
  return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Content -Path $logFile -Value "=== install started $(Get-Date -Format o) ==="

try {
  Write-Step "Installing to $InstallDir"
  New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null

  # Stop a previous instance so the files can be replaced.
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
  if (-not (Test-Path $exe)) { throw 'PCAnywhere.exe was not installed' }

  # The firewall rule needs administrator. Without it the host still runs on this PC, and the
  # setup card in the panel says what is missing.
  if (Test-Admin) {
    Write-Step 'Adding the firewall rules…'
    netsh advfirewall firewall delete rule name="PC ANYWHERE" | Out-Null
    netsh advfirewall firewall delete rule name="PC ANYWHERE WebRTC" | Out-Null
    netsh advfirewall firewall add rule name="PC ANYWHERE" dir=in action=allow protocol=TCP localport=8788,8789 profile=any | Out-Null
    netsh advfirewall firewall add rule name="PC ANYWHERE WebRTC" dir=in action=allow protocol=UDP localport=42000-42100 profile=any | Out-Null
  } else {
    Write-Step 'No administrator here, so the firewall rules wait. The panel says how to add them.'
  }

  Write-Step 'Creating the Start menu entry...'
  $shell = New-Object -ComObject WScript.Shell
  $startMenu = Join-Path ([Environment]::GetFolderPath('Programs')) 'PCAnywhere'
  New-Item -ItemType Directory -Force -Path $startMenu | Out-Null
  $shortcut = $shell.CreateShortcut((Join-Path $startMenu 'PC ANYWHERE.lnk'))
  $shortcut.TargetPath = $exe
  $shortcut.Arguments = '--minimised'
  $shortcut.WorkingDirectory = $InstallDir
  $shortcut.IconLocation = "$exe,0"
  $shortcut.Description = 'PC ANYWHERE host and tray'
  $shortcut.Save()

  $uninstall = $shell.CreateShortcut((Join-Path $startMenu 'Uninstall PC ANYWHERE.lnk'))
  $uninstall.TargetPath = 'powershell.exe'
  $uninstall.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $InstallDir 'uninstall.ps1')`" -Quiet"
  $uninstall.WorkingDirectory = $InstallDir
  $uninstall.Description = 'Remove PC ANYWHERE from this PC'
  $uninstall.Save()

  # Windows > Settings > Apps shows this entry and runs the same uninstaller.
  Write-Step 'Registering the uninstall entry...'
  $key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\PCAnywhere'
  New-Item -Path $key -Force | Out-Null
  Set-ItemProperty -Path $key -Name 'DisplayName' -Value 'PC ANYWHERE'
  Set-ItemProperty -Path $key -Name 'DisplayVersion' -Value $version
  Set-ItemProperty -Path $key -Name 'Publisher' -Value 'PC ANYWHERE'
  Set-ItemProperty -Path $key -Name 'InstallLocation' -Value $InstallDir
  Set-ItemProperty -Path $key -Name 'DisplayIcon' -Value "$exe,0"
  Set-ItemProperty -Path $key -Name 'UninstallString' -Value "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $InstallDir 'uninstall.ps1')`""
  Set-ItemProperty -Path $key -Name 'QuietUninstallString' -Value "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $InstallDir 'uninstall.ps1')`" -Quiet"
  New-ItemProperty -Path $key -Name 'NoModify' -Value 1 -PropertyType DWord -Force | Out-Null
  New-ItemProperty -Path $key -Name 'NoRepair' -Value 1 -PropertyType DWord -Force | Out-Null

  # The owner's power plan stays as it is: an installer does not change system settings with no word.
  $env:PCA_SETUP_KEEP_POWER = '1'
  $env:PCA_SETUP_KEEP_AUTOSTART = '1'
  Write-Step 'Detecting the GPU, ffmpeg and Tailscale...'
  # --setup prints the result and returns. It must not be given --headless, which goes on to run
  # the host. The output goes to a file, because a pipe waits for the helper process to close it.
  $setupOut = Join-Path $env:TEMP 'pcanywhere-setup-check.log'
  $setupErr = Join-Path $env:TEMP 'pcanywhere-setup-check.err'
  $check = Start-Process -FilePath $exe -ArgumentList '--setup' -PassThru -WindowStyle Hidden -RedirectStandardOutput $setupOut -RedirectStandardError $setupErr
  if (-not $check.WaitForExit(180000)) { $check.Kill(); Write-Step 'The setup check took too long and was stopped.' }
  if (Test-Path $setupOut) { Get-Content $setupOut | ForEach-Object { Add-Content -Path $logFile -Value $_ } }
  Get-Process -Name 'PCAnywhere', 'PCAnywhere.Helper' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

  if (-not $StartWithWindows) { Invoke-Host '--startup off' }

  if ($Quiet) {
    # A quiet install starts nothing, so a script can start the host by itself.
    if ($StartWithWindows) { Invoke-Host '--startup on' }
    Write-Step 'Quiet install finished.'
    exit 0
  }

  # The only question the owner answers: start it now, and start it with Windows.
  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -AssemblyName System.Drawing
  $form = New-Object System.Windows.Forms.Form
  $form.Text = "PC ANYWHERE $version is installed"
  $form.Width = 440
  $form.Height = 210
  $form.StartPosition = 'CenterScreen'
  $form.FormBorderStyle = 'FixedDialog'
  $form.MaximizeBox = $false
  $form.MinimizeBox = $false
  $form.TopMost = $true

  $title = New-Object System.Windows.Forms.Label
  $title.Text = 'The host and the tray are on this PC.'
  $title.Left = 16; $title.Top = 14; $title.Width = 390; $title.Height = 20
  $form.Controls.Add($title)

  $tickNow = New-Object System.Windows.Forms.CheckBox
  $tickNow.Text = 'Start PC ANYWHERE now (the tray icon shows)'
  $tickNow.Left = 16; $tickNow.Top = 44; $tickNow.Width = 390; $tickNow.Height = 24
  $tickNow.Checked = -not $NoLaunch
  $form.Controls.Add($tickNow)

  $tickBoot = New-Object System.Windows.Forms.CheckBox
  $tickBoot.Text = 'Start PC ANYWHERE with Windows (not needed for a first look)'
  $tickBoot.Left = 16; $tickBoot.Top = 72; $tickBoot.Width = 390; $tickBoot.Height = 24
  $tickBoot.Checked = $false
  $form.Controls.Add($tickBoot)

  $note = New-Object System.Windows.Forms.Label
  $note.Text = 'Panel: http://127.0.0.1:8788/  -  uninstall from the Start menu'
  $note.Left = 16; $note.Top = 100; $note.Width = 400; $note.Height = 20
  $form.Controls.Add($note)

  $ok = New-Object System.Windows.Forms.Button
  $ok.Text = 'Done'
  $ok.Left = 330; $ok.Top = 128; $ok.Width = 78; $ok.Height = 28
  $ok.DialogResult = [System.Windows.Forms.DialogResult]::OK
  $form.AcceptButton = $ok
  $form.Controls.Add($ok)

  $cancel = New-Object System.Windows.Forms.Button
  $cancel.Text = 'Cancel'
  $cancel.Left = 244; $cancel.Top = 128; $cancel.Width = 78; $cancel.Height = 28
  $cancel.DialogResult = [System.Windows.Forms.DialogResult]::Cancel
  $form.CancelButton = $cancel
  $form.Controls.Add($cancel)

  $answer = $form.ShowDialog()
  if ($answer -ne [System.Windows.Forms.DialogResult]::OK) {
    # Cancel leaves the PC as it was: the files and the entries this run made are removed again.
    # The owner's data in %LOCALAPPDATA%\PCAnywhere is never touched here.
    Write-Step 'Cancel: removing what setup just wrote...'
    & (Join-Path $InstallDir 'uninstall.ps1') -Quiet -InstallDir $InstallDir
    Write-Step 'Cancel: nothing is installed.'
    exit 0
  }

  if ($tickBoot.Checked) {
    Invoke-Host '--startup on'
    Write-Step 'Start with Windows: on.'
  } else {
    Invoke-Host '--startup off'
    Write-Step 'Start with Windows: off.'
  }

  if ($tickNow.Checked) {
    Write-Step 'Starting the host and the tray...'
    Start-Process -FilePath $exe -ArgumentList '--minimised'
    for ($i = 0; $i -lt 40; $i++) {
      Start-Sleep -Milliseconds 500
      try {
        $health = Invoke-RestMethod -Uri 'http://127.0.0.1:8788/health' -TimeoutSec 2
        if ($health.ok) { Write-Step 'The host answers on http://127.0.0.1:8788/'; break }
      } catch { }
    }
    Start-Process 'http://127.0.0.1:8788/'
  }

  Write-Step 'Install finished.'
} catch {
  Write-Step "Install failed: $($_.Exception.Message)"
  if (-not $Quiet) {
    Add-Type -AssemblyName System.Windows.Forms
    [void][System.Windows.Forms.MessageBox]::Show("Setup failed. See $logFile", 'PC ANYWHERE')
  }
  exit 1
}
