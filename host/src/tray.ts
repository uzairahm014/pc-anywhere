import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { dataDir } from './config.js'

/**
 * A tray icon for the minimised start, made with Windows' own PowerShell and .NET classes, so
 * nothing new has to be installed. The icon has two menu items: open the panel, and stop the host.
 * The tray is a window, so it only works in a signed-in desktop session.
 */
export function startTray(panelUrl: string, ownerPid: number = process.pid): boolean {
  if (process.platform !== 'win32') return false
  const script = path.join(dataDir(), 'pcanowhere-tray.ps1')
  try {
    fs.writeFileSync(script, TRAY_SCRIPT, 'utf8')
    // Anything the tray reports goes to a file, because it has no window of its own.
    const fd = fs.openSync(path.join(dataDir(), 'tray.log'), 'a')
    const child = spawn(
      'powershell.exe',
      // -STA is required: the tray classes are COM objects and fail in a multi-threaded apartment.
      ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', script, '-Url', panelUrl, '-OwnerPid', String(ownerPid)],
      // Not detached: a detached child of a console program exits at once on this machine.
      { windowsHide: true, stdio: ['ignore', fd, fd] },
    )
    child.on('error', (error) => {
      try {
        fs.appendFileSync(path.join(dataDir(), 'tray.log'), `spawn failed: ${error.message}\n`)
      } catch {
        // nothing else to do
      }
    })
    return child.pid !== undefined
  } catch {
    return false
  }
}

const TRAY_SCRIPT = `param([string]$Url,[int]$OwnerPid)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Write-Output "tray script started for $Url (host $OwnerPid)"
$icon = New-Object System.Windows.Forms.NotifyIcon
$icon.Icon = [System.Drawing.SystemIcons]::Application
$icon.Text = 'PC ANYWHERE'
$menu = New-Object System.Windows.Forms.ContextMenuStrip
$open = $menu.Items.Add('Open the panel')
$open.add_Click({ Start-Process $Url })
$stop = $menu.Items.Add('Stop PC ANYWHERE')
$stop.add_Click({
  Stop-Process -Id $OwnerPid -Force -ErrorAction SilentlyContinue
  $icon.Visible = $false
  [System.Windows.Forms.Application]::Exit()
})
$icon.ContextMenuStrip = $menu
$icon.add_DoubleClick({ Start-Process $Url })
$icon.Visible = $true
# A message loop needs a form or an application context. Without one, Run() returns at once.
$context = New-Object System.Windows.Forms.ApplicationContext
[System.Windows.Forms.Application]::Run($context)
`
