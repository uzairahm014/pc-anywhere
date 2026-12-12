import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { dataDir } from './config.js'

/** The place Windows reads at sign-in for this user. No administrator rights are needed. */
export const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'
export const RUN_VALUE = 'PCAnywhere'

export type StartupState = {
  enabled: boolean
  /** The exact registry path of the value: key and value name. */
  key: string
  /** What Windows runs at sign-in. */
  command: string
  /** The launcher file that starts the host with no window. */
  launcher: string
}

export function launcherPath(): string {
  return path.join(dataDir(), 'pcanowhere-silent.vbs')
}

export function startupCommand(): string {
  return `wscript.exe "${launcherPath()}"`
}

function reg(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile('reg', args, { windowsHide: true }, (error, stdout) => {
      if (error) reject(error)
      else resolve(String(stdout))
    })
  })
}

export async function startupState(): Promise<StartupState> {
  let enabled = false
  try {
    const out = await reg(['query', RUN_KEY, '/v', RUN_VALUE])
    enabled = out.includes(RUN_VALUE)
  } catch {
    enabled = false
  }
  return { enabled, key: `${RUN_KEY}\\${RUN_VALUE}`, command: startupCommand(), launcher: launcherPath() }
}

/**
 * Write or remove the Run value. The value starts a vbs launcher with window state 0, because a
 * console program would otherwise show a black window at every sign-in.
 */
export async function setStartup(enabled: boolean, exePath: string): Promise<StartupState> {
  if (enabled) {
    const exe = exePath.replace(/"/g, '')
    // A packaged install runs the .exe. A copy started from source has a .js file, so the
    // launcher runs that file with the same Node program that is running now.
    const launch = /\.exe$/i.test(exe)
      ? `"""${exe}"" --minimised"`
      : `"""${process.execPath.replace(/"/g, '')}"" ""${exe}"" --minimised"`
    fs.writeFileSync(
      launcherPath(),
      `' PC ANYWHERE. Written by the host when "Start when Windows starts" is on.\r\n` +
        `CreateObject("WScript.Shell").Run ${launch}, 0, False\r\n`,
      'utf8',
    )
    await reg(['add', RUN_KEY, '/v', RUN_VALUE, '/t', 'REG_SZ', '/d', startupCommand(), '/f'])
  } else {
    try {
      await reg(['delete', RUN_KEY, '/v', RUN_VALUE, '/f'])
    } catch {
      // The value was already gone, which is the state the caller wants.
    }
    fs.rmSync(launcherPath(), { force: true })
  }
  return startupState()
}
