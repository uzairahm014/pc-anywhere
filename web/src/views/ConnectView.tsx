import { useState } from 'react'
import { Icon, Logo } from '../components/Icon'
import { AccessOff, isAccessOff } from '../components/AccessOff'
import { Sheet } from '../components/Sheet'
import { LiveCounter } from '../components/LiveCounter'
import { api, saveSession, type Session } from '../lib/api'
import { quality } from '../lib/format'
import type { HostState } from '../lib/useHost'
import type { TabId } from '../App'

export function ConnectView({
  host,
  onOpen,
  onTab,
}: {
  host: HostState
  onOpen: (mode: 'desktop' | 'gaming') => void
  onTab: (tab: TabId) => void
}) {
  const [pairOpen, setPairOpen] = useState(false)

  if (!host.session) {
    return (
      <>
        <div className="fade-up">
          <div className="card hero">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
              <Logo size={46} />
              <div>
                <div style={{ fontSize: 17, fontWeight: 700, letterSpacing: -0.3 }}>Pair your PC</div>
                <div className="tiny muted">One code, one time</div>
              </div>
            </div>
            <p className="muted" style={{ fontSize: 13.5, margin: '0 0 16px', lineHeight: 1.6 }}>
              Run the PC ANYWHERE host on your Windows PC. It shows a QR code and an 8-character code. Scan the
              code with the Camera app, or type the PC address and code here.
            </p>
            <button className="btn primary block" onClick={() => setPairOpen(true)}>
              <Icon name="bolt" /> Enter pairing details
            </button>
            <div className="btn-row" style={{ marginTop: 10 }}>
              <a className="btn" href="/download" style={{ flex: 1 }}>
                <Icon name="download" /> Get the host
              </a>
              <a className="btn ghost" href="/setup" style={{ flex: 1 }}>
                <Icon name="info" /> Setup guide
              </a>
            </div>
          </div>

          <LiveCounter />

          <div className="card plain">
            <h2>Why this is safe</h2>
            <div className="muted tiny" style={{ lineHeight: 1.75 }}>
              The code expires in 10 minutes and works once. Your phone gets a device token that this PC can revoke
              at any time. All traffic is encrypted with TLS and the video uses WebRTC SRTP. Nothing is exposed
              without a valid device token.
            </div>
          </div>
        </div>
        <PairSheet open={pairOpen} onClose={() => setPairOpen(false)} />
      </>
    )
  }

  // The host is up but refuses this phone: say so, and offer the one action that fixes it.
  const accessOff = isAccessOff(host)

  const system = host.system
  const stream = host.info?.stream
  const fits = stream ? `${stream.width} × ${stream.height}` : '—'
  const tier =
    host.latency == null
      ? 0
      : host.latency < 30
        ? 100
        : host.latency < 60
          ? 80
          : host.latency < 120
            ? 55
            : 25
  const q = quality(tier)

  return (
    <div className="fade-up">
      {accessOff && <AccessOff host={host} />}

      <div className="card hero">
        <div className="card-head">
          <div>
            <div style={{ fontSize: 19, fontWeight: 720, letterSpacing: -0.4 }}>{host.info?.hostName ?? 'Your PC'}</div>
            <div className="status-line" style={{ marginTop: 4 }}>
              <span className={`dot ${accessOff ? 'warn' : host.online ? 'ok live' : 'bad'}`} />
              {accessOff
                ? 'Running, but remote access is off'
                : host.online
                  ? 'Online and ready'
                  : 'Offline — is the PC awake?'}
            </div>
          </div>
          {accessOff ? (
            <span className="pill warn">Access off</span>
          ) : (
            <span className={`pill ${q.tone === 'ok' ? 'ok' : q.tone === 'warn' ? 'warn' : q.tone === 'bad' ? 'bad' : ''}`}>
              {q.label}
            </span>
          )}
        </div>

        <div className="stats" style={{ marginTop: 14 }}>
          <div className="stat">
            <div className="k">Latency</div>
            <div className="v">
              {host.latency ?? '—'} <small>ms</small>
            </div>
          </div>
          <div className="stat">
            <div className="k">Stream</div>
            <div className="v" style={{ fontSize: 13 }}>{fits}</div>
          </div>
          <div className="stat">
            <div className="k">Frame rate</div>
            <div className="v">
              {stream?.fps ?? 60} <small>fps</small>
            </div>
          </div>
        </div>

        <button className="btn primary block" style={{ marginTop: 14 }} onClick={() => onOpen('desktop')} disabled={!host.online || accessOff}>
          <Icon name="bolt" /> Connect now
        </button>
        <div className="btn-row" style={{ marginTop: 8 }}>
          <button className="btn" style={{ flex: 1 }} onClick={() => onOpen('gaming')} disabled={!host.online || accessOff}>
            <Icon name="gamepad" /> Gaming
          </button>
          <button className="btn ghost" style={{ flex: 1 }} onClick={() => setPairOpen(true)}>
            <Icon name="phone" /> Add device
          </button>
        </div>
      </div>

      {!accessOff && <QuickTools session={host.session} monitor={host.system?.monitors[0]?.index ?? 0} />}

      <div className="card">
        <h2>Machine</h2>
        <div className="list">
          <InfoRow icon="cpu" title={system?.host.cpu.model ?? 'CPU'} meta={`${system?.host.cpu.cores ?? '—'} threads · ${system?.host.cpu.usagePercent ?? 0}% load`} />
          <InfoRow icon="gpu" title={system?.gpu?.name ?? 'No NVIDIA GPU detected'} meta={system?.gpu ? `Driver ${system.gpu.driver}${system.gpu.utilization != null ? ` · ${system.gpu.utilization}% load` : ''}` : 'Hardware encoding unavailable'} />
          <InfoRow icon="monitor" title={`${system?.monitors.length ?? 0} display${(system?.monitors.length ?? 0) === 1 ? '' : 's'}`} meta={system?.monitors.map((m) => `${m.width}×${m.height}`).join(' · ') || '—'} />
          <InfoRow icon="volume" title={`${((system?.host.memory.usedMb ?? 0) / 1024).toFixed(1)} GB in use`} meta={`of ${((system?.host.memory.totalMb ?? 0) / 1024).toFixed(0)} GB · ${system?.host.memory.percent ?? 0}%`} />
          <InfoRow
            icon="folder"
            title="Disk space free"
            meta={(system?.host.disks ?? []).map((d) => `${d.drive.replace('\\', '')} ${Math.round(d.freeGb)} GB of ${Math.round(d.totalGb)} GB`).join(' · ') || '—'}
          />
        </div>
      </div>

      <div className="section-title">Quick actions</div>
      <div className="grid-2">
        <QuickTile icon="monitor" title="Desktop" meta="Full control" onClick={() => onOpen('desktop')} />
        <QuickTile icon="gamepad" title="Gaming" meta="Low latency" onClick={() => onOpen('gaming')} />
        <QuickTile icon="folder" title="Files" meta="Browse, upload" onClick={() => onTab('files')} />
        <QuickTile icon="grid" title="Applications" meta="Launch, install" onClick={() => onTab('apps')} />
        <QuickTile icon="terminal" title="Terminal" meta="PowerShell, CMD" onClick={() => onTab('terminal')} />
        <QuickTile icon="sliders" title="Settings" meta="Quality, devices" onClick={() => onTab('settings')} />
      </div>

      <div className="card plain" style={{ marginTop: 12 }}>
        <h2>Connection paths</h2>
        <div className="mono muted" style={{ lineHeight: 1.9 }}>
          {(host.info?.urls ?? []).map((url) => (
            <div key={url} className="break">{url}</div>
          ))}
          {!host.info?.urls.length && <div>—</div>}
        </div>
        {host.info && !host.info.tls.trusted && (
          <div className="notice warn-notice" style={{ marginTop: 12 }}>
            This PC uses a self-signed certificate. Enable Tailscale HTTPS on the PC for a warning-free connection
            from any network.
          </div>
        )}
      </div>

      <div className="card plain">
        <h2>Install as an app</h2>
        <div className="muted tiny" style={{ lineHeight: 1.7 }}>
          On iPhone: tap Share, then “Add to Home Screen”. It then opens full screen with no browser bars. iOS
          controls this step — no website can add itself.
        </div>
      </div>

      <PairSheet open={pairOpen} onClose={() => setPairOpen(false)} />
    </div>
  )
}

