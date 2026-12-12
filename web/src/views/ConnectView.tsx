import { useEffect, useRef, useState } from 'react'
import { Icon, Logo } from '../components/Icon'
import { AccessOff, isAccessOff } from '../components/AccessOff'
import { Sheet } from '../components/Sheet'
import { LiveCounter } from '../components/LiveCounter'
import { PcList } from '../components/PcList'
import { PcTools } from '../components/PcTools'
import { QuickActions } from '../components/QuickActions'
import { api, saveSession, type FileEntry, type Session, type SystemInfo } from '../lib/api'
import { bytes, quality, relativeTime } from '../lib/format'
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
  // The display the picture, Live and taps use. Start on the main display, and follow the
  // PC if that display goes away.
  const monitors = host.system?.monitors ?? []
  const [monitor, setMonitor] = useState(0)
  useEffect(() => {
    if (monitors.length === 0) return
    if (monitors.some((m) => m.index === monitor)) return
    setMonitor(monitors.find((m) => m.primary)?.index ?? monitors[0].index)
  }, [monitors, monitor])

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
              Run the PC ANYWHERE host on your Windows PC. It shows a QR code and a 6-digit code. Scan the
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

          <PcList />

          <LiveCounter />

          <div className="card plain">
            <h2>Why this is safe</h2>
            <div className="muted tiny" style={{ lineHeight: 1.75 }}>
              The code expires in 5 minutes and works once. Three wrong codes make the PC wait 60 seconds. Your phone gets a device token that this PC can block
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

      <PcList />

      {!accessOff && (
        <QuickTools session={host.session} monitor={monitor} monitors={monitors} onMonitorChange={setMonitor} />
      )}
      {!accessOff && <QuickActions session={host.session} />}
      {!accessOff && <PcTools session={host.session} monitor={monitor} />}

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
function QuickTools({
  session,
  monitor,
  monitors,
  onMonitorChange,
}: {
  session: Session
  monitor: number
  monitors: SystemInfo['monitors']
  onMonitorChange: (index: number) => void
}) {
  const [shot, setShot] = useState<ScreenShot | null>(null)
  const [shotBusy, setShotBusy] = useState(false)
  const [shotError, setShotError] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [clipNote, setClipNote] = useState<string | null>(null)
  const [clipBusy, setClipBusy] = useState<'get' | 'set' | null>(null)
  const [link, setLink] = useState('')
  const [openBusy, setOpenBusy] = useState(false)
  const [openNote, setOpenNote] = useState<string | null>(null)
  const [sendNote, setSendNote] = useState<string | null>(null)
  const [sendBusy, setSendBusy] = useState(false)
  const [sendPercent, setSendPercent] = useState<number | null>(null)
  const [sendText, setSendText] = useState<string | null>(null)
  const [sendDone, setSendDone] = useState<string | null>(null)
  const [live, setLive] = useState(false)
  const [livePaused, setLivePaused] = useState(false)
  const [rightClick, setRightClick] = useState(false)
  const [clickNote, setClickNote] = useState<string | null>(null)
  const [mediaBusy, setMediaBusy] = useState<string | null>(null)
  const [mediaNote, setMediaNote] = useState<string | null>(null)
  const [recent, setRecent] = useState<FileEntry[] | null>(null)
  const [recentNote, setRecentNote] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  // One capture at a time. A new tap waits for the picture in flight instead of
  // starting a second ffmpeg process on the PC.
  const shotBusyRef = useRef(false)
  // A picture for a display the phone has left must not replace the new display's picture.
  const monitorRef = useRef(monitor)
  monitorRef.current = monitor
  const takeShot = async (which = monitor) => {
    if (shotBusyRef.current) return
    shotBusyRef.current = true
    setShotBusy(true)
    setShotError(null)
    try {
      const next = await api<ScreenShot>(session, `/api/screen?monitor=${which}`)
      if (monitorRef.current === which) setShot(next)
    } catch (err) {
      setShotError((err as Error).message)
    } finally {
      shotBusyRef.current = false
      setShotBusy(false)
    }
  }

  const changeMonitor = (index: number) => {
    if (index === monitor) return
    // The old picture belongs to the old display, so drop it and take a new one.
    monitorRef.current = index
    onMonitorChange(index)
    setShot(null)
    setShotError(null)
    setClickNote(null)
    if (!live) void takeShot(index)
  }

  const clickAt = async (event: React.MouseEvent<HTMLImageElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const x = (event.clientX - rect.left) / rect.width
    const y = (event.clientY - rect.top) / rect.height
    setClickNote(null)
    try {
      await api(session, '/api/pc/click', {
        method: 'POST',
        body: JSON.stringify({ x, y, button: rightClick ? 'right' : 'left', monitor }),
      })
      setClickNote(rightClick ? 'Right-click sent to the PC' : 'Click sent to the PC')
    } catch (err) {
      setClickNote((err as Error).message)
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

  // Live peek: one small JPEG at a time. A capture that is still running is never
  // started again, and a hidden tab stops the timer until the tab comes back.
  useEffect(() => {
    if (!live) return
    const tick = () => {
      if (document.hidden) {
        setLivePaused(true)
        return
      }
      setLivePaused(false)
      void takeShot(monitor)
    }
    const timer = window.setInterval(tick, 2500)
    const onVisible = () => {
      if (document.hidden) setLivePaused(true)
      else tick()
    }
    document.addEventListener('visibilitychange', onVisible)
    tick()
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, monitor])

  useEffect(() => {
    void loadRecent()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const pressKey = async (key: string, label: string) => {
    setMediaBusy(key)
    try {
      await api(session, '/api/media', { method: 'POST', body: JSON.stringify({ key }) })
      setMediaNote(label)
    } catch (err) {
      setMediaNote((err as Error).message)
    } finally {
      setMediaBusy(null)
    }
  }

  const loadRecent = async () => {
    try {
      const result = await api<{ entries: FileEntry[] }>(session, '/api/fs/recent?limit=8')
      setRecent(result.entries)
    } catch (err) {
      setRecentNote((err as Error).message)
    }
  }

  const downloadRecent = async (entry: FileEntry) => {
    setRecentNote(`Getting ${entry.name}…`)
    try {
      const response = await fetch(`${session.base}/api/fs/download?path=${encodeURIComponent(entry.path)}`, {
        headers: { authorization: `Bearer ${session.token}` },
      })
      if (!response.ok) throw new Error(`The PC refused ${entry.name} (${response.status})`)
      const url = URL.createObjectURL(await response.blob())
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = entry.name
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      setTimeout(() => URL.revokeObjectURL(url), 20_000)
      setRecentNote(`${entry.name} saved`)
    } catch (err) {
      setRecentNote((err as Error).message)
    }
  }

  const openOnPc = async () => {
    setOpenBusy(true)
    setOpenNote(null)
    try {
      const result = await api<{ opened: string }>(session, '/api/open', { method: 'POST', body: JSON.stringify({ target: link.trim() }) })
      setOpenNote(`Opened on the PC: ${result.opened}`)
    } catch (err) {
      setOpenNote((err as Error).message)
    } finally {
      setOpenBusy(false)
    }
  }

  const sendOne = (file: File) =>
    new Promise<{ folder: string; bytes: number }>((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', `${session.base}/api/send?name=${encodeURIComponent(file.name)}`)
      xhr.setRequestHeader('authorization', `Bearer ${session.token}`)
      xhr.setRequestHeader('content-type', 'application/octet-stream')
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) setSendPercent(Math.round((event.loaded / event.total) * 100))
      }
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText) as { folder: string; bytes: number })
          } catch {
            reject(new Error(`The PC answered with text this app cannot read (${file.name})`))
          }
          return
        }
        reject(new Error(`The PC refused ${file.name} (${xhr.status})`))
      }
      xhr.onerror = () => reject(new Error(`The link to the PC dropped while sending ${file.name}`))
      xhr.send(file)
    })

  // One file at a time, each under 50 MB. A bigger file is refused here, before the link is used.
  const CAP = 50 * 1024 * 1024

  const sendFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    const list = Array.from(files)
    const fits = list.filter((file) => file.size <= CAP)
    const tooBig = list.filter((file) => file.size > CAP)
    setSendNote(null)
    setSendDone(null)
    setSendPercent(null)
    if (fits.length === 0) {
      setSendNote(`${tooBig[0].name} is ${bytes(tooBig[0].size)}. The cap is 50 MB, so it stayed on this phone.`)
      if (fileInput.current) fileInput.current.value = ''
      return
    }
    setSendBusy(true)
    try {
      for (const file of fits) {
        setSendText(`Sending ${file.name} (${bytes(file.size)})`)
        setSendPercent(0)
        const result = await sendOne(file)
        setSendDone(`${file.name} is on the PC in ${result.folder}`)
      }
      if (tooBig.length) {
        setSendNote(`${tooBig[0].name} is over the 50 MB cap, so it stayed on this phone.`)
      }
    } catch (err) {
      setSendNote((err as Error).message)
    } finally {
      setSendBusy(false)
      setSendPercent(null)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  return (
    <>
      <div className="card">
        <div className="card-head">
          <h2>PC screen</h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            <button className={`btn sm ${live ? 'primary' : ''}`} onClick={() => setLive(!live)}>
              <Icon name="refresh" /> {live ? 'Live on' : 'Live'}
            </button>
            <button className="btn sm" onClick={() => void takeShot()} disabled={shotBusy}>
              <Icon name="monitor" /> {shotBusy ? 'Taking…' : shot ? 'Again' : 'Take a picture'}
            </button>
          </div>
        </div>
        {monitors.length > 1 && (
          <div className="field" style={{ marginBottom: 10 }}>
            <label htmlFor="pca-display">Display</label>
            <select
              id="pca-display"
              className="select"
              value={monitor}
              onChange={(e) => changeMonitor(Number(e.target.value))}
            >
              {monitors.map((m) => (
                <option key={m.index} value={m.index}>
                  Display {m.index + 1} · {m.width}×{m.height}{m.primary ? ' (main)' : ''}
                </option>
              ))}
            </select>
            <div className="tiny muted">The picture, Live and taps use this display.</div>
          </div>
        )}
        {live && (
          <div className="tiny muted" style={{ marginBottom: 8 }}>
            {livePaused
              ? 'Live is paused because this tab is hidden. It starts again when you come back.'
              : 'Live: one new picture every 2.5 seconds. A slow picture is never started twice.'}
          </div>
        )}
        {shot ? (
          <>
            <img
              src={shot.image}
              alt="The PC screen right now"
              onClick={(e) => void clickAt(e)}
              style={{ width: '100%', borderRadius: 12, border: '1px solid var(--line)', display: 'block', cursor: 'pointer', touchAction: 'manipulation' }}
            />
            <div className="tiny muted" style={{ marginTop: 8 }}>
              {shot.width} × {shot.height} · {Math.round(shot.bytes / 1024)} KB · {new Date(shot.at).toLocaleTimeString()}
            </div>
            <div className="btn-row" style={{ marginTop: 10 }}>
              <button
                className={`btn sm ${rightClick ? 'primary' : ''}`}
                style={{ flex: 1 }}
                onClick={() => setRightClick(!rightClick)}
              >
                <Icon name="mouse" /> {rightClick ? 'Right-click on' : 'Right-click'}
              </button>
              <a className="btn sm" style={{ flex: 1 }} href={shot.image} download="pc-screen.jpg">
                <Icon name="download" /> Save picture
              </a>
            </div>
            <div className="tiny muted" style={{ marginTop: 8 }}>
              Tap the picture to click on the PC at that point. The PC keeps its own resolution, so the tap lands
              where the picture shows it.
            </div>
            {clickNote && <div className="tiny muted" style={{ marginTop: 6 }}>{clickNote}</div>}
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

      <div className="card">
        <h2>Sound and video on the PC</h2>
        <div className="btn-row" style={{ marginBottom: 8 }}>
          <button className="btn sm" style={{ flex: 1 }} onClick={() => void pressKey('voldown', 'Volume down')} disabled={mediaBusy !== null}>
            Volume −
          </button>
          <button className="btn sm" style={{ flex: 1 }} onClick={() => void pressKey('mute', 'Mute pressed')} disabled={mediaBusy !== null}>
            Mute
          </button>
          <button className="btn sm" style={{ flex: 1 }} onClick={() => void pressKey('volup', 'Volume up')} disabled={mediaBusy !== null}>
            Volume +
          </button>
        </div>
        <div className="btn-row">
          <button className="btn sm" style={{ flex: 1 }} onClick={() => void pressKey('prev', 'Previous track')} disabled={mediaBusy !== null}>
            <Icon name="arrow-left" /> Back
          </button>
          <button className="btn sm" style={{ flex: 1 }} onClick={() => void pressKey('playpause', 'Play or pause sent')} disabled={mediaBusy !== null}>
            <Icon name="play" /> Play
          </button>
          <button className="btn sm" style={{ flex: 1 }} onClick={() => void pressKey('next', 'Next track')} disabled={mediaBusy !== null}>
            Next <Icon name="arrow-right" />
          </button>
        </div>
        <div className="tiny muted" style={{ marginTop: 8 }}>
          These are the real volume and media keys of the PC. They act on whatever plays on the PC now.
        </div>
        {mediaNote && <div className="tiny muted" style={{ marginTop: 6 }}>{mediaNote}</div>}
      </div>

      <div className="card">
        <h2>Open on the PC</h2>
        <div className="field">
          <input
            className="input"
            placeholder="https://youtube.com/watch?v=…"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            inputMode="url"
          />
        </div>
        <button className="btn sm block" onClick={() => void openOnPc()} disabled={openBusy || !link.trim()}>
          <Icon name="arrow-right" /> {openBusy ? 'Opening…' : 'Open on the PC'}
        </button>
        <div className="tiny muted" style={{ marginTop: 8 }}>
          Paste a video, article or map link. It opens in the browser on the PC, so the big screen shows it.
        </div>
        {openNote && <div className="tiny muted" style={{ marginTop: 8 }}>{openNote}</div>}
      </div>

      <div className="card">
        <h2>Send from this iPhone</h2>
        <div className="muted tiny" style={{ lineHeight: 1.7 }}>
          Pick photos or files. They go to Downloads → PC ANYWHERE on the PC. A photo from the iPhone arrives as a
          JPEG. Each file can be up to 50 MB.
        </div>
        <input ref={fileInput} type="file" multiple hidden onChange={(e) => void sendFiles(e.target.files)} />
        <button className="btn sm block" style={{ marginTop: 10 }} onClick={() => fileInput.current?.click()} disabled={sendBusy}>
          <Icon name="upload" /> {sendBusy ? 'Sending…' : 'Choose photos or files'}
        </button>
        {sendBusy && sendPercent !== null && (
          <div style={{ marginTop: 10 }}>
            <div className="tiny muted">{sendText} · {sendPercent}%</div>
            <div className="progress"><span style={{ width: `${sendPercent}%` }} /></div>
          </div>
        )}
        {sendNote && <div className="tiny muted" style={{ marginTop: 8 }}>{sendNote}</div>}
        {sendDone && <div className="tiny" style={{ marginTop: 8, color: '#9df0cd' }}>{sendDone}</div>}
      </div>

      <div className="card">
        <div className="card-head">
          <h2>Newest files on the PC</h2>
          <button className="btn sm" onClick={() => void loadRecent()}>
            <Icon name="refresh" /> Refresh
          </button>
        </div>
        {recent === null && <div className="tiny muted">Reading Desktop, Downloads, Documents and Pictures…</div>}
        {recent?.length === 0 && <div className="tiny muted">No files in those folders yet.</div>}
        {recent?.map((entry) => (
          <button key={entry.path} className="list-row" onClick={() => void downloadRecent(entry)}>
            <div className="row-icon">
              <Icon name={entry.ext === '.jpg' || entry.ext === '.png' || entry.ext === '.jpeg' ? 'image' : entry.ext === '.mp4' || entry.ext === '.mov' ? 'video' : 'file'} />
            </div>
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="title" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{entry.name}</div>
              <div className="meta">
                {bytes(entry.size)} · {relativeTime(entry.mtime)}
              </div>
            </div>
            <Icon name="download" className="muted" />
          </button>
        ))}
        <div className="tiny muted" style={{ marginTop: 8 }}>
          Tap a file to get it on this phone. For other folders, use Files.
        </div>
        {recentNote && <div className="tiny muted" style={{ marginTop: 6 }}>{recentNote}</div>}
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
            placeholder="123456"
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
