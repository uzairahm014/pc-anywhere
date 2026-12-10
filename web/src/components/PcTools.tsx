import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'
import { ConfirmSheet } from './Sheet'
import { api, type RunningApp, type Session } from '../lib/api'

type PcFacts = {
  hostName: string
  user: string
  uptimeSeconds: number
  memory: { totalMb: number; usedMb: number; percent: number }
  addresses: Array<{ name: string; address: string }>
  wifi: { available: boolean; ssid: string | null; signal: string | null; state: string | null }
}

type PcDevices = { battery: { percent: number; charging: boolean } | null; printers: Array<{ name: string; status: string }> }

const KEYS: Array<{ label: string; keys: string[] }> = [
  { label: 'Enter', keys: ['Enter'] },
  { label: 'Esc', keys: ['Escape'] },
  { label: 'Tab', keys: ['Tab'] },
  { label: 'Backspace', keys: ['Backspace'] },
  { label: 'Delete', keys: ['Delete'] },
  { label: 'Space', keys: ['Space'] },
  { label: '↑', keys: ['ArrowUp'] },
  { label: '↓', keys: ['ArrowDown'] },
  { label: '←', keys: ['ArrowLeft'] },
  { label: '→', keys: ['ArrowRight'] },
  { label: 'PgUp', keys: ['PageUp'] },
  { label: 'PgDn', keys: ['PageDown'] },
  { label: 'Home', keys: ['Home'] },
  { label: 'End', keys: ['End'] },
  { label: 'F5', keys: ['F5'] },
  { label: 'F11', keys: ['F11'] },
  { label: 'PrtScr', keys: ['PrintScreen'] },
  { label: 'Alt+Tab', keys: ['Alt', 'Tab'] },
  { label: 'Alt+F4', keys: ['Alt', 'F4'] },
  { label: 'Win+D', keys: ['Win', 'D'] },
  { label: 'Ctrl+A', keys: ['Ctrl', 'A'] },
  { label: 'Ctrl+C', keys: ['Ctrl', 'C'] },
  { label: 'Ctrl+V', keys: ['Ctrl', 'V'] },
  { label: 'Ctrl+S', keys: ['Ctrl', 'S'] },
  { label: 'Ctrl+Z', keys: ['Ctrl', 'Z'] },
]

const POWER: Array<{ label: string; action: string; danger?: boolean; delay?: number }> = [
  { label: 'Lock', action: 'lock' },
  { label: 'Sleep', action: 'sleep' },
  { label: 'Hibernate', action: 'hibernate', danger: true },
  { label: 'Log off', action: 'logoff', danger: true },
  { label: 'Restart', action: 'restart', danger: true },
  { label: 'Shut down', action: 'shutdown', danger: true, delay: 5 },
  { label: 'Screen off', action: 'screenoff' },
  { label: 'Off in 30 min', action: 'shutdown', delay: 1800 },
  { label: 'Off in 60 min', action: 'shutdown', delay: 3600 },
  { label: 'Cancel shutdown', action: 'cancel' },
]

function uptime(seconds: number): string {
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  if (days > 0) return `${days} d ${hours} h`
  if (hours > 0) return `${hours} h ${minutes} min`
  return `${minutes} min`
}

