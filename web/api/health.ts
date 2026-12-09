/* Vercel function: liveness for the public client. No host data lives here. */
export default function handler(req: { method?: string }, res: any): void {
  res.setHeader('cache-control', 'no-store')
  res.setHeader('access-control-allow-origin', '*')
  if (req.method === 'OPTIONS') {
    res.status(204).end()
    return
  }
  res.status(200).json({
    ok: true,
    service: 'PC ANYWHERE web',
    version: '1.0.0',
    time: new Date().toISOString(),
  })
}
