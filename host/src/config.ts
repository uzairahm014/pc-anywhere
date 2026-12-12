import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { ensureDir, hostname, id } from './util.js'

export type Device = {
  id: string
  name: string
  secretHash: string
  createdAt: number
  lastSeen: number
  lastIp: string
  platform: string
  /** When the token stops working. It moves forward on every use. */
  expiresAt?: number
  revoked?: boolean
}

export type StreamSettings = {
  codec: 'h264' | 'hevc' | 'av1'
  fps: number
  bitrateMbps: number
  monitor: number
  /** 'native' keeps the monitor resolution; 'fit' letterboxes to the phone aspect. */
  fit: 'native' | 'fit'
  /** Picture height the phone asked for last: 720, 1080, or 0 for the screen's own size. */
  height?: number
  audio: boolean
  audioDelayMs: number
}

export type TlsSettings = {
  /** self-signed | files | tailscale | cloudflare */
  mode: 'self-signed' | 'files' | 'tailscale' | 'cloudflare'
  certFile: string | null
  keyFile: string | null
  publicUrl: string | null
  cloudflareUrl: string | null
  /** True when `tailscale serve` publishes this host on https://<name>.ts.net */
  tailscaleServe?: boolean
  trusted?: boolean
}

export type Config = {
  version: 1
  hostName: string
  installId: string
  httpPort: number
  httpsPort: number
  devices: Device[]
  pairing: {
    code: string
    expiresAt: number
    attempts: number
    createdAt: number
  } | null
  tls: TlsSettings
  stream: StreamSettings
  security: {
    sessionHours: number
    allowedOrigins: string[]
    maxPairAttempts: number
    requireConfirmation: boolean
    lockOnFailedAttempts: number
  }
  network: {
    stun: string[]
    turn: { urls: string; username: string; credential: string } | null
  }
  ffmpegPath: string | null
  autoStart: boolean
  firstRunComplete: boolean
  viewerUrl: string
  /** Off means the host refuses every remote request until it is switched on again. */
  access: { enabled: boolean }
}

export const DEFAULT_VIEWER = 'https://pcanywhere.vercel.app'

export function dataDir(): string {
  if (process.env.PCA_DATA_DIR) return process.env.PCA_DATA_DIR
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
  return path.join(base, 'PCAnywhere')
}

export function configPath(): string {
  return path.join(dataDir(), 'config.json')
}

export function defaultConfig(): Config {
  return {
    version: 1,
    hostName: hostname(),
    installId: id(12),
    httpPort: 8788,
    httpsPort: 8789,
    devices: [],
    pairing: null,
    tls: {
      mode: 'self-signed',
      certFile: null,
      keyFile: null,
      publicUrl: null,
      cloudflareUrl: null,
    },
    stream: {
      codec: 'h264',
      fps: 60,
      bitrateMbps: 24,
      monitor: 0,
      fit: 'native',
      height: 0,
      audio: true,
      audioDelayMs: 0,
    },
    security: {
      sessionHours: 24 * 30,
      allowedOrigins: [DEFAULT_VIEWER, 'http://localhost:5173', 'http://127.0.0.1:5173'],
      maxPairAttempts: 3,
      requireConfirmation: true,
      lockOnFailedAttempts: 8,
    },
    network: {
      stun: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'],
      turn: null,
    },
    ffmpegPath: null,
    autoStart: true,
    firstRunComplete: false,
    viewerUrl: DEFAULT_VIEWER,
    access: { enabled: true },
  }
}

export function loadConfig(): Config {
  ensureDir(dataDir())
  const file = configPath()
  if (!fs.existsSync(file)) {
    const cfg = defaultConfig()
    applyEnv(cfg)
    saveConfig(cfg)
    return cfg
  }
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<Config>
    // Merge with defaults so a new release can add fields without breaking old files.
    const base = defaultConfig()
    return applyEnv({
      ...base,
      ...raw,
      tls: { ...base.tls, ...(raw.tls ?? {}) },
      stream: { ...base.stream, ...(raw.stream ?? {}) },
      security: { ...base.security, ...(raw.security ?? {}) },
      network: { ...base.network, ...(raw.network ?? {}) },
      access: { ...base.access, ...(raw.access ?? {}) },
      devices: raw.devices ?? [],
    })
  } catch {
    const cfg = defaultConfig()
    saveConfig(cfg)
    return cfg
  }
}

function applyEnv(cfg: Config): Config {
  if (process.env.PCA_HTTP_PORT) cfg.httpPort = Number(process.env.PCA_HTTP_PORT)
  if (process.env.PCA_HTTPS_PORT) cfg.httpsPort = Number(process.env.PCA_HTTPS_PORT)
  if (process.env.PCA_VIEWER_URL) cfg.viewerUrl = process.env.PCA_VIEWER_URL
  if (process.env.PCA_HOST_NAME) cfg.hostName = process.env.PCA_HOST_NAME
  return cfg
}

export function saveConfig(cfg: Config): void {
  ensureDir(dataDir())
  const file = configPath()
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2), { mode: 0o600 })
  fs.renameSync(tmp, file)
}

export function auditPath(): string {
  return path.join(dataDir(), 'audit.jsonl')
}
export function logPath(): string {
  return path.join(dataDir(), 'logs', 'host.log')
}
export function certDir(): string {
  return ensureDir(path.join(dataDir(), 'tls'))
}
export function uploadDir(): string {
  return ensureDir(path.join(dataDir(), 'incoming'))
}
