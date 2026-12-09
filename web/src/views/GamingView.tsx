import { useEffect, useState } from 'react'
import { Icon } from '../components/Icon'
import { api, type ConsoleTarget, type Session } from '../lib/api'

export function GamingView({ session, onOpen }: { session: Session; onOpen: () => void }) {
  const [targets, setTargets] = useState<ConsoleTarget[]>([])
  const [error, setError] = useState<string | null>(null)
  const [launching, setLaunching] = useState<string | null>(null)
  const [gamepad, setGamepad] = useState<string | null>(null)

  const load = async () => {
    try {
      const result = await api<{ targets: ConsoleTarget[] }>(session, '/api/consoles')
      setTargets(result.targets)
    } catch (err) {
      setError((err as Error).message)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  useEffect(() => {
    const check = () => {
      const pads = navigator.getGamepads?.() ?? []
      const active = [...pads].find((pad): pad is Gamepad => Boolean(pad && pad.connected))
      setGamepad(active ? active.id : null)
    }
    check()
    window.addEventListener('gamepadconnected', check)
    window.addEventListener('gamepaddisconnected', check)
    return () => {
      window.removeEventListener('gamepadconnected', check)
      window.removeEventListener('gamepaddisconnected', check)
    }
  }, [])

  const start = async (target: ConsoleTarget) => {
    setLaunching(target.id)
    setError(null)
    try {
      await api(session, `/api/consoles/${target.id}/start`, { method: 'POST' })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLaunching(null)
    }
  }

  return (
    <div className="fade-up">
      <div className="card hero">
        <div className="card-head">
          <h2>Game streaming</h2>
          <span className="pill ok">NVENC</span>
        </div>
        <p className="muted" style={{ fontSize: 13.5, margin: '0 0 14px', lineHeight: 1.6 }}>
          The whole desktop streams, so every game works: Steam, Epic, EA, Ubisoft, Xbox, emulators and standalone
          titles. No game launcher integration is needed.
        </p>
        <button className="btn primary block" onClick={onOpen}>
          <Icon name="gamepad" /> Start gaming stream
        </button>
        <div className="stats" style={{ marginTop: 12 }}>
          <div className="stat">
            <div className="k">Transport</div>
            <div className="v" style={{ fontSize: 13 }}>WebRTC</div>
          </div>
          <div className="stat">
            <div className="k">Target</div>
            <div className="v">60–120 <small>fps</small></div>
          </div>
          <div className="stat">
            <div className="k">Codec</div>
            <div className="v" style={{ fontSize: 13 }}>H.264</div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h2>Controller</h2>
          <button className="btn sm" onClick={() => setGamepad(null)}>Recheck</button>
        </div>
        <div className="status-line">
          <span className={`dot ${gamepad ? 'ok' : ''}`} />
          {gamepad ? gamepad : 'No Bluetooth controller detected by Safari'}
        </div>
        <div className="tiny muted" style={{ marginTop: 10, lineHeight: 1.7 }}>
          Pair a controller in iOS Settings → Bluetooth, then press a button. iOS 16.4+ exposes Gamepads to Safari.
          PC ANYWHERE streams the pad as keyboard and mouse input, which works in most games. A true virtual Xbox
          pad needs the ViGEmBus kernel driver; this build does not install kernel drivers.
        </div>
      </div>

      <div className="section-title">Consoles</div>
      <div className="list">
        {(targets.length === 0 ? placeholderTargets : targets).map((target) => (
          <div className="list-row" key={target.id} style={{ alignItems: 'flex-start', paddingTop: 14, paddingBottom: 14 }}>
            <div className="row-icon" style={{ marginTop: 2 }}>
              <Icon name={target.kind === 'capture' ? 'video' : 'gamepad'} />
            </div>
            <div className="grow">
              <div className="title" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                {target.label}
                {!target.available && <span className="pill">not installed</span>}
              </div>
              <div className="meta" style={{ whiteSpace: 'normal', lineHeight: 1.55 }}>{target.note}</div>
              <div className="tiny" style={{ color: 'var(--faint)', marginTop: 4, lineHeight: 1.5 }}>{target.howTo}</div>
              {target.hint && <div className="mono tiny" style={{ color: 'var(--accent)', marginTop: 6 }}>{target.hint}</div>}
            </div>
            <button
              className="btn sm primary"
              style={{ marginTop: 2 }}
              disabled={!target.available || launching === target.id}
              onClick={() => void start(target)}
            >
              {launching === target.id ? '…' : 'Open'}
            </button>
          </div>
        ))}
      </div>

      {error && <div className="notice warn-notice" style={{ marginTop: 12 }}>{error}</div>}

      <div className="card plain" style={{ marginTop: 12 }}>
        <h2>How console streaming works</h2>
        <div className="tiny muted" style={{ lineHeight: 1.75 }}>
          No browser can talk to a PS5 or Xbox console protocol directly. The honest path is on the PC: the console's
          own app (PS Remote Play, Xbox app) runs there, and PC ANYWHERE streams that window. For PS5 this needs the
          console to be on or in Rest Mode with remote play enabled once. For Switch there is no official remote
          play at all — a capture card plus OBS is the only route.
        </div>
      </div>
    </div>
  )
}

const placeholderTargets: ConsoleTarget[] = [
  { id: 'ps5', label: 'PlayStation 5', available: false, kind: 'console', note: 'Checking this PC…', howTo: '', hint: null },
  { id: 'xbox', label: 'Xbox', available: false, kind: 'console', note: 'Checking this PC…', howTo: '', hint: null },
  { id: 'nintendo', label: 'Nintendo Switch', available: false, kind: 'capture', note: 'Checking this PC…', howTo: '', hint: null },
]
