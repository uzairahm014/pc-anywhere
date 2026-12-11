import { useState } from 'react'
import { Icon } from './Icon'
import { api, type Session } from '../lib/api'

type Monitor = { index: number; width: number; height: number; primary?: boolean }

type Share = { code: string; link: string; expiresAt: number }

/**
 * Share one display with another device. The other device pairs with its own one-time code, so
 * it gets its own token that this PC can revoke. Nothing is opened to the internet here: the
 * link points at the same host address this phone already uses.
 */
export function ShareScreen({ session, monitors }: { session: Session; monitors: Monitor[] }) {
  const [monitor, setMonitor] = useState(monitors.find((m) => m.primary)?.index ?? 0)
  const [share, setShare] = useState<Share | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const create = async () => {
    setBusy(true)
    setError(null)
    setCopied(false)
    try {
      const result = await api<Share>(session, '/api/pair/new', { method: 'POST' })
      setShare(result)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const copy = async () => {
    if (!share) return
    try {
      await navigator.clipboard.writeText(share.link)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setError('Safari did not let the page copy the link. Select the link and copy it by hand.')
    }
  }

  const minutes = share ? Math.max(1, Math.round((share.expiresAt - Date.now()) / 60000)) : 0

  return (
    <div className="card">
      <div className="card-head">
        <h2>Share this screen</h2>
        <span className="pill">other devices</span>
      </div>
      <p className="muted tiny" style={{ margin: '0 0 12px', lineHeight: 1.7 }}>
        Let a second phone, tablet or laptop watch this PC. It gets its own code, and you can remove it
        again in Settings.
      </p>

      {monitors.length > 1 && (
        <div className="field">
          <label htmlFor="pca-share-monitor">Display to share</label>
          <select
            id="pca-share-monitor"
            className="input"
            value={monitor}
            onChange={(e) => setMonitor(Number(e.target.value))}
          >
            {monitors.map((m) => (
              <option key={m.index} value={m.index}>
                Display {m.index + 1} · {m.width} × {m.height}
                {m.primary ? ' · primary' : ''}
              </option>
            ))}
          </select>
        </div>
      )}

      <button className="btn primary block" onClick={() => void create()} disabled={busy}>
        <Icon name="plus" /> {busy ? 'Making a code…' : share ? 'Make a new code' : 'Create a share code'}
      </button>

      {share && (
        <div style={{ marginTop: 14 }}>
          <div className="tiny muted">Code for the other device</div>
          <div className="mono" style={{ fontSize: 26, letterSpacing: 4, fontWeight: 700, margin: '4px 0 10px' }}>
            {share.code}
          </div>
          <div className="tiny muted">Link</div>
          <div className="mono tiny" style={{ wordBreak: 'break-all', margin: '4px 0 10px', color: 'var(--accent)' }}>
            {share.link}
          </div>
          <div className="btn-row">
            <button className="btn sm" onClick={() => void copy()}>
              <Icon name={copied ? 'check' : 'copy'} /> {copied ? 'Copied' : 'Copy link'}
            </button>
            <button className="btn sm ghost" onClick={() => void create()} disabled={busy}>
              <Icon name="refresh" /> New code
            </button>
          </div>
          <div className="tiny muted" style={{ marginTop: 10, lineHeight: 1.7 }}>
            Open the link on the other device, type the code, then tap Open my desktop. It sees Display{' '}
            {monitor + 1}. The code works once and ends in {minutes} minute{minutes === 1 ? '' : 's'}.
          </div>
        </div>
      )}

      {error && <div className="notice warn-notice" style={{ marginTop: 12 }}>{error}</div>}

      <div className="tiny muted" style={{ marginTop: 12, lineHeight: 1.7 }}>
        The other device needs the same address this phone uses: the Tailscale name or the LAN address.
        A device on mobile data needs Tailscale on both sides.
      </div>
    </div>
  )
}
