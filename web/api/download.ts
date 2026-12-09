import { DOWNLOAD_FILES, hit } from './_counters.js'
import { allow, clientIp, fingerprint, LIMITS, windowKey } from './_guard.js'

/**
 * Counts a download and then hands the browser the real file from /downloads.
 *
 * One visitor adds one count per day, so pressing the button again or reloading the page
 * does not move the number. A prefetch or a link preview is ignored. The redirect always
 * happens: a count never blocks a download.
 */
export default async function handler(req: { method?: string; url?: string; headers?: any }, res: any): Promise<void> {
  res.setHeader('cache-control', 'no-store')
  const url = new URL(req.url ?? '/api/download', 'https://pcanywhere.vercel.app')
  const file = url.searchParams.get('file') ?? ''

  if (!DOWNLOAD_FILES.includes(file)) {
    res.status(404).json({ ok: false, error: 'unknown file' })
    return
  }

  const headers = req.headers ?? {}
  const purpose = String(headers['sec-purpose'] ?? headers['purpose'] ?? '').toLowerCase()
  const mode = String(headers['sec-fetch-mode'] ?? '').toLowerCase()
  // Browsers send sec-fetch-mode: navigate for a real click. Link previews and prefetches
  // report another mode or a purpose header, and must not add a count.
  // Safari on iOS reports no-cors for a download navigation, Chrome reports navigate.
  const isRealClick = !purpose.includes('prefetch') && (mode === '' || mode === 'navigate' || mode === 'no-cors')

  if (isRealClick) {
    // One visitor adds one count per day: only the first hit on today's key counts.
    const firstToday = await hit(`dl-visitor-${fingerprint(clientIp(req))}-${windowKey('day')}`)
    if (firstToday === 1) {
      const insideCeiling = await allow(`dl-hour-${windowKey('hour')}`, LIMITS.downloadsPerHour)
      if (insideCeiling) await hit('downloads')
    }
  }

  res.setHeader('location', `/downloads/${file}`)
  res.setHeader('content-disposition', `attachment; filename="${file}"`)
  res.status(302).end()
}
