/**
 * ICE servers for the phone. STUN is free and always available. TURN credentials
 * come from environment variables and are never committed. Without them this
 * returns STUN only, and the client says so instead of pretending a relay exists.
 */
declare const process: { env: Record<string, string | undefined> }

export default function handler(req: { method?: string }, res: any): void {
  res.setHeader('cache-control', 'no-store')
  res.setHeader('access-control-allow-origin', '*')
  if (req.method === 'OPTIONS') {
    res.status(204).end()
    return
  }
  const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
  ]
  const turnUrl = process.env.TURN_URL
  if (turnUrl) {
    iceServers.push({
      urls: turnUrl,
      username: process.env.TURN_USERNAME ?? '',
      credential: process.env.TURN_CREDENTIAL ?? '',
    })
  }
  res.status(200).json({ iceServers, relay: Boolean(turnUrl) })
}
