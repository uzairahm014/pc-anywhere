import { useEffect, useMemo, useState } from 'react'
import { Icon } from './Icon'
import { api, type Session } from '../lib/api'
import { ACTION_GROUPS, ACTIONS, type PcAction } from '../lib/actions'

/**
 * Two hundred one-tap actions on the Connect screen: links for the big screen, Windows keys and the
 * PC sound keys. The card starts closed so the picture stays near the top of the phone.
 */
export function QuickActions({ session }: { session: Session }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  // The action that waits for its second tap. It clears itself, so a tap in the pocket
  // cannot stay ready for the next tap on the phone.
  const [armed, setArmed] = useState<string | null>(null)

  useEffect(() => {
    if (!armed) return
    const timer = setTimeout(() => setArmed(null), 6000)
    return () => clearTimeout(timer)
  }, [armed])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return ACTIONS
    return ACTIONS.filter((action) =>
      `${action.label} ${action.hint} ${action.group}`.toLowerCase().includes(q),
    )
  }, [query])

  const groups = ACTION_GROUPS.map((name) => ({ name, items: shown.filter((action) => action.group === name) })).filter(
    (group) => group.items.length > 0,
  )

  const run = async (action: PcAction) => {
    // Cut, Close tab and Lock the PC take two taps. The first tap only asks.
    if (action.confirm && armed !== action.id) {
      setArmed(action.id)
      setNote(action.confirm)
      return
    }
    setArmed(null)
    setBusy(action.id)
    setNote(null)
    try {
      if (action.kind === 'open') {
        await api(session, '/api/open', { method: 'POST', body: JSON.stringify({ target: action.target }) })
      } else if (action.kind === 'keys') {
        await api(session, '/api/pc/key', { method: 'POST', body: JSON.stringify({ keys: action.keys }) })
      } else {
        await api(session, '/api/media', { method: 'POST', body: JSON.stringify({ key: action.key }) })
      }
      setNote(action.done)
    } catch (err) {
      setNote((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="card">
      <div className="card-head">
        <h2>One-tap actions</h2>
        <button className={`btn sm ${open ? 'primary' : ''}`} onClick={() => setOpen(!open)} aria-expanded={open}>
          <Icon name={open ? 'chevron-right' : 'grid'} /> {open ? 'Hide' : `Show ${ACTIONS.length}`}
        </button>
      </div>
      {!open && (
        <div className="tiny muted" style={{ lineHeight: 1.7 }}>
          Two hundred useful things for the PC: open a site on the big screen, press a Windows key, change the
          sound, press a single key. All of them act on the real PC.
        </div>
      )}
      {open && (
        <>
          <div className="field">
            <label htmlFor="pca-action-find">Find an action</label>
            <input
              id="pca-action-find"
              className="input"
              placeholder={`Search ${ACTIONS.length} actions`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
            />
          </div>
          {groups.length === 0 && <div className="tiny muted">No action matches “{query}”.</div>}
          {groups.map((group) => (
            <div key={group.name} style={{ marginTop: 12 }}>
              <div className="tiny muted" style={{ marginBottom: 6, letterSpacing: 0.4, textTransform: 'uppercase' }}>
                {group.name}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {group.items.map((action) => (
                  <button
                    key={action.id}
                    className={`btn sm${armed === action.id ? ' primary' : ''}`}
                    onClick={() => void run(action)}
                    disabled={busy !== null}
                    title={action.confirm ?? action.hint}
                  >
                    {busy === action.id ? 'Sending…' : armed === action.id ? `Tap again: ${action.label}` : action.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div className="tiny muted" style={{ marginTop: 10 }}>
            {shown.length} of {ACTIONS.length} actions. The keys go to the window that has focus on the PC.{' '}
            {ACTIONS.filter((action) => action.confirm).length} of them ask for a second tap, because they change
            or close something.
          </div>
        </>
      )}
      {note && <div className="tiny muted" style={{ marginTop: 8 }}>{note}</div>}
    </div>
  )
}
