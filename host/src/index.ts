#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { Auth } from './auth.js'
import { Helper } from './helper.js'
import { StreamPipeline } from './stream.js'
import { FileService } from './files.js'
import { AppService } from './apps.js'
import { TerminalSession } from './terminal.js'
import { Host } from './server.js'
import { Logger } from './logger.js'
import { dataDir, loadConfig, logPath, saveConfig, type Config } from './config.js'
import { selfSigned, fromFiles, tailscaleCert, type TlsMaterial } from './certs.js'
import { findFfmpeg } from './ffmpeg.js'
import { lanAddresses, reachableAddresses, tailscaleStatus } from './network.js'
import { startTray } from './tray.js'
import { Setup } from './setup.js'
import { setStartup } from './startup.js'
import { qrTerminal, pairLink } from './qr.js'
import { installFingerprint } from './identity.js'

const VERSION = '1.0.0'
const isPkg = typeof (process as unknown as { pkg?: unknown }).pkg !== 'undefined'

function packageRoot(): string {
  // pkg puts the bundle in a snapshot; real files (helper exe, ffmpeg) sit next to the binary.
  if (isPkg) return path.dirname(process.execPath)
  return path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..')
}

function helperPath(): string {
  const root = packageRoot()
  const candidates = [
    path.join(root, 'PCAnywhere.Helper.exe'),
    path.join(root, 'helper', 'PCAnywhere.Helper.exe'),
    path.join(root, 'bin', 'PCAnywhere.Helper.exe'),
  ]
  return candidates.find((p) => fs.existsSync(p)) ?? candidates[0]
}

function banner(hostName: string): void {
  const line = '─'.repeat(64)
  console.log(`\n\x1b[38;5;39m${line}\x1b[0m`)
  console.log('  \x1b[1mPC ANYWHERE\x1b[0m  ·  remote desktop, gaming and files from any browser')
  console.log(`  host: \x1b[1m${hostName}\x1b[0m   version ${VERSION}`)
  console.log(`\x1b[38;5;39m${line}\x1b[0m\n`)
}

/**
 * One count per PC, so the site can show real usage. The request carries the app version,
 * the platform name and a salted hash of the Windows machine id. The hash makes a repeat
 * start, a second copy or a reinstall count once, and it cannot be turned back into the
 * machine id. No name, PC name, address or file is sent.
 * Set PCA_TELEMETRY=off to stop it, and the host never contacts the site again.
 *
 * The marker is a file, not a config field: the server rewrites config.json during a
 * session and would drop a field set here.
 */
