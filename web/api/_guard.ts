/**
 * Abuse protection for the public counters.
 *
 * The counts must stay honest, so every write is limited:
 * - one install per PC (the host sends a hash of its Windows machine id, so a restart or a
 *   reinstall of the app no longer adds a second count),
 * - a few new PCs per address per day,
 * - one download count per visitor per day, plus a hard ceiling per hour.
 *
 * The limits live in the same free counter store as the numbers, so they work across
 * serverless instances. Nothing here stores an address: addresses are salted and hashed,
 * and the hash is used only as a bucket name.
 */
import crypto from 'node:crypto'
import { hit } from './_counters.js'

const SALT = process.env.PCA_COUNTER_SALT ?? 'pcanywhere-usage-v2'

/** First address in the proxy chain, or 'unknown' when the request has no address. */
export function clientIp(req: any): string {
  const raw = String(req?.headers?.['x-forwarded-for'] ?? req?.headers?.['x-real-ip'] ?? '')
  const first = raw.split(',')[0]?.trim() ?? ''
  return first || 'unknown'
}

/** A salted hash: short, stable for one input, and not reversible to the input. */
export function fingerprint(value: string): string {
  return crypto.createHash('sha256').update(`${SALT}|${value}`).digest('hex').slice(0, 24)
}

export function windowKey(unit: 'hour' | 'day', at: number = Date.now()): string {
  const stamp = new Date(at).toISOString().slice(0, 13).replace(/[-:T]/g, '')
  return unit === 'hour' ? stamp : stamp.slice(0, 8)
}

/**
 * Add one to a bucket and report whether this request is still inside the limit.
 * A store that cannot answer lets the request through: a real user must never be blocked
 * because a counter service is down. The count is skipped in that case by the caller.
 */
export async function allow(key: string, limit: number): Promise<boolean> {
  const used = await hit(key)
  if (used === null) return true
  return used <= limit
}

export const LIMITS = {
  installsPerAddressPerDay: 3,
  downloadsPerAddressPerDay: 3,
  downloadsPerHour: 400,
}
