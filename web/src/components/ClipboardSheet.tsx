import { useEffect, useRef, useState } from 'react'
import type { useRemote } from '../lib/remote'

type Input = ReturnType<typeof useRemote>['input']
type Note = { tone: 'busy' | 'ok' | 'bad'; text: string }

/**
 * The clipboard, both ways. The text in the box goes to the PC clipboard, and the PC clipboard
 * comes back into a box on the phone. A line under the buttons says what happened: the text is
 * only called sent when the same text comes back from the PC.
 */
export function ClipboardSheet({
  input,
  clipboard,
  onClose,
}: {
  input: Input
  clipboard: string
  onClose: () => void
}) {
  const [text, setText] = useState('')
  const [note, setNote] = useState<Note | null>(null)
  const [fromPc, setFromPc] = useState<string | null>(null)
  const waiting = useRef<'sent' | 'read' | null>(null)

  useEffect(() => {
    const kind = waiting.current
    if (!kind) return
    waiting.current = null
    if (kind === 'sent') {
      if (clipboard === text) setNote({ tone: 'ok', text: 'Sent to the PC clipboard' })
      else setNote({ tone: 'bad', text: 'The PC clipboard did not take the text' })
      return
    }
    setFromPc(clipboard)
    void navigator.clipboard?.writeText(clipboard).then(
      () => setNote({ tone: 'ok', text: 'Copied from the PC to this phone' }),
      // Safari can refuse outside a gesture: the box still has the text.
      () => setNote({ tone: 'bad', text: 'Read from the PC. Tap Copy to put it on this phone' }),
    )
  }, [clipboard, text])

  // A PC that never answers must not leave "Sending…" on the screen for ever.
  useEffect(() => {
    if (note?.tone !== 'busy') return
    const timer = window.setTimeout(
      () => setNote({ tone: 'bad', text: 'No answer from the PC. Is it still awake?' }),
      6000,
    )
    return () => window.clearTimeout(timer)
  }, [note])

  const send = () => {
    if (!text.trim()) return
    waiting.current = 'sent'
    setNote({ tone: 'busy', text: 'Sending to the PC…' })
    input.clipboardSet(text)
    input.clipboardGet()
  }

  const read = () => {
    waiting.current = 'read'
    setNote({ tone: 'busy', text: 'Reading the PC clipboard…' })
    input.clipboardGet()
  }

  const copy = async () => {
    if (fromPc === null) return
    try {
      await navigator.clipboard.writeText(fromPc)
      setNote({ tone: 'ok', text: 'Copied from the PC to this phone' })
    } catch {
      setNote({ tone: 'bad', text: 'This browser did not let the page copy. Select the text and copy it.' })
    }
  }

  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <div className="sheet" role="dialog" aria-label="Clipboard">
        <div className="sheet-handle" />
        <h3>Clipboard</h3>

        <label className="tiny muted" htmlFor="pca-clip">Text from this phone</label>
        <textarea
          id="pca-clip"
          className="input"
          rows={4}
          placeholder="Type or paste text here"
          value={text}
          onChange={(event) => setText(event.target.value)}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
        />
        <div className="btn-row" style={{ marginTop: 10 }}>
          <button className="btn sm primary" onClick={send} disabled={!text.trim()}>
            Send to the PC
          </button>
          <button className="btn sm" onClick={read}>
            Read from the PC
          </button>
        </div>

        {note && (
          <div
            className="tiny"
            role="status"
            style={{ marginTop: 8, color: note.tone === 'ok' ? '#9df0cd' : note.tone === 'bad' ? '#ffb3b3' : undefined }}
          >
            {note.text}
          </div>
        )}

        {fromPc !== null && (
          <div style={{ marginTop: 14 }}>
            <div className="tiny muted">On the PC clipboard</div>
            <div
              className="glass"
              style={{ marginTop: 6, padding: '8px 10px', borderRadius: 10, fontSize: 12, lineHeight: 1.5, maxHeight: 120, overflowY: 'auto', wordBreak: 'break-word' }}
            >
              {fromPc || 'Empty'}
            </div>
            <button className="btn sm block" style={{ marginTop: 8 }} onClick={() => void copy()}>
              Copy to this phone
            </button>
          </div>
        )}

        <button className="btn ghost sm block" style={{ marginTop: 12 }} onClick={onClose}>
          Close
        </button>
      </div>
    </>
  )
}
