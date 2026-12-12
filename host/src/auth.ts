import fs from 'node:fs'
import type { Config, Device } from './config.js'
import { auditPath, saveConfig } from './config.js'
import { codeMatches, id, normalizeCode, now, pairingCode, sha256, timingSafeEqual } from './util.js'

export type AuditEntry = {
  t: number
  event: string
  deviceId?: string
  deviceName?: string
  ip?: string
  detail?: string
}

export type PairResult =
  | { ok: true; device: Device; token: string }
  | { ok: false; reason: string }

const PAIR_TTL_MS = 5 * 60 * 1000
const LOCKOUT_MS = 60 * 1000
/** Three wrong codes, then the host waits a minute before it takes another try. */
const MAX_TRIES = 3

export class Auth {
  private lockedUntil = 0
  private readonly maxAttempts: number

  constructor(
    private readonly cfg: Config,
    private readonly save: () => void = () => saveConfig(this.cfg),
  ) {
    this.maxAttempts = Math.min(MAX_TRIES, cfg.security.maxPairAttempts || MAX_TRIES)
  }

  newPairingCode(): { code: string; expiresAt: number } {
    const code = pairingCode()
    this.cfg.pairing = { code, expiresAt: now() + PAIR_TTL_MS, attempts: 0, createdAt: now() }
    this.save()
    return { code, expiresAt: this.cfg.pairing.expiresAt }
  }

  pairingActive(): boolean {
    return Boolean(this.cfg.pairing && this.cfg.pairing.expiresAt > now())
  }

  pairingInfo(): { active: boolean; expiresAt: number; code: string | null; waitSeconds: number } {
    const active = this.pairingActive()
    return {
      active,
      expiresAt: this.cfg.pairing?.expiresAt ?? 0,
      code: active ? (this.cfg.pairing?.code ?? null) : null,
      waitSeconds: Math.max(0, Math.ceil((this.lockedUntil - now()) / 1000)),
    }
  }

  /** Claims a one-time code. The token is returned once and stored only as a hash. */
  claim(input: { code: string; deviceName: string; platform: string; ip: string }): PairResult {
    if (this.lockedUntil > now()) {
      const seconds = Math.ceil((this.lockedUntil - now()) / 1000)
      this.audit({ event: 'pair.locked', ip: input.ip, detail: `retry in ${seconds}s` })
      return { ok: false, reason: `Too many wrong codes. Wait ${seconds} second(s) and try again.` }
    }
    const pairing = this.cfg.pairing
    if (!pairing || pairing.expiresAt < now()) {
      return { ok: false, reason: 'This pairing code expired. Create a new code on the PC.' }
    }
    if (!codeMatches(input.code, pairing.code)) {
      pairing.attempts += 1
      this.save()
      this.audit({ event: 'pair.failed', ip: input.ip, detail: `attempt ${pairing.attempts}` })
      if (pairing.attempts >= this.maxAttempts) {
        // The code stays valid: after the wait the same phone may try the same code again.
        pairing.attempts = 0
        this.lockedUntil = now() + LOCKOUT_MS
        this.save()
        this.audit({ event: 'pair.locked', ip: input.ip, detail: 'retry in 60s' })
        return { ok: false, reason: 'Too many wrong codes. Wait 60 seconds and try again.' }
      }
      return { ok: false, reason: 'Wrong pairing code.' }
    }
    if (!normalizeCode(input.deviceName)) return { ok: false, reason: 'Device name required.' }

    const secret = id(32)
    const device: Device = {
      id: id(9),
      name: input.deviceName.slice(0, 64),
      secretHash: sha256(secret),
      createdAt: now(),
      lastSeen: now(),
      lastIp: input.ip,
      platform: input.platform.slice(0, 64),
    }
    this.cfg.devices.push(device)
    this.cfg.pairing = null
    this.save()
    this.audit({ event: 'pair.success', deviceId: device.id, deviceName: device.name, ip: input.ip })
    return { ok: true, device, token: `${device.id}.${secret}` }
  }

  /** Verifies `deviceId.secret` against the stored hash. */
  verify(token: string | null | undefined): Device | null {
    if (!token) return null
    const trimmed = token.startsWith('Bearer ') ? token.slice(7) : token
    const dot = trimmed.indexOf('.')
    if (dot <= 0) return null
    const deviceId = trimmed.slice(0, dot)
    const secret = trimmed.slice(dot + 1)
    const device = this.cfg.devices.find((d) => d.id === deviceId && !d.revoked)
    if (!device) return null
    if (!timingSafeEqual(sha256(secret), device.secretHash)) return null
    device.lastSeen = now()
    return device
  }

  touch(device: Device, ip: string): void {
    device.lastSeen = now()
    if (ip && device.lastIp !== ip) device.lastIp = ip
    this.save()
  }

  revoke(deviceId: string): boolean {
    const device = this.cfg.devices.find((d) => d.id === deviceId)
    if (!device) return false
    device.revoked = true
    this.save()
    this.audit({ event: 'device.revoked', deviceId, deviceName: device.name })
    return true
  }

  revokeAll(): void {
    for (const d of this.cfg.devices) d.revoked = true
    this.save()
    this.audit({ event: 'device.revokedAll' })
  }

  devices(): Array<Omit<Device, 'secretHash'>> {
    return this.cfg.devices
      .filter((d) => !d.revoked)
      .map(({ secretHash: _secret, ...rest }) => rest)
  }

  audit(entry: Omit<AuditEntry, 't'>): void {
    const line: AuditEntry = { t: now(), ...entry }
    try {
      fs.appendFileSync(auditPath(), JSON.stringify(line) + '\n')
    } catch {
      /* audit file unavailable; never block a login on it */
    }
    if (this.cfg.devices.length > 50) this.pruneOldDevices()
  }

  private pruneOldDevices(): void {
    // Keep revoked devices out of the file once they are older than 30 days.
    const cutoff = now() - 30 * 24 * 3600 * 1000
    const kept = this.cfg.devices.filter((d) => !d.revoked || d.lastSeen > cutoff)
    if (kept.length !== this.cfg.devices.length) {
      this.cfg.devices = kept
      this.save()
    }
  }

  recentAudit(limit = 100): AuditEntry[] {
    try {
      const text = fs.readFileSync(auditPath(), 'utf8').trim()
      if (!text) return []
      return text
        .split('\n')
        .slice(-limit)
        .map((l) => {
          try {
            return JSON.parse(l) as AuditEntry
          } catch {
            return null
          }
        })
        .filter((x): x is AuditEntry => x !== null)
        .reverse()
    } catch {
      return []
    }
  }
}
