import { get, hit } from './_counters.js'
import { allow, clientIp, fingerprint, LIMITS, windowKey } from './_guard.js'

type Body = { version?: unknown; platform?: unknown; id?: unknown }

/**
 * Counts one install per PC.
 *
 * The host sends `id`: a hash of its Windows machine id (or of its config install id when
 * the registry cannot be read). The same call from the same PC returns counted:false, so a
 * restart, a second copy or a reinstall cannot add a number. One address can add at most
 * three new PCs per day, which stops a loop in a script.
 *
 * The request carries the app version, the platform name and that hash. No name, no PC
 * name, no address in clear text. Set PCA_TELEMETRY=off to stop it.
 */
export default async function handler(req: { method?: string; body?: unknown; headers?: unknown }, res: any): Promise<void> {
  res.setHeader('access-control-allow-origin', '*')
  res.setHeader('cache-control', 'no-store')
  if (req.method === 'OPTIONS') {
    res.status(204).end()
    return
  }

  if (req.method !== 'POST') {
    const installs = await get('installs')
    res.status(200).json({ ok: installs !== null, installs })
    return
  }

  const body = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as Body
  const rawId = typeof body.id === 'string' ? body.id.trim().toLowerCase() : ''
  if (!/^[0-9a-f]{16,64}$/.test(rawId)) {
    res.status(400).json({ ok: false, error: 'missing or invalid install id' })
    return
  }

  // The first hit on this key is the only one that reaches the public number. A PC that
  // is already known never reaches the address limit, so retries cost nothing.
  const firstForThisPc = await hit(`inst-pc-${fingerprint(rawId)}`)
  if (firstForThisPc === null) {
    res.status(503).json({ ok: false, error: 'counter store unavailable' })
    return
  }

  if (firstForThisPc > 1) {
    res.status(200).json({ ok: true, counted: false, installs: await get('installs') })
    return
  }

  const address = fingerprint(clientIp(req))
  const insideLimit = await allow(`inst-ip-${address}-${windowKey('day')}`, LIMITS.installsPerAddressPerDay)
  if (!insideLimit) {
    res.status(429).json({ ok: false, error: 'too many new installs from this address today' })
    return
  }

  const value = await hit('installs')
  res.status(200).json({ ok: true, counted: value !== null, installs: value })
}