type ScreenShot = { image: string; width: number; height: number; bytes: number; at: number }

/** Two things the phone cannot get on its own: a look at the PC screen, and the PC clipboard. */
function QuickTools({ session, monitor }: { session: Session; monitor: number }) {
  const [shot, setShot] = useState<ScreenShot | null>(null)
  const [shotBusy, setShotBusy] = useState(false)
  const [shotError, setShotError] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [clipNote, setClipNote] = useState<string | null>(null)
  const [clipBusy, setClipBusy] = useState<'get' | 'set' | null>(null)

  const takeShot = async () => {
    setShotBusy(true)
    setShotError(null)
    try {
      setShot(await api<ScreenShot>(session, `/api/screen?monitor=${monitor}`))
    } catch (err) {
      setShotError((err as Error).message)
    } finally {
      setShotBusy(false)
    }
  }

  const readClipboard = async () => {
    setClipBusy('get')
    try {
      const result = await api<{ text: string }>(session, '/api/clipboard')
      setText(result.text)
      setClipNote(result.text ? 'Copied from the PC' : 'The PC clipboard is empty')
    } catch (err) {
      setClipNote((err as Error).message)
    } finally {
      setClipBusy(null)
    }
  }

  const sendClipboard = async () => {
    setClipBusy('set')
    try {
      await api(session, '/api/clipboard', { method: 'POST', body: JSON.stringify({ text }) })
      setClipNote('Sent to the PC clipboard · press Ctrl+V on the PC')
    } catch (err) {
      setClipNote((err as Error).message)
    } finally {
      setClipBusy(null)
    }
  }

  return (
    <>
      <div className="card">
        <div className="card-head">
          <h2>PC screen</h2>
          <button className="btn sm" onClick={() => void takeShot()} disabled={shotBusy}>
            <Icon name="monitor" /> {shotBusy ? 'Taking…' : shot ? 'Again' : 'Take a picture'}
          </button>
        </div>
        {shot ? (
          <>
            <img
              src={shot.image}
              alt="The PC screen right now"
              style={{ width: '100%', borderRadius: 12, border: '1px solid var(--line)', display: 'block' }}
            />
            <div className="tiny muted" style={{ marginTop: 8 }}>
              {shot.width} × {shot.height} · {Math.round(shot.bytes / 1024)} KB · {new Date(shot.at).toLocaleTimeString()}
            </div>
            <a className="btn sm block" style={{ marginTop: 10 }} href={shot.image} download="pc-screen.jpg">
              <Icon name="download" /> Save picture
            </a>
          </>
        ) : (
          <div className="muted tiny" style={{ lineHeight: 1.7 }}>
            See what the PC shows without starting a stream. On iPhone the saved picture opens full screen;
            use Share to keep it. A locked PC gives a black picture, because Windows hides the desktop.
          </div>
        )}
        {shotError && <div className="notice warn-notice" style={{ marginTop: 10 }}>{shotError}</div>}
      </div>

      <div className="card">
        <h2>Clipboard</h2>
        <div className="field">
          <textarea
            className="input"
            rows={3}
            placeholder="Type or paste text to send to the PC"
            value={text}
            onChange={(e) => setText(e.target.value)}
            style={{ resize: 'vertical', minHeight: 74 }}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
        </div>
        <div className="btn-row">
          <button className="btn sm" style={{ flex: 1 }} onClick={() => void sendClipboard()} disabled={clipBusy !== null}>
            <Icon name="arrow-right" /> Send to PC
          </button>
          <button className="btn sm" style={{ flex: 1 }} onClick={() => void readClipboard()} disabled={clipBusy !== null}>
            <Icon name="arrow-left" /> Copy from PC
          </button>
        </div>
        {clipNote && <div className="tiny muted" style={{ marginTop: 8 }}>{clipNote}</div>}
      </div>
    </>
  )
}

