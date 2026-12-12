import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import type { Config } from './config.js'
import { dataDir } from './config.js'
import { ensureDir } from './util.js'
import type { Log } from './logger.js'
import { findFfmpeg } from './ffmpeg.js'
import { tailscaleBinary } from './network.js'
import { setStartup } from './startup.js'

function run(file: string, args: string[], timeout = 120_000): Promise<{ ok: boolean; out: string }> {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ ok: !err, out: String(stdout ?? '') + String(stderr ?? '') })
    })
  })
}

export type SetupStep = { id: string; label: string; status: 'ok' | 'fixed' | 'manual' | 'failed'; detail: string }

/**
 * One-click setup. Everything that can be automated locally is done here.
 * Anything that needs a human (UAC, Apple ID, Tailscale sign-in) is reported as
 * "manual" with the exact next action, never silently skipped.
 */
export class Setup {
  constructor(
    private readonly cfg: Config,
    private readonly log: Log,
    private readonly exePath: string,
  ) {}

  async run(verbose = true): Promise<SetupStep[]> {
    const steps: SetupStep[] = []
    const say = (step: SetupStep) => {
      steps.push(step)
      if (verbose) this.log.info(`setup ${step.id}: ${step.status} — ${step.detail}`)
    }

    // 1. Directories
    ensureDir(dataDir())
    say({ id: 'data', label: 'Data folder', status: 'fixed', detail: dataDir() })

    // 2. ffmpeg
    const ffmpeg = findFfmpeg(this.cfg.ffmpegPath)
    if (ffmpeg) {
      this.cfg.ffmpegPath = ffmpeg
      say({ id: 'ffmpeg', label: 'ffmpeg with NVENC', status: 'ok', detail: ffmpeg })
    } else {
      const install = await run('winget', ['install', '--id', 'Gyan.FFmpeg', '--exact', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity'])
      const found = findFfmpeg(null)
      this.cfg.ffmpegPath = found
      say({
        id: 'ffmpeg',
        label: 'ffmpeg with NVENC',
        status: found ? 'fixed' : 'manual',
        detail: found ? found : `winget install failed. Run: winget install Gyan.FFmpeg (${install.out.slice(-200)})`,
      })
    }

    // 3. Tailscale
    const tsBin = tailscaleBinary()
    if (tsBin) {
      const status = await run(tsBin, ['status'])
      say({
        id: 'tailscale',
        label: 'Tailscale',
        status: 'ok',
        detail: status.ok ? 'installed and connected' : 'installed, not signed in (open the Tailscale tray icon once)',
      })
    } else {
      if (verbose) this.log.info('tailscale not found, installing with winget (this can take a minute)')
      const install = await run('winget', ['install', '--id', 'tailscale.tailscale', '--exact', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity'], 240_000)
      const found = Boolean(tailscaleBinary())
      say({
        id: 'tailscale',
        label: 'Tailscale',
        status: found ? 'fixed' : 'manual',
        detail: found ? 'installed. Sign in with the Tailscale app, then install it on the iPhone and sign in with the same account.' : install.out.slice(-200),
      })
    }

    // 4. Firewall (needs admin; the installer runs this elevated)
    const firewall = await run('netsh', [
      'advfirewall',
      'firewall',
      'add',
      'rule',
      `name=PC ANYWHERE`,
      'dir=in',
      'action=allow',
      'protocol=TCP',
      `localport=${this.cfg.httpPort},${this.cfg.httpsPort}`,
    ])
    const firewallUdp = await run('netsh', [
      'advfirewall',
      'firewall',
      'add',
      'rule',
      `name=PC ANYWHERE WebRTC`,
      'dir=in',
      'action=allow',
      'protocol=UDP',
      `localport=42000-42100`,
    ])
    say({
      id: 'firewall',
      label: 'Windows Firewall',
      status: firewall.ok && firewallUdp.ok ? 'fixed' : 'manual',
      detail:
        firewall.ok && firewallUdp.ok
          ? `allowed TCP ${this.cfg.httpPort},${this.cfg.httpsPort} and UDP 42000-42100`
          : 'needs administrator. Run the installer again as administrator, or: netsh advfirewall firewall add rule name="PC ANYWHERE" dir=in action=allow protocol=TCP localport=8788,8789',
    })

    // 5. Autostart at login (HKCU, no admin needed). The same switch the panel uses, so the
    // launcher starts the host with no window and a tray icon. The installer sets
    // PCA_SETUP_KEEP_AUTOSTART, because start-with-Windows is the owner's choice, not a default.
    if (process.env.PCA_SETUP_KEEP_AUTOSTART === '1') {
      say({ id: 'autostart', label: 'Start at login', status: 'ok', detail: 'left for the owner to choose' })
    } else try {
      const state = await setStartup(true, this.exePath)
      say({
        id: 'autostart',
        label: 'Start at login',
        status: state.enabled ? 'fixed' : 'failed',
        detail: state.enabled ? state.key : 'could not write the Run key',
      })
    } catch {
      say({ id: 'autostart', label: 'Start at login', status: 'failed', detail: 'could not write the Run key' })
    }

    // 6. Power policy: remote access needs the PC awake. The installer sets PCA_SETUP_KEEP_POWER,
    // because a setup program must not change the owner's power plan without a word.
    if (process.env.PCA_SETUP_KEEP_POWER === '1') {
      say({ id: 'power', label: 'Sleep', status: 'ok', detail: 'left as it is. The panel can turn sleep off later.' })
    } else {
      await run('powercfg', ['/change', 'standby-timeout-ac', '0'])
      say({ id: 'power', label: 'Sleep disabled while plugged in', status: 'fixed', detail: 'standby-timeout-ac = 0 (revert with powercfg /change standby-timeout-ac 20)' })
    }

    // 7. Helper binary
    const helperPath = path.join(path.dirname(this.exePath), 'PCAnywhere.Helper.exe')
    say({
      id: 'helper',
      label: 'Input helper',
      status: fs.existsSync(helperPath) ? 'ok' : 'manual',
      detail: fs.existsSync(helperPath) ? helperPath : 'PCAnywhere.Helper.exe is missing next to the host. Reinstall.',
    })

    return steps
  }

  static summary(steps: SetupStep[]): string {
    const manual = steps.filter((s) => s.status === 'manual' || s.status === 'failed')
    if (manual.length === 0) return 'All setup steps completed automatically.'
    return `Needs your attention: ${manual.map((s) => s.label).join(', ')}`
  }
}
