import { get, githubDownloads } from './_counters.js'

/**
 * Public usage numbers. Both values are counted, never invented:
 * - installs: one ping from a host on its first start (the host sends no data).
 * - downloads: clicks on this site's download links plus the GitHub release assets.
 */
export default async function handler(req: { method?: string }, res: any): Promise<void> {
  res.setHeader('cache-control', 'no-store')
  res.setHeader('access-control-allow-origin', '*')
  if (req.method === 'OPTIONS') {
    res.status(204).end()
    return
  }

  const [installs, siteDownloads, github] = await Promise.all([
    get('installs'),
    get('downloads'),
    githubDownloads(),
  ])

  const downloads = siteDownloads === null && github === null ? null : (siteDownloads ?? 0) + (github ?? 0)

  res.status(200).json({
    ok: true,
    installs,
    downloads,
    siteDownloads,
    githubDownloads: github,
    updated: new Date().toISOString(),
  })
}
