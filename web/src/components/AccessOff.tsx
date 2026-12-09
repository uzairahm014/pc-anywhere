import { useState } from 'react'
import { Icon } from './Icon'
import { api } from '../lib/api'
import type { HostState } from '../lib/useHost'

/**
 * True when the host is reachable but refuses this phone, because the on/off switch in Settings is off.
 * Every other request answers 423, so each tab must show this instead of a generic error.
 */
export function isAccessOff(host: HostState): boolean {
  return host.info?.access?.enabled === false
}

export function AccessOff({ host }: { host: HostState }) {
  const [busy, setBusy] = useState(false)

  const turnOn = async () => {
    if (!host.session) return
    setBusy(true)
    try {
      await api(host.session, '/api/access', { method: 'POST', body: JSON.stringify({ enabled: true }) })
      await host.refresh()
    } catch {
      /* the card stays and says it again on the next refresh */
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fade-up">
      <div className="card" style={{ borderColor: 'rgba(255, 176, 32, 0.55)' }}>
        <div className="status-line">
          <span className="dot warn" /> Remote access is switched off
        </div>
        <p className="muted" style={{ fontSize: 13.5, margin: '10px 0 12px', lineHeight: 1.65 }}>
          The PC is awake and the host is running. It refuses every request from this phone until remote access is
          switched back on. Nothing is broken: this is the on/off switch in Settings.
        </p>
        <button className="btn primary block" onClick={() => void turnOn()} disabled={busy}>
          <Icon name="power" /> {busy ? 'Switching on…' : 'Switch remote access on'}
        </button>
      </div>
    </div>
  )
}
