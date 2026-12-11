import { useEffect, useRef, useState } from 'react'
import type { useRemote } from '../lib/remote'

type Input = ReturnType<typeof useRemote>['input']

/**
 * A gamepad on the phone screen. It sends real key presses to the PC, so it works in any game
 * that takes a keyboard: A is Enter, B is Esc, X is Space, Y is Tab, the stick and the D-pad are
 * the arrow keys. The size follows the screen (vmin and the safe areas), so it fits a small
 * phone and a tablet in both directions.
 */
export function VirtualPad({ input, onClose }: { input: Input; onClose: () => void }) {
  const held = useRef(new Set<string>())
  const stickKey = useRef<string | null>(null)
  const stickRef = useRef<HTMLDivElement | null>(null)
  const [knob, setKnob] = useState({ x: 0, y: 0 })

  const press = (key: string) => {
    if (held.current.has(key)) return
    held.current.add(key)
    input.key(key, true)
  }
  const release = (key: string) => {
    if (!held.current.has(key)) return
    held.current.delete(key)
    input.key(key, false)
  }
  const releaseAll = () => {
    for (const key of [...held.current]) release(key)
    stickKey.current = null
    setKnob({ x: 0, y: 0 })
  }

  // A finger that lifts outside the button must not leave a key held down on the PC.
  useEffect(() => {
    const stop = () => releaseAll()
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
    window.addEventListener('blur', stop)
    return () => {
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      window.removeEventListener('blur', stop)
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
    if (distance > radius && distance > 0) {
      dx = (dx / distance) * radius
      dy = (dy / distance) * radius
    }
    setKnob({ x: dx, y: dy })
    const dead = radius * 0.35
    let next: string | null = null
    if (Math.hypot(dx, dy) > dead) {
      next = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'Right' : 'Left') : dy > 0 ? 'Down' : 'Up'
    }
    if (next !== stickKey.current) {
      if (stickKey.current) release(stickKey.current)
      if (next) press(next)
      stickKey.current = next
    }
  }

  const stickEnd = () => {
    if (stickKey.current) release(stickKey.current)
    stickKey.current = null
    setKnob({ x: 0, y: 0 })
  }

  const hold = (key: string) => ({
    onPointerDown: (event: React.PointerEvent) => {
      event.preventDefault()
      ;(event.target as HTMLElement).setPointerCapture?.(event.pointerId)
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
          <button className="pad-key up" aria-label="Up" {...hold('Up')}>▲</button>
          <button className="pad-key left" aria-label="Left" {...hold('Left')}>◀</button>
          <button className="pad-key right" aria-label="Right" {...hold('Right')}>▶</button>
          <button className="pad-key down" aria-label="Down" {...hold('Down')}>▼</button>
        </div>
      </div>

      <div className="pad-center">
        <button className="pad-key small" onClick={onClose}>Hide pad</button>
        <div className="pad-hint">Keys go to the window in front on the PC</div>
      </div>

      <div className="pad-side pad-right">
        <div className="pad-bumpers">
          <button className="pad-key" aria-label="Left bumper" {...hold('Q')}>L1</button>
          <button className="pad-key" aria-label="Right bumper" {...hold('E')}>R1</button>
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
