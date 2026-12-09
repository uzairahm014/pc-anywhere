import { DOWNLOAD_FILES, hit } from './_counters.js'

/** Counts a download and then hands the browser the real file from /downloads. */
export default async function handler(req: { method?: string; url?: string }, res: any): Promise<void> {
  res.setHeader('cache-control', 'no-store')
  const url = new URL(req.url ?? '/api/download', 'https://pcanywhere.vercel.app')
  const file = url.searchParams.get('file') ?? ''

  if (!DOWNLOAD_FILES.includes(file)) {
    res.status(404).json({ ok: false, error: 'unknown file' })
    return
  }

  // A failed count must never block the download.
  await hit('downloads')

  res.setHeader('location', `/downloads/${file}`)
  res.setHeader('content-disposition', `attachment; filename="${file}"`)
  res.status(302).end()
}
