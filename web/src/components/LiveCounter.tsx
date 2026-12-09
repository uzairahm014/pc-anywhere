import { useEffect, useState } from 'react'

type Stats = {
  installs: number | null
  downloads: number | null
  updated?: string
}

/**
 * Live usage numbers from /api/stats. Every value is a real count. When the count is
 * still zero the band says so in words instead of showing an inflated number.
 */
export function LiveCounter({ compact = false }: { compact?: boolean }) {
  const [stats, setStats] = useState<Stats | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    const load = async () => {
      try {
        const res = await fetch('/api/stats', { headers: { accept: 'application/json' } })
        if (!res.ok) throw new Error(String(res.status))
        const body = (await res.json()) as Stats
        if (alive) {
          setStats(body)
          setFailed(false)
        }
      } catch {
        if (alive) setFailed(true)
      }
    }
    void load()
    const timer = window.setInterval(() => void load(), 30000)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [])

  const installs = stats?.installs ?? null
  const downloads = stats?.downloads ?? null
  const started = (installs ?? 0) + (downloads ?? 0) > 0

  return (
    <div className={`live-band ${compact ? 'compact' : ''}`}>
      <div className="live-head">
        <span className={`dot ${started ? 'ok live' : 'warn'}`} />
        <span>{started ? 'Live usage' : 'Just launched'}</span>
      </div>

      {!started && (
        <div className="muted tiny" style={{ lineHeight: 1.7, marginTop: 6 }}>
          {failed
            ? 'The counter cannot reach its store right now. The numbers come back when it does.'
            : 'No installs and no downloads yet. This number is counted, not guessed, so it is zero until someone installs the host.'}
        </div>
      )}

      {started && (
        <div className="live-grid">
          <div className="stat">
            <div className="k">PCs running it</div>
            <div className="v">{installs ?? '—'}</div>
          </div>
          <div className="stat">
            <div className="k">Downloads</div>
            <div className="v">{downloads ?? '—'}</div>
          </div>
          <div className="stat">
            <div className="k">Updated</div>
            <div className="v" style={{ fontSize: 13 }}>
              {stats?.updated ? new Date(stats.updated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}
            </div>
          </div>
        </div>
      )}

      {!compact && (
        <div className="muted tiny" style={{ lineHeight: 1.6, marginTop: 8 }}>
          One count per PC, so restarts and reinstalls do not add more. Downloads count once per visitor per day, plus
          the real GitHub release counts. No names, accounts or PC details are collected. These numbers are
          best-effort: the free counter store is public, so anyone who reads the source can write to it directly.
        </div>
      )}
    </div>
  )
}
