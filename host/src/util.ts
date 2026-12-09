import crypto from 'node:crypto'
import path from 'node:path'
import fs from 'node:fs'

export function id(bytes = 16): string {
  return crypto.randomBytes(bytes).toString('base64url')
}

export function sha256(value: string | Buffer): string {
  return crypto.createHash('sha256').update(value).digest('hex')
}

export function hmac(key: string, value: string): string {
  return crypto.createHmac('sha256', key).update(value).digest('base64url')
}

export function timingSafeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a)
  const bb = Buffer.from(b)
  if (ab.length !== bb.length) return false
  return crypto.timingSafeEqual(ab, bb)
}

export function now(): number {
  return Date.now()
}

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

/** Pairing code: 8 characters, no look-alike letters, easy to type on a phone. */
export function pairingCode(length = 8): string {
  const bytes = crypto.randomBytes(length)
  let out = ''
  for (let i = 0; i < length; i++) out += ALPHABET[bytes[i] % ALPHABET.length]
  return `${out.slice(0, 4)}-${out.slice(4)}`
}

export function normalizeCode(input: string): string {
  return input.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function codeMatches(a: string, b: string): boolean {
  return timingSafeEqual(normalizeCode(a), normalizeCode(b))
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function ensureDir(dir: string): string {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  return dir
}

/** Resolve a client-supplied path and refuse anything outside the allowed roots. */
export function resolveInsideRoots(input: string, roots: string[]): string | null {
  if (!input) return null
  const candidate = path.resolve(input.replace(/\//g, '\\'))
  const normalize = (value: string) => path.resolve(value).replace(/[\\/]+$/, '').toLowerCase()
  const target = normalize(candidate)
  for (const root of roots) {
    const resolvedRoot = normalize(root)
    if (target === resolvedRoot) return candidate
    if (target.startsWith(resolvedRoot + path.sep)) return candidate
  }
  return null
}

export function listDrives(): string[] {
  const drives: string[] = []
  for (let c = 65; c <= 90; c++) {
    const root = `${String.fromCharCode(c)}:\\`
    try {
      if (fs.existsSync(root)) drives.push(root)
    } catch {
      /* drive not ready */
    }
  }
  return drives
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`
}

export function hostname(): string {
  return process.env.COMPUTERNAME || process.env.HOSTNAME || 'windows-pc'
}
