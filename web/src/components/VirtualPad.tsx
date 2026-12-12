import { useEffect, useRef, useState } from 'react'
import type { useRemote } from '../lib/remote'

type Input = ReturnType<typeof useRemote>['input']

/**
 * A gamepad on the phone screen. It sends real key presses to the PC, so it works in any game
 * that takes a keyboard: A is Enter, B is Esc, X is Space, Y is Tab, the stick and the D-pad are
 * the arrow keys, L2 and R2 hold Shift and Ctrl, and LMB and RMB click the mouse. The four corners
 * of the D-pad send R, F, 1 and 2. The size follows the screen (vmin and the safe areas), so it
 * fits a small phone and a tablet in both directions.
 *
 * The stick has eight directions. A push to a corner holds two arrows at the same time, so a game
 * can move on a diagonal. Both arrows go up when the finger lifts.
 */

/** One row for each of the eight ways the stick can point, from the right, clockwise. */
const ARROWS: string[][] = [
  ['Right'],
  ['Right', 'Down'],
  ['Down'],
  ['Left', 'Down'],
  ['Left'],
  ['Left', 'Up'],
  ['Up'],
  ['Right', 'Up'],
]

export function VirtualPad({ input, onClose }: { input: Input; onClose: () => void }) {
  const held = useRef(new Set<string>())
  const stickKeys = useRef<string[]>([])
  const pointers = useRef(new Set<number>())
  const stickRef = useRef<HTMLDivElement | null>(null)
  const [knob, setKnob] = useState({ x: 0, y: 0 })
  // The keys that are down. The pad lights them, so a finger on the stick can see the arrows it
  // holds on the PC.
  const [lit, setLit] = useState<string[]>([])
  // A short flash on a shortcut says the press reached the page, even when the PC is busy.
  const [flash, setFlash] = useState<string[]>([])

  const press = (key: string) => {
    if (held.current.has(key)) return
    held.current.add(key)
    input.key(key, true)
    setLit([...held.current])
  }
  const release = (key: string) => {
    if (!held.current.has(key)) return
    held.current.delete(key)
    input.key(key, false)
    setLit([...held.current])
  }
  const releaseAll = () => {
    for (const key of [...held.current]) release(key)
    stickKeys.current = []
    setKnob({ x: 0, y: 0 })
  }

  // A finger that lifts outside the button must not leave a key held down on the PC. The keys stay
  // down while another finger still touches the pad, so a diagonal is not lost.
  useEffect(() => {
    const stop = (event: PointerEvent) => {
      pointers.current.delete(event.pointerId)
      if (pointers.current.size === 0) releaseAll()
    }
    const clear = () => {
      pointers.current.clear()
      releaseAll()
    }
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      window.removeEventListener('blur', clear)
      releaseAll()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const stickMove = (event: React.PointerEvent) => {
    const element = stickRef.current
    if (!element) return
    const rect = element.getBoundingClientRect()
    const radius = rect.width / 2 - 10
    let dx = event.clientX - (rect.left + rect.width / 2)
    let dy = event.clientY - (rect.top + rect.height / 2)
    const distance = Math.hypot(dx, dy)
    if (distance > radius) {
      dx = (dx / distance) * radius
      dy = (dy / distance) * radius
    }
    setKnob({ x: dx, y: dy })
    // Eight ways to point, 45° apart. Past the dead zone a push always picks one row.
    const dead = radius * 0.35
    const next =
      distance > dead ? ARROWS[(Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8] : []
    // A key already down stays down, so a move from one corner to the next keeps one arrow held.
    const before = stickKeys.current
    for (const key of before) if (!next.includes(key)) release(key)
    for (const key of next) if (!before.includes(key)) press(key)
    stickKeys.current = next
  }

  const shortcut = (label: string, send: () => void) => () => {
    send()
    setFlash((prev) => [...prev, label])
    window.setTimeout(() => setFlash((prev) => prev.filter((item) => item !== label)), 280)
  }

  const SHORTCUTS: Array<{ label: string; name: string; send: () => void }> = [
    { label: 'Esc', name: 'Escape', send: () => { input.key('Esc', true); input.key('Esc', false) } },
    { label: 'Tab', name: 'Tab', send: () => { input.key('Tab', true); input.key('Tab', false) } },
    { label: 'A+Tab', name: 'Alt and Tab', send: () => input.combo(['Alt', 'Tab']) },
    { label: 'C+C', name: 'Control and C', send: () => input.combo(['Ctrl', 'C']) },
    { label: 'C+V', name: 'Control and V', send: () => input.combo(['Ctrl', 'V']) },
    { label: '⏎', name: 'Enter', send: () => { input.key('Enter', true); input.key('Enter', false) } },
    { label: '⊞', name: 'Windows key', send: () => input.combo(['Win']) },
  ]

  const stickEnd = () => {
    stickKeys.current = []
    setKnob({ x: 0, y: 0 })
  }

  const hold = (key: string) => ({
    onPointerDown: (event: React.PointerEvent) => {
      event.preventDefault()
      ;(event.target as HTMLElement).setPointerCapture?.(event.pointerId)
      pointers.current.add(event.pointerId)
      press(key)
    },
    onPointerUp: () => release(key),
    onPointerCancel: () => release(key),
    onPointerLeave: () => release(key),
  })

  return (
    <div className="pad" role="group" aria-label="Virtual gamepad">
      <div className="pad-side pad-left">
        <div
          className="pad-stick"
          ref={stickRef}
          onPointerDown={(event) => {
            event.preventDefault()
            ;(event.target as HTMLElement).setPointerCapture?.(event.pointerId)
            pointers.current.add(event.pointerId)
            stickMove(event)
          }}
          onPointerMove={(event) => {
            if (event.buttons === 0 && event.pointerType === 'mouse') return
            stickMove(event)
          }}
          onPointerUp={stickEnd}
          onPointerCancel={stickEnd}
          aria-label="Stick"
        >
          <div className="pad-knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
        </div>
        <div className="pad-dpad">
          <button className={`pad-key up${lit.includes('Up') ? ' on' : ''}`} aria-label="Up" {...hold('Up')}>
            ▲
          </button>
          <button
            className={`pad-key left${lit.includes('Left') ? ' on' : ''}`}
            aria-label="Left"
            {...hold('Left')}
          >
            ◀
          </button>
          <button
            className={`pad-key right${lit.includes('Right') ? ' on' : ''}`}
            aria-label="Right"
            {...hold('Right')}
          >
            ▶
          </button>
          <button
            className={`pad-key down${lit.includes('Down') ? ' on' : ''}`}
            aria-label="Down"
            {...hold('Down')}
          >
            ▼
          </button>
          {/* The four corners of the D-pad carry the keys a game asks for most. */}
          <button className="pad-key corner tl" aria-label="Reload, R" {...hold('R')}>R</button>
          <button className="pad-key corner tr" aria-label="Use, F" {...hold('F')}>F</button>
          <button className="pad-key corner bl" aria-label="Key 1" {...hold('1')}>1</button>
          <button className="pad-key corner br" aria-label="Key 2" {...hold('2')}>2</button>
        </div>
      </div>

      <div className="pad-center">
        <div className="pad-taps" role="group" aria-label="Shortcuts">
          {SHORTCUTS.map((item) => (
            <button
              key={item.name}
              className={`pad-key tap ${flash.includes(item.name) ? 'on' : ''}`}
              aria-label={`Send ${item.name}`}
              onPointerDown={(event) => event.preventDefault()}
              onClick={shortcut(item.name, item.send)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <button className="pad-key small" onClick={onClose}>Hide pad</button>
        <div className="pad-hint">Keys and clicks go to the window in front on the PC</div>
      </div>

      <div className="pad-side pad-right">
        <div className="pad-triggers">
          <button className="pad-key" aria-label="Left trigger, Shift" {...hold('Shift')}>L2</button>
          <button className="pad-key" aria-label="Right trigger, Ctrl" {...hold('Ctrl')}>R2</button>
        </div>
        <div className="pad-bumpers">
          <button className="pad-key" aria-label="Left bumper, Q" {...hold('Q')}>L1</button>
          <button className="pad-key" aria-label="Right bumper, E" {...hold('E')}>R1</button>
        </div>
        <div className="pad-mouse">
          <button
            className="pad-key"
            aria-label="Left click"
            onClick={() => input.button('left', 'click')}
          >
            LMB
          </button>
          <button
            className="pad-key"
            aria-label="Right click"
            onClick={() => input.button('right', 'click')}
          >
            RMB
          </button>
        </div>
        <div className="pad-face">
          <button className="pad-key y" aria-label="Y" {...hold('Tab')}>Y</button>
          <button className="pad-key x" aria-label="X" {...hold('Space')}>X</button>
          <button className="pad-key b" aria-label="B" {...hold('Esc')}>B</button>
          <button className="pad-key a" aria-label="A" {...hold('Enter')}>A</button>
        </div>
      </div>
    </div>
  )
}
