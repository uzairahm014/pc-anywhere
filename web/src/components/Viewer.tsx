import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from './Icon'
import { VirtualPad } from './VirtualPad'
import { ClipboardSheet } from './ClipboardSheet'
import { AudioBar } from './AudioBar'
import { normalizePoint, useRemote, type RemoteOptions } from '../lib/remote'
import { keepScreenOn } from '../lib/wakeLock'
import type { Session } from '../lib/api'
import { bytes } from '../lib/format'

type Props = {
  session: Session
  options: RemoteOptions
  gaming?: boolean
  onClose: () => void
  monitors?: Array<{ index: number; width: number; height: number; primary: boolean }>
  onMonitor?: (index: number) => void
}

type Point = { x: number; y: number }

const KEYS_ROW_1 = ['Esc', 'Tab', 'Win', 'Ctrl', 'Alt', 'Shift', 'Enter', 'Backspace']
const KEYS_ROW_2 = ['Left', 'Up', 'Down', 'Right', 'Home', 'End', 'PageUp', 'PageDown']

export function Viewer({ session, options, gaming, onClose, monitors = [], onMonitor }: Props) {
  const remote = useRemote(session, options)
  const [compact, setCompact] = useState(true)
  const [keyboardOpen, setKeyboardOpen] = useState(false)
  const [padOpen, setPadOpen] = useState(Boolean(gaming))
  const [trackpad, setTrackpad] = useState(!gaming)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 })
  const [held, setHeld] = useState<string[]>([])
  const [showStats, setShowStats] = useState(gaming)
  const [draft, setDraft] = useState('')
  const [clipOpen, setClipOpen] = useState(false)
  const [paused, setPaused] = useState(false)
  const [qualityOpen, setQualityOpen] = useState(false)
  // What the phone asked the PC for. The host answers with what it really started.
  const [quality, setQuality] = useState({ height: 0, fps: options.fps, bitrate: options.bitrate })
  const [qualityNote, setQualityNote] = useState<string | null>(null)

  const stageRef = useRef<HTMLDivElement | null>(null)
  const videoRef = remote.videoRef
  const pointers = useRef(new Map<number, Point>())
  const gesture = useRef({
    moved: 0,
    longPress: 0 as number,
    last: { x: 0, y: 0 },
    pinch: 0,
    tapAt: 0,
    twoAt: 0,
    twoMoved: false,
    lastTwoTap: 0,
  })
  const textRef = useRef<HTMLInputElement | null>(null)
  const lastText = useRef('')

  useEffect(() => {
    void remote.start()
    return () => {
      void remote.stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.base])

  // The phone must not sleep in the middle of a game or a copy.
  useEffect(() => keepScreenOn(), [])

  // A screen switch needs a new offer, so the stream starts again with the other display.
  const monitorRef = useRef(options.monitor)
  useEffect(() => {
    if (monitorRef.current === options.monitor) return
    monitorRef.current = options.monitor
    void (async () => {
      await remote.stop()
      await remote.start()
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options.monitor])

  // Out of the way, the page stops drawing the stream and asks for a fresh frame when it comes
  // back. The sockets stay open, so the PC is not paired again and the link is not rebuilt.
  useEffect(() => {
    const onVisibility = () => {
      const hidden = document.visibilityState === 'hidden'
      const video = videoRef.current
      setPaused(hidden)
      if (!video) return
      if (hidden) video.pause()
      else {
        remote.input.keyframe()
        void video.play().catch(() => undefined)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [remote.input, videoRef])

  useEffect(() => {
    const video = videoRef.current
    if (video && 'playsInline' in video) {
      video.playsInline = true
      video.muted = false
      video.volume = 1
    }
  }, [videoRef, remote.status])

  const aspect = useMemo(() => {
    const video = videoRef.current
    const vw = video?.videoWidth || options.monitor >= 0 ? 16 : 16
    return vw
  }, [videoRef, options.monitor])

  const sendPoint = useCallback(
    (event: React.PointerEvent) => {
      const stage = stageRef.current
      const video = videoRef.current
      if (!stage || !video) return
      if (trackpad) return
      const point = normalizePoint(event, stage, video.videoWidth, video.videoHeight, zoom, pan)
      remote.input.move(point.x, point.y)
    },
    [pan, remote.input, trackpad, videoRef, zoom],
  )

  const onPointerDown = (event: React.PointerEvent) => {
    ;(event.target as HTMLElement).setPointerCapture?.(event.pointerId)
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    gesture.current.moved = 0
    gesture.current.last = { x: event.clientX, y: event.clientY }

    if (pointers.current.size === 1) {
      gesture.current.longPress = window.setTimeout(() => {
        remote.input.button('right', 'click')
        gesture.current.moved = 999
      }, 520)
      if (!trackpad) sendPoint(event)
    } else if (pointers.current.size === 2) {
      window.clearTimeout(gesture.current.longPress)
      const [a, b] = [...pointers.current.values()]
      gesture.current.pinch = Math.hypot(a.x - b.x, a.y - b.y)
      gesture.current.twoAt = Date.now()
      gesture.current.twoMoved = false
    }
  }

  const onPointerMove = (event: React.PointerEvent) => {
    if (!pointers.current.has(event.pointerId)) return
    const previous = pointers.current.get(event.pointerId) as Point
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })

    if (pointers.current.size === 1) {
      const dx = event.clientX - previous.x
      const dy = event.clientY - previous.y
      gesture.current.moved += Math.abs(dx) + Math.abs(dy)
      if (gesture.current.moved > 6) window.clearTimeout(gesture.current.longPress)
      if (trackpad) {
        remote.input.moveRel(Math.round(dx * 1.6), Math.round(dy * 1.6))
      } else {
        sendPoint(event)
      }
      return
    }

    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      const distance = Math.hypot(a.x - b.x, a.y - b.y)
      const delta = distance - gesture.current.pinch
      gesture.current.pinch = distance
      const centerX = (a.x + b.x) / 2
      const centerY = (a.y + b.y) / 2
      const moveX = centerX - gesture.current.last.x
      const moveY = centerY - gesture.current.last.y
      gesture.current.last = { x: centerX, y: centerY }
      // Fingers that wander are a zoom or a scroll, never a tap.
      if (Math.abs(delta) > 10 || Math.abs(moveX) + Math.abs(moveY) > 10) gesture.current.twoMoved = true
      if (Math.abs(delta) > 12) {
        setZoom((z) => Math.min(4, Math.max(1, z * (1 + delta / 400))))
        return
      }
      if (Math.abs(moveY) > Math.abs(moveX)) remote.input.wheel(Math.round(-moveY * 2.4))
      else remote.input.hwheel(Math.round(moveX * 2.4))
    }
  }

  const onPointerUp = (event: React.PointerEvent) => {
    window.clearTimeout(gesture.current.longPress)
    const wasSingle = pointers.current.size === 1
    const wasTwo = pointers.current.size > 1 || gesture.current.twoAt !== 0
    pointers.current.delete(event.pointerId)

    // Two fingers that touch and lift twice, without moving, are a right click.
    if (pointers.current.size === 0 && gesture.current.twoAt) {
      const now = Date.now()
      const quick = now - gesture.current.twoAt < 280 && !gesture.current.twoMoved
      gesture.current.twoAt = 0
      if (quick) {
        if (now - gesture.current.lastTwoTap < 450) {
          remote.input.button('right', 'click')
          gesture.current.lastTwoTap = 0
        } else {
          gesture.current.lastTwoTap = now
        }
      }
      return
    }

    // The second finger of a pair must not count as a one-finger tap.
    if (!wasSingle || wasTwo) return
    if (gesture.current.moved < 8) {
      const now = Date.now()
      if (now - gesture.current.tapAt < 280) {
        remote.input.button('left', 'double')
        gesture.current.tapAt = 0
      } else {
        gesture.current.tapAt = now
        window.setTimeout(() => {
          if (gesture.current.tapAt === now) {
            remote.input.button('left', 'click')
            gesture.current.tapAt = 0
          }
        }, 210)
      }
    }
  }

  const toggleHold = (key: string) => {
    const down = !held.includes(key)
    remote.input.key(key, down)
    setHeld((prev) => (down ? [...prev, key] : prev.filter((k) => k !== key)))
  }

  const sendTextDelta = (value: string) => {
    const previous = lastText.current
    if (value.length > previous.length && value.startsWith(previous)) {
      remote.input.text(value.slice(previous.length))
    } else if (value.length < previous.length) {
      const removed = previous.length - value.length
      for (let i = 0; i < removed; i++) remote.input.key('Backspace', true)
      for (let i = 0; i < removed; i++) remote.input.key('Backspace', false)
    } else if (value !== previous) {
      remote.input.text(value)
    }
    lastText.current = value
    setDraft(value)
  }

  const toggleFullscreen = async () => {
    const element = document.documentElement
    try {
      if (!document.fullscreenElement) await element.requestFullscreen?.()
      else await document.exitFullscreen?.()
    } catch {
      setCompact((c) => !c)
    }
  }

  const pasteToPc = async () => {
    try {
      const text = await navigator.clipboard.readText()
      if (!text) return
      remote.input.clipboardSet(text)
      remote.input.combo(['Ctrl', 'V'])
    } catch {
      remote.input.clipboardGet()
    }
  }

  const statusTone =
    remote.status === 'live' ? 'ok' : ['error', 'offline', 'blocked'].includes(remote.status) ? 'bad' : 'warn'
  const linkLabel =
    remote.status === 'live'
      ? 'Connected'
      : remote.status === 'reconnecting'
        ? 'Reconnecting…'
        : remote.status === 'offline'
          ? 'Offline'
          : remote.status === 'blocked'
            ? 'Blocked'
            : 'Connecting…'

  return (
    <div className="viewer" style={compact ? { paddingTop: 0 } : undefined}>
      <div className="viewer-stage" ref={stageRef}>
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={false}
          className="viewer-media"
          style={{
            transform: `scale(${zoom}) translate(${pan.x / zoom}px, ${pan.y / zoom}px)`,
            objectFit: 'contain',
            display: remote.mode === 'compat' ? 'none' : 'block',
          }}
        />
        <canvas ref={remote.canvasRef} style={{ display: remote.mode === 'compat' ? 'block' : 'none' }} />
        <div
          className="viewer-overlay"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onContextMenu={(e) => e.preventDefault()}
        />
        {['connecting', 'error', 'offline', 'blocked'].includes(remote.status) && (
          <div className="connecting">
            <div>
              <div className="spinner" />
              <div style={{ fontWeight: 600, marginBottom: 6 }}>
                {remote.status === 'blocked'
                  ? 'Blocked by the PC'
                  : remote.status === 'offline'
                    ? 'The PC link is offline'
                    : remote.status === 'error'
                      ? 'Could not start the stream'
                      : 'Connecting to your PC'}
              </div>
              <div className="tiny muted" style={{ maxWidth: 300, margin: '0 auto', lineHeight: 1.5 }}>
                {remote.status === 'blocked'
                  ? 'This PC removed access for this phone. Pair again with a new code from the PC.'
                  : (remote.error ?? 'Requesting an NVIDIA encode session and opening the encrypted media channel.')}
              </div>
              {['error', 'offline'].includes(remote.status) && (
                <div className="btn-row" style={{ justifyContent: 'center', marginTop: 16 }}>
                  <button className="btn" onClick={() => { void remote.stop(); void remote.start() }}>
                    Try again
                  </button>
                  <button className="btn ghost" onClick={onClose}>
                    Back
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="viewer-top" style={{ opacity: compact ? 0.18 : 1 }}>
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          <Icon name="arrow-left" />
        </button>
        <div className="badge glass">
          <span className={`dot ${statusTone} ${remote.status === 'live' ? 'live' : ''}`} />
          <span>{remote.status === 'live' ? `${remote.stats.fps || options.fps} fps` : remote.status}</span>
          <span className="muted">·</span>
          <span>{remote.stats.rtt ? `${remote.stats.rtt} ms` : '—'}</span>
          {remote.mode === 'compat' && <span className="pill">compat</span>}
        </div>
        <div className="spacer" />
        <button
          className={`icon-btn ${qualityOpen ? 'active' : ''}`}
          onClick={() => setQualityOpen((q) => !q)}
          aria-label="Quality"
        >
          <Icon name="sliders" />
        </button>
        <button className="icon-btn" onClick={() => setShowStats((s) => !s)} aria-label="Stats">
          <Icon name="info" />
        </button>
        <button className="icon-btn" onClick={() => void toggleFullscreen()} aria-label="Fullscreen">
          <Icon name="expand" />
        </button>
      </div>

      <div
        className={`viewer-pill pill ${remote.status === 'live' ? 'ok' : remote.status === 'offline' ? 'bad' : 'warn'}`}
        role="status"
        aria-live="polite"
      >
        <span className={`dot ${remote.status === 'live' ? 'ok live' : remote.status === 'offline' ? 'bad' : 'warn'}`} />
        {linkLabel}
      </div>

      {monitors.length > 0 && (
        <div className="viewer-displays" role="group" aria-label="Displays">
          <span className="tiny muted">
            Screen {(options.monitor ?? 0) + 1} of {monitors.length}
          </span>
          {monitors.map((monitor) => (
            <button
              key={monitor.index}
              className={`pill ${monitor.index === options.monitor ? 'ok' : ''}`}
              aria-pressed={monitor.index === options.monitor}
              onClick={() => onMonitor?.(monitor.index)}
            >
              {monitor.index + 1}
              {monitor.width > 0 && <span className="muted">{monitor.width}×{monitor.height}</span>}
            </button>
          ))}
        </div>
      )}

      {paused && (
        <div className="viewer-paused glass" role="status">
          Paused while the page is out of sight
        </div>
      )}

      {qualityOpen && (
        <div
          className="glass quality"
          id="quality-panel"
          role="group"
          aria-label="Picture quality"
          style={{
            position: 'absolute',
            top: 'calc(58px + var(--safe-top))',
            left: 12,
            right: 12,
            padding: '12px 14px',
            fontSize: 12,
            zIndex: 7,
            color: '#cfe0f2',
          }}
        >
          <QualityRow
            label="Resolution"
            value={`${quality.height || 0}`}
            options={[
              { label: '720p', value: 720 },
              { label: '1080p', value: 1080 },
              { label: 'Native', value: 0 },
            ]}
            onPick={(height) => {
              const next = { ...quality, height: Number(height) }
              setQuality(next)
              void remote.tune({ height: next.height }).then((settings) => {
                if (settings) setQualityNote(`PC applied ${settings.height || 'native'}p at ${settings.fps} fps, ${settings.bitrateMbps} Mbps`)
              })
            }}
          />
          <QualityRow
            label="Frame rate"
            value={`${quality.fps}`}
            options={[
              { label: '30', value: 30 },
              { label: '60', value: 60 },
            ]}
            onPick={(fps) => {
              const next = { ...quality, fps: Number(fps) }
              setQuality(next)
              void remote.tune({ fps: next.fps }).then((settings) => {
                if (settings) setQualityNote(`PC applied ${settings.height || 'native'}p at ${settings.fps} fps, ${settings.bitrateMbps} Mbps`)
              })
            }}
          />
          <QualityRow
            label="Bitrate"
            value={`${quality.bitrate}`}
            options={[
              { label: '2 Mbps', value: 2 },
              { label: '6 Mbps', value: 6 },
              { label: '12 Mbps', value: 12 },
            ]}
            onPick={(bitrate) => {
              const next = { ...quality, bitrate: Number(bitrate) }
              setQuality(next)
              void remote.tune({ bitrateMbps: next.bitrate }).then((settings) => {
                if (settings) setQualityNote(`PC applied ${settings.height || 'native'}p at ${settings.fps} fps, ${settings.bitrateMbps} Mbps`)
              })
            }}
          />
          <div
            className="quality-live"
            style={{ marginTop: 10, fontWeight: 650 }}
            data-rtt={remote.stats.rtt}
            data-fps={remote.stats.fps}
            data-bitrate={remote.stats.host?.bitrateMbps ?? quality.bitrate}
            data-height={remote.stats.height}
          >
            {remote.stats.rtt || '—'} ms · {remote.stats.fps || quality.fps} fps ·{' '}
            {remote.stats.host?.bitrateMbps ?? quality.bitrate} Mbps
          </div>
          <div className="tiny muted" style={{ marginTop: 4 }}>
            {qualityNote ?? 'The picture size, rate and bitrate change without closing the link.'}
          </div>
        </div>
      )}

      {remote.micOn && (
        <div className="glass mic-chip" role="status" style={{ position: 'absolute', right: 12, bottom: 150, padding: '8px 12px', zIndex: 7, fontSize: 12 }}>
          <span className={`dot ${remote.micMuted ? 'warn' : 'bad live'}`} />{' '}
          {remote.micMuted ? 'Mic muted' : 'Mic on'}
          <button className="pill" style={{ marginLeft: 10 }} onClick={() => remote.setMicMuted(!remote.micMuted)}>
            {remote.micMuted ? 'Unmute' : 'Mute'}
          </button>
        </div>
      )}

      {showStats && (
        <div
          className="glass"
          style={{
            position: 'absolute',
            top: 'calc(58px + var(--safe-top))',
            right: 12,
            padding: '10px 12px',
            fontSize: 11.5,
            lineHeight: 1.7,
            zIndex: 6,
            color: '#cfe0f2',
            minWidth: 150,
          }}
        >
          <div className="muted">Resolution</div>
          <div>{remote.stats.width || '—'} × {remote.stats.height || '—'}</div>
          <div className="muted" style={{ marginTop: 6 }}>Bitrate</div>
          <div>{remote.stats.host?.bitrateMbps ?? options.bitrate} Mbps</div>
          <div className="muted" style={{ marginTop: 6 }}>Transport</div>
          <div>{remote.mode === 'webrtc' ? 'WebRTC / SRTP' : remote.mode === 'compat' ? 'WebSocket / H.264' : '—'}</div>
          <div className="muted" style={{ marginTop: 6 }}>Received</div>
          <div>{bytes(remote.stats.host?.videoBytes ?? 0)}</div>
        </div>
      )}

      <div className="viewer-bottom glass" style={{ opacity: compact ? 0.2 : 1 }}>
        <button className={`icon-btn ${trackpad ? 'active' : ''}`} onClick={() => setTrackpad((t) => !t)} aria-label="Trackpad">
          <Icon name={trackpad ? 'mouse' : 'phone'} />
        </button>
        <button className={`icon-btn ${keyboardOpen ? 'active' : ''}`} onClick={() => setKeyboardOpen((k) => !k)} aria-label="Keyboard">
          <Icon name="keyboard" />
        </button>
        <button className={`icon-btn ${padOpen ? 'active' : ''}`} onClick={() => setPadOpen((p) => !p)} aria-label="Gamepad">
          <Icon name="gamepad" />
        </button>
        <button className="icon-btn" onClick={() => void pasteToPc()} aria-label="Paste">
          <Icon name="clipboard" />
        </button>
        <button
          className={`icon-btn ${remote.micOn ? 'active' : ''}`}
          onClick={() => {
            if (remote.micOn) void remote.stopMic()
            else void remote.startMic()
          }}
          aria-label="Push to talk"
          aria-pressed={remote.micOn}
        >
          <Icon name="mic" />
        </button>
        <button className={`icon-btn ${clipOpen ? 'active' : ''}`} onClick={() => setClipOpen(true)} aria-label="Clipboard">
          <Icon name="copy" />
        </button>
        <button className="icon-btn" onClick={() => remote.input.combo(['Win', 'D'])} aria-label="Desktop">
          <Icon name="desktop" />
        </button>
        <button className="icon-btn" onClick={() => remote.input.combo(['Alt', 'Tab'])} aria-label="Switch app">
          <Icon name="grid" />
        </button>
        <button className="icon-btn" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }) }} aria-label="Reset zoom">
          <Icon name="shrink" />
        </button>
        <button className="icon-btn" onClick={() => remote.input.combo(['Win'])} aria-label="Windows key">
          <Icon name="play" />
        </button>
      </div>

      {!padOpen && !clipOpen && (
        <AudioBar video={videoRef} ready={remote.status === 'live'} paused={paused} probe={remote.audioLevel} />
      )}

      {padOpen && <VirtualPad input={remote.input} onClose={() => setPadOpen(false)} />}

      {clipOpen && (
        <ClipboardSheet input={remote.input} clipboard={remote.clipboard} onClose={() => setClipOpen(false)} />
      )}

      {keyboardOpen && (
        <div className="keyboard-bar">
          <div className="key-rows">
            <div className="key-row">
              {KEYS_ROW_1.map((key) => (
                <button
                  key={key}
                  className={`key ${held.includes(key) ? 'on' : ''}`}
                  onClick={() => {
                    if (['Win', 'Ctrl', 'Alt', 'Shift'].includes(key)) {
                      toggleHold(key)
                    } else {
                      remote.input.key(key, true)
                      remote.input.key(key, false)
                    }
                  }}
                >
                  {key === 'Win' ? '⊞' : key === 'Backspace' ? '⌫' : key === 'Enter' ? '⏎' : key}
                </button>
              ))}
            </div>
            <div className="key-row">
              {KEYS_ROW_2.map((key) => (
                <button key={key} className="key" onClick={() => { remote.input.key(key, true); remote.input.key(key, false) }}>
                  {key.replace('Page', 'Pg')}
                </button>
              ))}
            </div>
          </div>
          <input
            ref={textRef}
            className="input"
            placeholder="Type to your PC…"
            value={draft}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => sendTextDelta(e.target.value)}
            onFocus={() => { lastText.current = draft }}
          />
        </div>
      )}
    </div>
  )
}

/** One line of the quality panel: a label and three or so choices. */
function QualityRow({
  label,
  value,
  options,
  onPick,
}: {
  label: string
  value: string
  options: Array<{ label: string; value: number }>
  onPick: (value: number) => void
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
      <span className="muted" style={{ width: 78, flex: '0 0 auto' }}>
        {label}
      </span>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {options.map((option) => (
          <button
            key={option.value}
            className={`pill ${value === String(option.value) ? 'ok' : ''}`}
            onClick={() => onPick(option.value)}
            data-quality={`${label}:${option.value}`}
            aria-pressed={value === String(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}