async function reportInstall(cfg: Config): Promise<void> {
  if (process.env.PCA_TELEMETRY === 'off') return
  const marker = path.join(dataDir(), 'install-reported')
  if (fs.existsSync(marker)) return
  try {
    const res = await fetch(`${cfg.viewerUrl}/api/installs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ version: VERSION, platform: process.platform, id: installFingerprint(cfg.installId) }),
      signal: AbortSignal.timeout(5000),
    })
    if (res.ok) fs.writeFileSync(marker, new Date().toISOString(), 'utf8')
  } catch {
    // Offline or blocked. It is retried on the next start.
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2)
  const flags = new Set(args.filter((a) => a.startsWith('--')))
  const cfg = loadConfig()
  const log = new Logger(logPath(), (process.env.PCA_LOG_LEVEL as 'info') ?? 'info').child('host')
  // `--minimised` starts the host with no window for daily use: the start-at-login switch and the
  // tray icon use it. The banner is skipped because nobody sees it.
  const minimised = flags.has('--minimised')

  if (!minimised) banner(cfg.hostName)
  void reportInstall(cfg)

  const exePath = isPkg ? process.execPath : path.join(packageRoot(), 'dist', 'index.js')

  if (flags.has('--setup') || flags.has('--install')) {
    const setup = new Setup(cfg, log, exePath)
    const steps = await setup.run(true)
    saveConfig(cfg)
    console.log('\nSetup result:')
    for (const step of steps) {
      const mark = step.status === 'ok' ? '✔' : step.status === 'fixed' ? '✔' : step.status === 'manual' ? '!' : '✖'
      console.log(`  ${mark} ${step.label.padEnd(26)} ${step.detail}`)
    }
    console.log('\n' + Setup.summary(steps) + '\n')
    if (!flags.has('--headless')) return
  }

  // The installer uses this: `--startup on` writes the sign-in entry, `--startup off` removes it.
  if (flags.has('--startup')) {
    const on = args.includes('on')
    const state = await setStartup(on, exePath)
    console.log(`Start with Windows: ${state.enabled ? 'on' : 'off'} (${state.key})`)
    return
  }

  const ffmpeg = findFfmpeg(cfg.ffmpegPath)
  if (ffmpeg) cfg.ffmpegPath = ffmpeg
  if (!ffmpeg) {
    console.error('ffmpeg with NVENC was not found. Run: winget install Gyan.FFmpeg, then start PC ANYWHERE again.')
  }

  const helper = new Helper(helperPath(), log)
  helper.start()

  const auth = new Auth(cfg)
  const stream = new StreamPipeline(ffmpeg ?? 'ffmpeg', helper, log)
  // `--tone` plays a quiet 440 Hz tone in place of the room sound, so the phone can prove that
  // sound really arrives. It is off unless the flag is given.
  stream.tone = flags.has('--tone')
  if (stream.tone) log.warn('sound test mode: the audio is a quiet 440 Hz tone, not the room')
  const files = new FileService()
  const apps = new AppService(helper, log)
  const terminal = new TerminalSession(log)

  const ts = await tailscaleStatus()
  let tls: TlsMaterial | null = null
  if (cfg.tls.mode === 'files') {
    tls = fromFiles(cfg.tls.certFile, cfg.tls.keyFile)
    if (!tls) log.warn('configured TLS files are missing; falling back to a self-signed certificate')
  }
  if (!tls && cfg.tls.mode === 'tailscale' && ts.dnsName) {
    tls = await tailscaleCert(ts.dnsName, log)
  }
  if (!tls) {
    const ips = [...ts.ips]
    tls = selfSigned(cfg.hostName, ips)
  }
  log.info(`TLS mode: ${tls.source}${tls.trusted ? ' (trusted by the phone)' : ' (self-signed: the phone warns once)'}`)

  const host = new Host({
    cfg,
    auth,
    helper,
    stream,
    files,
    apps,
    terminal,
    log,
    version: VERSION,
    tls: { key: tls.key, cert: tls.cert },
    tlsSource: tls.source,
    ffmpeg: ffmpeg ?? 'ffmpeg',
    installPath: exePath,
    // Every network card by default. `--local-only` keeps both ports on this PC.
    bindHost: flags.has('--local-only') ? '127.0.0.1' : '0.0.0.0',
  })

  const ports = await host.start()
  const tsAfter = await tailscaleStatus()
  const urls = reachableAddresses({ httpsPort: ports.https || cfg.httpsPort, tailscale: tsAfter, tunnelUrl: cfg.tls.cloudflareUrl })

  if (minimised) {
    const tray = startTray(`http://127.0.0.1:${ports.http}/`)
    log.info(tray ? 'minimised start: tray icon started' : 'minimised start: the tray icon could not start')
  }

  if (!auth.pairingActive()) auth.newPairingCode()
  const pairing = auth.pairingInfo()
  const primary = cfg.tls.publicUrl ?? urls[0]?.url ?? `https://127.0.0.1:${ports.https}`
  const link = pairLink(cfg.viewerUrl, primary, pairing.code ?? '')

  console.log(`  State       \x1b[32monline\x1b[0m`)
  console.log(
    `  Bind        ${host.bindHost}${host.bindHost === '0.0.0.0' ? ' (every network card)' : ' (this PC only)'} · TCP ${ports.http}, ${ports.https || cfg.httpsPort}`,
  )
  if (host.bindHost === '0.0.0.0') {
    for (const address of lanAddresses()) {
      if (address.startsWith('169.254')) continue
      console.log(`  Listen      http://${address}:${ports.http}/`)
    }
  }
  console.log(`  Panel       http://127.0.0.1:${ports.http}/`)
  console.log(`  HTTPS       ${primary}`)
  console.log(`  Pair code   \x1b[1m${pairing.code ?? '----'}\x1b[0m   (expires ${new Date(pairing.expiresAt).toLocaleTimeString()})`)
  if (!tls.trusted) {
    console.log('  \x1b[33mNote\x1b[0m       the certificate is self-signed. Enable Tailscale HTTPS for a clean certificate.')
  }
  console.log('\n  Open this link on the iPhone (Camera app reads the code):')
  console.log(`  \x1b[36m${link}\x1b[0m\n`)
  try {
    console.log(await qrTerminal(link))
  } catch {
    /* the link is enough */
  }
  console.log('\n  Press Ctrl+C to stop.\n')

  const shutdown = async (signal: string) => {
    log.info(`shutting down (${signal})`)
    await host.stop()
    helper.stop()
    process.exit(0)
  }
  process.on('SIGINT', () => void shutdown('SIGINT'))
  process.on('SIGTERM', () => void shutdown('SIGTERM'))
  process.on('uncaughtException', (err) => log.error('uncaught exception', err.stack ?? String(err)))
  process.on('unhandledRejection', (err) => log.error('unhandled rejection', String(err)))

  // Keep the tailnet view fresh so the panel shows the current address.
  setInterval(() => void host.refreshTailscale(true), 60_000)

  if (flags.has('--open')) {
    spawn('cmd', ['/c', 'start', '', `http://127.0.0.1:${ports.http}/`], { windowsHide: true, detached: true })
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
