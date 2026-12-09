import { get, hit } from './_counters.js'

/**
 * Called once by a host on its first start. The request carries no identifying data
 * beyond the app version. Hosts send it again only if the first attempt failed.
 * Set PCA_TELEMETRY=off to stop it.
 */
export default async function handler(req: { method?: string; body?: unknown }, res: any): Promise<void> {
  res.setHeader('access-control-allow-origin', '*')
  res.setHeader('cache-control', 'no-store')
  if (req.method === 'OPTIONS') {
    res.status(204).end()
    return
  }

  if (req.method === 'POST') {
    const installs = await hit('installs')
    res.status(installs === null ? 503 : 200).json({ ok: installs !== null, installs })
    return
  }

  const installs = await get('installs')
  res.status(200).json({ ok: installs !== null, installs })
}
