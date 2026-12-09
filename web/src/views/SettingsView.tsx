import { useEffect, useState } from 'react'
import { Icon, Logo } from '../components/Icon'
import { ConfirmSheet } from '../components/Sheet'
import { api, type AuditEntry, type DeviceInfo, type Session } from '../lib/api'
import { relativeTime } from '../lib/format'
import type { HostState } from '../lib/useHost'

export function SettingsView({ host }: { host: HostState }) {
  const session = host.session as Session
  const [fps, setFps] = useState(host.info?.stream.fps ?? 60)
  const [bitrate, setBitrate] = useState(host.info?.stream.bitrateMbps ?? 24)
  const [fit, setFit] = useState(false)
  const [audio, setAudio] = useState(true)
  const [monitor, setMonitor] = useState(0)
  const [devices, setDevices] = useState<DeviceInfo[]>([])
  const [audit, setAudit] = useState<AuditEntry[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  const [revokeTarget, setRevokeTarget] = useState<DeviceInfo | null>(null)
  const [powerTarget, setPowerTarget] = useState<string | null>(null)
  const [access, setAccess] = useState(host.info?.access?.enabled ?? true)
  const [serveBusy, setServeBusy] = useState(false)

  const load = async () => {
    try {
      const [d, a] = await Promise.all([
        api<{ devices: DeviceInfo[] }>(session, '/api/devices'),
        api<{ entries: AuditEntry[] }>(session, '/api/audit'),
      ])
      setDevices(d.devices)
      setAudit(a.entries)
    } catch {
      /* host offline */
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (host.info?.stream) {
      setFps(host.info.stream.fps)
      setBitrate(host.info.stream.bitrateMbps)
      setAudio(host.info.stream.audioPackets >= 0 ? true : true)
    }
  }, [host.info?.stream.fps, host.info?.stream.bitrateMbps])

  const saveStream = async (patch: Record<string, unknown>) => {
    try {
      await api(session, '/api/config', { method: 'PATCH', body: JSON.stringify({ stream: patch }) })
      setNotice('Saved')
      window.setTimeout(() => setNotice(null), 1400)
    } catch (err) {
      setNotice((err as Error).message)
    }
  }

  const enableServe = async () => {
    setServeBusy(true)
    try {
      const result = await api<{ ok: boolean; detail: string }>(session, '/api/net/tailscale-serve', { method: 'POST' })
      setNotice(result.ok ? 'Tailscale HTTPS is on: a trusted certificate, no browser warning.' : result.detail)
    } catch (err) {
      setNotice((err as Error).message)
    } finally {
      setServeBusy(false)
    }
  }

  const toggleAccess = async () => {
    const next = !access
    try {
      const result = await api<{ enabled: boolean }>(session, '/api/access', {
        method: 'POST',
        body: JSON.stringify({ enabled: next }),
      })
      setAccess(result.enabled)
      setNotice(result.enabled ? 'Remote access is on' : 'Remote access is off until you switch it on here')
    } catch (err) {
      setNotice((err as Error).message)
    }
  }

  const power = async (action: string) => {
    try {
      await api(session, '/api/power', { method: 'POST', body: JSON.stringify({ action, confirm: true }) })
      setNotice(`${action} requested`)
    } catch (err) {
      setNotice((err as Error).message)
    }
  }

  return (
    <div className="fade-up">
      <div className="card">
        <h2>Streaming quality</h2>
        <div className="field">
          <label>Frame rate</label>
          <select className="select" value={fps} onChange={(e) => { const v = Number(e.target.value); setFps(v); void saveStream({ fps: v }) }}>
            <option value={30}>30 fps</option>
            <option value={60}>60 fps</option>
            <option value={90}>90 fps</option>
            <option value={120}>120 fps</option>
          </select>
        </div>
        <div className="field">
          <label>Bitrate · {bitrate} Mbps</label>
          <input
            type="range"
            min={4}
            max={80}
            step={2}
            value={bitrate}
            onChange={(e) => setBitrate(Number(e.target.value))}
            onPointerUp={() => void saveStream({ bitrateMbps: bitrate })}
            onTouchEnd={() => void saveStream({ bitrateMbps: bitrate })}
            style={{ width: '100%', accentColor: '#4da3ff' }}
          />
          <div className="tiny muted">Adaptive bitrate also steps this down when the connection drops packets.</div>
        </div>
        <div className="field">
          <label>Display</label>
          <select
            className="select"
            value={monitor}
            onChange={(e) => { const v = Number(e.target.value); setMonitor(v); void saveStream({ monitor: v }) }}
          >
            {(host.system?.monitors ?? []).map((m) => (
              <option key={m.index} value={m.index}>
                Display {m.index + 1} · {m.width}×{m.height}{m.primary ? ' (primary)' : ''}
              </option>
            ))}
            {(host.system?.monitors ?? []).length === 0 && <option value={0}>No display detected</option>}
          </select>
        </div>
        <div className="toggle-row">
          <div className="grow">
            <div>Fit to phone aspect</div>
            <div className="tiny muted">Letterboxes inside the stream so nothing is cropped</div>
          </div>
          <div className={`toggle ${fit ? 'on' : ''}`} onClick={() => { setFit(!fit); void saveStream({ fit: fit ? 'native' : 'fit' }) }} />
        </div>
        <div className="toggle-row">
          <div className="grow">
            <div>System audio</div>
            <div className="tiny muted">WASAPI loopback · stereo Opus</div>
          </div>
          <div className={`toggle ${audio ? 'on' : ''}`} onClick={() => { setAudio(!audio); void saveStream({ audio: !audio }) }} />
        </div>
        {notice && <div className="notice" style={{ marginTop: 12 }}>{notice}</div>}
      </div>

      <div className="card">
        <h2>Remote access</h2>
        <div className="status-line" style={{ marginBottom: 10 }}>
          <span className={`dot ${host.info?.tls.trusted ? 'ok' : 'warn'}`} />
          {host.info?.tls.trusted ? 'Trusted certificate' : 'Self-signed certificate'}
        </div>
        <div className="mono muted tiny" style={{ lineHeight: 1.9, marginBottom: 10 }}>
          {(host.info?.urls ?? []).map((url) => <div key={url} className="break">{url}</div>)}
        </div>
        <button className="btn block" onClick={() => void enableServe()} disabled={serveBusy}>
          <Icon name="shield" /> {serveBusy ? 'Configuring…' : 'Enable Tailscale HTTPS'}
        </button>
        <div className="tiny muted" style={{ marginTop: 8, lineHeight: 1.6 }}>
          Runs <code>tailscale serve</code> on this PC so the phone gets a genuine certificate. Needs HTTPS enabled
          for your tailnet once in the Tailscale admin console.
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h2>Authorised devices</h2>
          <button className="btn sm" onClick={() => void load()}><Icon name="refresh" /></button>
        </div>
        <div className="list">
          {devices.length === 0 && <div className="empty">No devices paired</div>}
          {devices.map((device) => (
            <div className="list-row" key={device.id}>
              <div className="row-icon"><Icon name="phone" /></div>
              <div className="grow">
                <div className="title">{device.name}</div>
                <div className="meta">{device.platform} · last seen {relativeTime(device.lastSeen)}</div>
              </div>
              <button className="icon-btn" onClick={() => setRevokeTarget(device)} aria-label="Revoke">
                <Icon name="trash" />
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <h2>PC power</h2>
        <div
          style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}
        >
          <div className="grow">
            <div style={{ fontWeight: 600, fontSize: 14 }}>Allow remote access</div>
            <div className="tiny muted">
              {access
                ? 'On. This phone and your other paired devices can reach the PC.'
                : 'Off. The PC refuses every remote request until you switch it back on here.'}
            </div>
          </div>
          <button
            className={`btn sm ${access ? '' : 'primary'}`}
            style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
            onClick={() => void toggleAccess()}
          >
            {access ? 'Switch off' : 'Switch on'}
          </button>
        </div>
        <div className="btn-row">
          <button className="btn sm" onClick={() => setPowerTarget('lock')}><Icon name="lock" /> Lock</button>
          <button className="btn sm" onClick={() => setPowerTarget('sleep')}><Icon name="power" /> Sleep</button>
          <button className="btn sm" onClick={() => setPowerTarget('restart')}>Restart</button>
          <button className="btn sm danger" onClick={() => setPowerTarget('shutdown')}>Shut down</button>
        </div>
        <div className="tiny muted" style={{ marginTop: 10 }}>
          Sleep and shut down end remote access until the PC is woken locally. A browser cannot wake a
          PC that is off, so switch remote access off instead when you want to come back later.
        </div>
      </div>

      <div className="card">
        <h2>Activity</h2>
        <div className="list">
          {audit.slice(0, 12).map((entry, index) => (
            <div className="list-row" key={`${entry.t}-${index}`}>
              <div className="grow">
                <div className="title" style={{ fontSize: 12.5 }}>{entry.event}</div>
                <div className="meta">{entry.deviceName ?? 'system'} · {relativeTime(entry.t)}{entry.detail ? ` · ${entry.detail}` : ''}</div>
              </div>
            </div>
          ))}
          {audit.length === 0 && <div className="empty">No activity yet</div>}
        </div>
      </div>

      <div className="card plain">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
          <Logo size={36} />
          <div>
            <div style={{ fontWeight: 650 }}>PC ANYWHERE</div>
            <div className="tiny muted">Host v{host.info?.version ?? '1.0.0'} · Web 1.0.0</div>
          </div>
        </div>
        <button className="btn danger block" onClick={host.signOut}>
          Unpair this device
        </button>
        <div className="tiny muted" style={{ marginTop: 10, lineHeight: 1.6 }}>
          Unpairing forgets this device locally. Revoke it above to also invalidate its token on the PC.
        </div>
      </div>

      <ConfirmSheet
        open={Boolean(revokeTarget)}
        title="Revoke device?"
        danger
        confirmLabel="Revoke access"
        body={`${revokeTarget?.name ?? ''} loses access immediately and must pair again with a new code.`}
        onConfirm={async () => {
          if (!revokeTarget) return
          await api(session, `/api/devices/${revokeTarget.id}`, { method: 'DELETE' }).catch(() => undefined)
          await load()
        }}
        onClose={() => setRevokeTarget(null)}
      />

      <ConfirmSheet
        open={Boolean(powerTarget)}
        title={`${powerTarget ?? ''} the PC?`}
        danger={powerTarget === 'shutdown' || powerTarget === 'restart'}
        confirmLabel="Yes, do it"
        body="This affects the PC immediately. Make sure nothing unsaved is open."
        onConfirm={() => powerTarget && void power(powerTarget)}
        onClose={() => setPowerTarget(null)}
      />
    </div>
  )
}
