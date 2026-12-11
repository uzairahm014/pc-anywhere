import { useMemo, useState } from 'react'
import { Icon } from './Icon'
import { api, type Session } from '../lib/api'
import { ACTION_GROUPS, ACTIONS, type PcAction } from '../lib/actions'

/**
 * Fifty one-tap actions on the Connect screen: links for the big screen, Windows keys and the
 * PC sound keys. The card starts closed so the picture stays near the top of the phone.
 */
export function QuickActions({ session }: { session: Session }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)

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
          <Icon name={open ? 'chevron-right' : 'grid'} /> {open ? 'Hide' : 'Show 50'}
        </button>
      </div>
      {!open && (
        <div className="tiny muted" style={{ lineHeight: 1.7 }}>
          Fifty useful things for the PC: open a site on the big screen, press a Windows key, change the
          sound. All of them act on the real PC.
        </div>
      )}
      {open && (
        <>
          <div className="field">
            <label htmlFor="pca-action-find">Find an action</label>
            <input
              id="pca-action-find"
              className="input"
              placeholder="Search 50 actions"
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
                    className="btn sm"
                    onClick={() => void run(action)}
                    disabled={busy !== null}
                    title={action.hint}
                  >
                    {busy === action.id ? 'Sending…' : action.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div className="tiny muted" style={{ marginTop: 10 }}>
            {shown.length} of 50 actions. The keys go to the window that has focus on the PC.
          </div>
        </>
      )}
      {note && <div className="tiny muted" style={{ marginTop: 8 }}>{note}</div>}
    </div>
  )
}
