/**
 * Shared counters for the public site. The store is a free public counter service that
 * needs no account: https://abacus.jasoncameron.dev. These values are real hits, not
 * seeded numbers. If the store is unreachable the callers return null and the page says
 * "unavailable" instead of showing a made-up value.
 */

const BASE = 'https://abacus.jasoncameron.dev'
/**
 * v2 is a fresh namespace for the deduplicated counters. The v1 numbers came from
 * unauthenticated clicks during testing and are not repeated here.
 */
const NAMESPACE = process.env.PCA_COUNTER_NS ?? 'pcanywhere-usage-v2'
const REPO = 'uzairahm014/pc-anywhere'

async function read(path: string): Promise<unknown | null> {
  try {
    const res = await fetch(`${BASE}${path}`, { signal: AbortSignal.timeout(4000) })
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

/**
 * Add one to a counter and return the new value, or null if the store is down.
 * Calling it on a key that was never used returns 1, which is how the guard spots a
 * first-time install or a first download from one visitor.
 */
export async function hit(key: string): Promise<number | null> {
  const body = (await read(`/hit/${NAMESPACE}/${key}`)) as { value?: number } | null
  return typeof body?.value === 'number' ? body.value : null
}

/** Read a counter without changing it. A counter that was never hit counts as 0. */
export async function get(key: string): Promise<number | null> {
  try {
    const res = await fetch(`${BASE}/get/${NAMESPACE}/${key}`, { signal: AbortSignal.timeout(4000) })
    if (res.status === 404) return 0
    if (!res.ok) return null
    const body = (await res.json()) as { value?: number }
    return typeof body.value === 'number' ? body.value : null
  } catch {
    return null
  }
}

/** Real download counts of the GitHub release assets, cached for five minutes. */
let ghCache: { at: number; value: number | null } = { at: 0, value: null }

export async function githubDownloads(): Promise<number | null> {
  if (Date.now() - ghCache.at < 5 * 60 * 1000) return ghCache.value
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases`, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'pcanywhere-site' },
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) return ghCache.value
    const releases = (await res.json()) as Array<{ assets?: Array<{ download_count?: number }> }>
    let total = 0
    for (const release of releases) for (const asset of release.assets ?? []) total += asset.download_count ?? 0
    ghCache = { at: Date.now(), value: total }
    return total
  } catch {
    return ghCache.value
  }
}

export const DOWNLOAD_FILES = [
  'PC-Anywhere-1.0.0-Setup.exe',
  'PC-Anywhere-1.0.0-windows-x64.zip',
  'PCAnywhere-unsigned.ipa',
  'SHA256SUMS.txt',
]

export const SITE = 'https://pcanywhere.vercel.app'