function InfoRow({ icon, title, meta }: { icon: 'cpu' | 'gpu' | 'monitor' | 'volume' | 'folder'; title: string; meta: string }) {
  return (
    <div className="list-row">
      <div className="row-icon">
        <Icon name={icon} />
      </div>
      <div className="grow">
        <div className="title">{title}</div>
        <div className="meta">{meta}</div>
      </div>
    </div>
  )
}

function QuickTile({
  icon,
  title,
  meta,
  onClick,
}: {
  icon: 'monitor' | 'gamepad' | 'folder' | 'grid' | 'terminal' | 'sliders'
  title: string
  meta: string
  onClick: () => void
}) {
  return (
    <button className="list-row" style={{ borderRadius: 16, border: '1px solid var(--line)', background: 'rgba(255,255,255,0.025)' }} onClick={onClick}>
      <div className="row-icon">
        <Icon name={icon} />
      </div>
      <div className="grow">
        <div className="title">{title}</div>
        <div className="meta">{meta}</div>
      </div>
      <Icon name="chevron-right" className="muted" />
    </button>
  )
}

export function PairSheet({ open, onClose, presetHost, presetCode }: { open: boolean; onClose: () => void; presetHost?: string; presetCode?: string }) {
  const [base, setBase] = useState(presetHost ?? '')
  const [code, setCode] = useState(presetCode ?? '')
  const [name, setName] = useState('iPhone')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      const normalized = base.trim().replace(/\/+$/, '')
      const url = /^https?:\/\//i.test(normalized) ? normalized : `https://${normalized}`
      const result = await api<{ token: string; hostName: string; deviceId: string }>(null, '/api/pair/claim', {
        base: url,
        method: 'POST',
        body: JSON.stringify({ code: code.trim(), deviceName: name || 'iPhone', platform: 'ios' }),
      })
      const session: Session = { base: url, token: result.token, hostName: result.hostName, deviceId: result.deviceId }
      saveSession(session)
      window.location.href = '/'
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} title="Pair this device" onClose={onClose}>
      <div className="sheet-body">
        <div className="field">
          <label>PC address</label>
          <input
            className="input"
            placeholder="https://homepc.tailnet.ts.net"
            value={base}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => setBase(e.target.value)}
          />
        </div>
        <div className="field">
          <label>Pairing code</label>
          <input
            className="input code-input"
            placeholder="ABCD-EFGH"
            value={code}
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
          />
        </div>
        <div className="field">
          <label>Device name</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        {error && <div className="notice warn-notice" style={{ marginBottom: 12 }}>{error}</div>}
        <div className="notice" style={{ marginBottom: 14 }}>
          The PC must be reachable from this phone. On mobile data, Tailscale must be on and signed in on both
          devices.
        </div>
        <button className="btn primary block" disabled={busy || !base || !code} onClick={() => void submit()}>
          {busy ? 'Pairing…' : 'Pair'}
        </button>
      </div>
    </Sheet>
  )
}