/** Phone-side controls that use the real keyboard, power and Windows of the PC. */
export function PcTools({ session, monitor }: { session: Session; monitor: number }) {
  const [text, setText] = useState('')
  const [keyBusy, setKeyBusy] = useState(false)
  const [keyNote, setKeyNote] = useState<string | null>(null)
  const [pending, setPending] = useState<{ label: string; action: string; delay?: number } | null>(null)
  const [powerNote, setPowerNote] = useState<string | null>(null)
  const [wins, setWins] = useState<RunningApp[] | null>(null)
  const [winNote, setWinNote] = useState<string | null>(null)
  const [facts, setFacts] = useState<PcFacts | null>(null)
  const [devices, setDevices] = useState<PcDevices | null>(null)
  const [procs, setProcs] = useState<Array<{ id: number; name: string; mb: number }> | null>(null)
  const [voice, setVoice] = useState('')
  const [voiceNote, setVoiceNote] = useState<string | null>(null)
  const [link, setLink] = useState('')
  const [linkNote, setLinkNote] = useState<string | null>(null)
  const [brightness, setBrightness] = useState(70)
  const [noteNote, setNoteNote] = useState<string | null>(null)
  const [recycleConfirm, setRecycleConfirm] = useState(false)
  const [recycleNote, setRecycleNote] = useState<string | null>(null)
  const [wallNote, setWallNote] = useState<string | null>(null)
  const wallInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void loadFacts()
    void loadWindows()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const loadFacts = async () => {
    try {
      setFacts(await api<PcFacts>(session, '/api/pc'))
      setDevices(await api<PcDevices>(session, '/api/pc/devices'))
    } catch (err) {
      setLinkNote((err as Error).message)
    }
  }

  const loadWindows = async () => {
    try {
      const result = await api<{ apps: RunningApp[] }>(session, '/api/apps/running')
      setWins(result.apps.filter((app) => app.title && app.title.trim().length > 0))
    } catch (err) {
      setWinNote((err as Error).message)
    }
  }

  const loadProcs = async () => {
    try {
      const result = await api<{ processes: Array<{ id: number; name: string; mb: number }> }>(session, '/api/pc/processes')
      setProcs(result.processes)
    } catch (err) {
      setLinkNote((err as Error).message)
    }
  }

  const typeText = async () => {
    if (!text.trim()) return
    setKeyBusy(true)
    setKeyNote(null)
    try {
      await api(session, '/api/pc/type', { method: 'POST', body: JSON.stringify({ text }) })
      setKeyNote('Text typed on the PC')
    } catch (err) {
      setKeyNote((err as Error).message)
    } finally {
      setKeyBusy(false)
    }
  }

  const pressKey = async (keys: string[]) => {
    setKeyBusy(true)
    setKeyNote(null)
    try {
      await api(session, '/api/pc/key', { method: 'POST', body: JSON.stringify({ keys }) })
      setKeyNote(`${keys.join('+')} sent to the PC`)
    } catch (err) {
      setKeyNote((err as Error).message)
    } finally {
      setKeyBusy(false)
    }
  }

  const scroll = async (delta: number) => {
    setKeyBusy(true)
    try {
      await api(session, '/api/pc/scroll', { method: 'POST', body: JSON.stringify({ delta }) })
      setKeyNote(delta < 0 ? 'Scrolled up' : 'Scrolled down')
    } catch (err) {
      setKeyNote((err as Error).message)
    } finally {
      setKeyBusy(false)
    }
  }

  const runPower = async (action: string, delay?: number) => {
    setPowerNote(null)
    try {
      await api(session, '/api/power', { method: 'POST', body: JSON.stringify({ action, confirm: true, delaySeconds: delay }) })
      setPowerNote(`${action} sent to the PC`)
    } catch (err) {
      setPowerNote((err as Error).message)
    }
  }

  const askPower = (item: { label: string; action: string; delay?: number }) => {
    if (item.action === 'lock' || item.action === 'screenoff' || item.action === 'cancel') {
      void runPower(item.action, item.delay)
      return
    }
    setPending(item)
  }

  const focusWindow = async (app: RunningApp) => {
    setWinNote(null)
    try {
      const result = await api<{ ok: boolean }>(session, '/api/apps/focus', { method: 'POST', body: JSON.stringify({ pid: app.pid }) })
      setWinNote(result.ok ? `Brought ${app.name} to the front` : 'Windows did not let the PC change focus')
    } catch (err) {
      setWinNote((err as Error).message)
    }
  }

  const closeWindow = async (app: RunningApp) => {
    setWinNote(null)
    try {
      await api(session, '/api/apps/close', { method: 'POST', body: JSON.stringify({ pid: app.pid }) })
      setWinNote(`${app.name} asked to close`)
      setTimeout(() => void loadWindows(), 800)
    } catch (err) {
      setWinNote((err as Error).message)
    }
  }

  const say = async (kind: 'speak' | 'message') => {
    if (!voice.trim()) return
    setVoiceNote(null)
    try {
      await api(session, `/api/pc/${kind}`, { method: 'POST', body: JSON.stringify({ text: voice }) })
      setVoiceNote(kind === 'speak' ? 'The PC is speaking' : 'Message shown on the PC')
    } catch (err) {
      setVoiceNote((err as Error).message)
    }
  }

  const saveNote = async () => {
    if (!voice.trim()) return
    setNoteNote(null)
    try {
      const result = await api<{ path: string }>(session, '/api/pc/note', { method: 'POST', body: JSON.stringify({ name: 'from-iphone', text: voice }) })
      setNoteNote(`Saved on the PC as ${result.path.split('\\').pop()}`)
    } catch (err) {
      setNoteNote((err as Error).message)
    }
  }

  const fetchLink = async () => {
    if (!link.trim()) return
    setLinkNote(null)
    try {
      const result = await api<{ path: string; bytes: number }>(session, '/api/pc/fetch', { method: 'POST', body: JSON.stringify({ url: link }) })
      setLinkNote(`The PC saved it: ${Math.round(result.bytes / 1024)} KB`)
    } catch (err) {
      setLinkNote((err as Error).message)
    }
  }

  const setBright = async (level: number) => {
    setLinkNote(null)
    try {
      await api(session, '/api/pc/brightness', { method: 'POST', body: JSON.stringify({ level }) })
      setLinkNote(`Brightness set to ${level}%`)
    } catch (err) {
      setLinkNote((err as Error).message)
    }
  }

  const setWallpaper = async (files: FileList | null) => {
    const file = files?.[0]
    if (!file) return
    setWallNote('Sending the picture…')
    try {
      const response = await fetch(`${session.base}/api/pc/wallpaper`, {
        method: 'POST',
        headers: { authorization: `Bearer ${session.token}`, 'content-type': file.type || 'image/jpeg' },
        body: file,
      })
      const result = (await response.json()) as { ok?: boolean; error?: string; bytes?: number }
      if (!response.ok) throw new Error(result.error ?? `The PC refused it (${response.status})`)
      setWallNote(result.ok ? 'That picture is now the PC wallpaper' : 'The PC did not change its wallpaper')
    } catch (err) {
      setWallNote((err as Error).message)
    } finally {
      if (wallInput.current) wallInput.current.value = ''
    }
  }

  const emptyBin = async () => {
    setRecycleNote(null)
    try {
      await api(session, '/api/pc/recycle', { method: 'POST', body: JSON.stringify({ confirm: true }) })
      setRecycleNote('The Recycle Bin is empty')
    } catch (err) {
      setRecycleNote((err as Error).message)
    }
  }

  const wifiText = facts ? (facts.wifi.available ? `${facts.wifi.ssid}${facts.wifi.signal ? ` · ${facts.wifi.signal}` : ''}` : 'No Wi-Fi, or Windows hides it') : '—'

  return (
    <>
      <div className="card">
        <h2>Type on the PC</h2>
        <div className="field">
          <textarea
            className="input"
            rows={2}
            placeholder="Text for the window that has focus on the PC"
            value={text}
            onChange={(e) => setText(e.target.value)}
            style={{ resize: 'vertical', minHeight: 60 }}
            autoCapitalize="sentences"
            autoCorrect="off"
            spellCheck={false}
          />
        </div>
        <button className="btn sm block" onClick={() => void typeText()} disabled={keyBusy || !text.trim()}>
          <Icon name="keyboard" /> {keyBusy ? 'Sending…' : 'Type it on the PC'}
        </button>
        <div className="btn-row" style={{ marginTop: 8 }}>
          {KEYS.map((item) => (
            <button key={item.label} className="btn sm" onClick={() => void pressKey(item.keys)} disabled={keyBusy}>
              {item.label}
            </button>
          ))}
          <button className="btn sm" onClick={() => void scroll(360)} disabled={keyBusy}>
            Scroll ↓
          </button>
          <button className="btn sm" onClick={() => void scroll(-360)} disabled={keyBusy}>
            Scroll ↑
          </button>
        </div>
        <div className="tiny muted" style={{ marginTop: 8 }}>
          These are real key presses on the PC. Tap the picture to put the focus where you want it. The scroll
          buttons work on the window under the mouse. Monitor {monitor + 1}.
        </div>
        {keyNote && <div className="tiny muted" style={{ marginTop: 6 }}>{keyNote}</div>}
      </div>

      <div className="card">
        <h2>Power and the screen</h2>
        <div className="btn-row">
          {POWER.map((item) => (
            <button
              key={item.label}
              className={`btn sm ${item.danger ? 'danger' : ''}`}
              onClick={() => askPower(item)}
              disabled={pending !== null}
            >
              {item.action === 'lock' ? <Icon name="lock" /> : item.action === 'screenoff' ? <Icon name="monitor" /> : <Icon name="power" />}
              {item.label}
            </button>
          ))}
        </div>
        <div className="tiny muted" style={{ marginTop: 8 }}>
          Lock, sleep, restart and shut down are the real Windows commands. A shutdown with a time can be
          cancelled from here until it runs.
        </div>
        {powerNote && <div className="tiny muted" style={{ marginTop: 6 }}>{powerNote}</div>}
        <ConfirmSheet
          open={pending !== null}
          title={pending ? `${pending.label} the PC?` : 'Confirm'}
          body={
            <div className="muted tiny" style={{ lineHeight: 1.7 }}>
              This sends the real {pending?.label.toLowerCase()} command to the PC. Any open work must be saved
              first.
            </div>
          }
          confirmLabel={pending?.label ?? 'Confirm'}
          danger
          onConfirm={() => {
            if (pending) void runPower(pending.action, pending.delay)
          }}
          onClose={() => setPending(null)}
        />
      </div>

      <div className="card">
        <div className="card-head">
          <h2>Windows on the PC</h2>
          <button className="btn sm" onClick={() => void loadWindows()}>
            <Icon name="refresh" /> Refresh
          </button>
        </div>
        {wins === null && <div className="tiny muted">Reading the windows…</div>}
        {wins?.length === 0 && <div className="tiny muted">No window with a title is open.</div>}
        {wins?.slice(0, 6).map((app) => (
          <div key={app.pid} className="list-row" style={{ paddingRight: 6 }}>
            <button
              className="grow"
              style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '6px 0', background: 'transparent', border: 0, color: 'inherit', textAlign: 'left', minWidth: 0 }}
              onClick={() => void focusWindow(app)}
            >
              <div className="row-icon">
                <Icon name="app" />
              </div>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="title" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{app.title}</div>
                <div className="meta">
                  {app.name} · {app.memoryMb} MB
                </div>
              </div>
            </button>
            <button className="btn sm ghost" onClick={() => void closeWindow(app)} aria-label={`Close ${app.name}`}>
              <Icon name="close" />
            </button>
          </div>
        ))}
        <div className="tiny muted" style={{ marginTop: 8 }}>
          Tap a window to bring it to the front. The × asks it to close, the same as the Windows close button.
        </div>
        {winNote && <div className="tiny muted" style={{ marginTop: 6 }}>{winNote}</div>}
      </div>

      <div className="card">
        <div className="card-head">
          <h2>This PC</h2>
          <button className="btn sm" onClick={() => void loadFacts()}>
            <Icon name="refresh" /> Refresh
          </button>
        </div>
        <div className="list">
          <InfoRow icon="wifi" title={wifiText} meta="Wi-Fi" />
          <InfoRow icon="cpu" title={facts ? `${facts.addresses.map((a) => a.address).join(' · ') || 'No network address'}` : '—'} meta="Network address" />
          <InfoRow
            icon="volume"
            title={devices?.battery ? `${devices.battery.percent}%${devices.battery.charging ? ' · on mains power' : ''}` : 'No battery'}
            meta="Battery"
          />
          <InfoRow
            icon="file"
            title={devices ? devices.printers.map((p) => p.name).join(' · ') || 'No printer' : '—'}
            meta="Printers"
          />
          <InfoRow icon="spin" title={facts ? uptime(facts.uptimeSeconds) : '—'} meta="Up for" />
          <InfoRow icon="gpu" title={facts ? `${(facts.memory.usedMb / 1024).toFixed(1)} of ${(facts.memory.totalMb / 1024).toFixed(0)} GB` : '—'} meta="Memory in use" />
        </div>
        <button className="btn sm block" style={{ marginTop: 10 }} onClick={() => void loadProcs()}>
          <Icon name="cpu" /> Show the busiest apps
        </button>
        {procs && (
          <div className="mono tiny muted" style={{ marginTop: 8, lineHeight: 1.8 }}>
            {procs.map((p) => (
              <div key={`${p.id}-${p.name}`}>
                {p.name} · {p.mb} MB
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <h2>Say and save on the PC</h2>
        <div className="field">
          <textarea
            className="input"
            rows={2}
            placeholder="Words for the PC to say, show or keep"
            value={voice}
            onChange={(e) => setVoice(e.target.value)}
            style={{ resize: 'vertical', minHeight: 60 }}
            autoCapitalize="sentences"
            spellCheck={false}
          />
        </div>
        <div className="btn-row">
          <button className="btn sm" style={{ flex: 1 }} onClick={() => void say('speak')} disabled={!voice.trim()}>
            <Icon name="volume" /> Say it
          </button>
          <button className="btn sm" style={{ flex: 1 }} onClick={() => void say('message')} disabled={!voice.trim()}>
            <Icon name="info" /> Show a message
          </button>
          <button className="btn sm" style={{ flex: 1 }} onClick={() => void saveNote()} disabled={!voice.trim()}>
            <Icon name="file" /> Save a note
          </button>
        </div>
        {voiceNote && <div className="tiny muted" style={{ marginTop: 8 }}>{voiceNote}</div>}
        {noteNote && <div className="tiny muted" style={{ marginTop: 6 }}>{noteNote}</div>}

        <div className="field" style={{ marginTop: 14 }}>
          <label>Picture or file link for the PC to download</label>
          <input
            className="input"
            placeholder="https://example.com/file.zip"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            inputMode="url"
          />
        </div>
        <button className="btn sm block" onClick={() => void fetchLink()} disabled={!link.trim()}>
          <Icon name="download" /> Get it on the PC
        </button>

        <div className="field" style={{ marginTop: 14 }}>
          <label>Screen brightness</label>
          <input
            className="input"
            type="range"
            min={10}
            max={100}
            step={5}
            value={brightness}
            onChange={(e) => setBrightness(Number(e.target.value))}
          />
        </div>
        <button className="btn sm block" onClick={() => void setBright(brightness)}>
          <Icon name="sliders" /> Set brightness to {brightness}%
        </button>
        <div className="tiny muted" style={{ marginTop: 8 }}>
          Windows lets software change the brightness of a laptop screen. A desktop monitor usually says no, and
          this card then shows the real error.
        </div>

        <input ref={wallInput} type="file" accept="image/*" hidden onChange={(e) => void setWallpaper(e.target.files)} />
        <button className="btn sm block" style={{ marginTop: 12 }} onClick={() => wallInput.current?.click()}>
          <Icon name="image" /> Use a photo as the PC wallpaper
        </button>
        {wallNote && <div className="tiny muted" style={{ marginTop: 8 }}>{wallNote}</div>}

        <button className="btn sm danger block" style={{ marginTop: 12 }} onClick={() => setRecycleConfirm(true)}>
          <Icon name="trash" /> Empty the Recycle Bin
        </button>
        {linkNote && <div className="tiny muted" style={{ marginTop: 8 }}>{linkNote}</div>}
        {recycleNote && <div className="tiny muted" style={{ marginTop: 6 }}>{recycleNote}</div>}
        <ConfirmSheet
          open={recycleConfirm}
          title="Empty the Recycle Bin?"
          body={<div className="muted tiny" style={{ lineHeight: 1.7 }}>This deletes every file in the Recycle Bin on the PC. Windows cannot undo it.</div>}
          confirmLabel="Empty it"
          danger
          onConfirm={() => void emptyBin()}
          onClose={() => setRecycleConfirm(false)}
        />
      </div>
    </>
  )
}

function InfoRow({
  icon,
  title,
  meta,
}: {
  icon: 'wifi' | 'cpu' | 'volume' | 'file' | 'spin' | 'gpu'
  title: string
  meta: string
}) {
  return (
    <div className="list-row">
      <div className="row-icon">
        <Icon name={icon} />
      </div>
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="title break">{title}</div>
        <div className="meta">{meta}</div>
      </div>
    </div>
  )
}
