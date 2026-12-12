import { useCallback, useEffect, useState } from 'react'
import { forgetPc, loadPcs, loadSession, saveSession, type StoredPc } from '../lib/api'
import { relativeTime } from '../lib/format'
import { Icon } from './Icon'

/**
 * The PCs this phone has paired with. One tap switches the whole app to another PC: the picture,
 * the control socket and every API call then go to that PC.
 */
export function PcList() {
  const [pcs, setPcs] = useState<StoredPc[]>([])
  const [current, setCurrent] = useState<string | null>(null)

  const refresh = useCallback(() => {
    setPcs(loadPcs())
    setCurrent(loadSession()?.base ?? null)
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  if (pcs.length === 0) return null

  const use = (pc: StoredPc) => {
    if (pc.base === current) return
    saveSession(pc)
    window.location.reload()
  }

  const remove = (pc: StoredPc) => {
    const inUse = pc.base === current
    forgetPc(pc.base)
    refresh()
    if (inUse) window.location.reload()
  }

  return (
    <div className="card" id="pc-list">
      <div className="card-head">
        <h2>Your PCs</h2>
        <span className="pill">{pcs.length === 1 ? '1 PC' : `${pcs.length} PCs`}</span>
      </div>
      <div className="list">
        {pcs.map((pc) => {
          const inUse = pc.base === current
          return (
            <div className="list-row" key={pc.base} data-pc={pc.base}>
              <div className="row-icon">
                <Icon name="monitor" />
              </div>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="title">
                  {pc.hostName || 'PC'}
                  {inUse && (
                    <span className="pill ok" style={{ marginLeft: 8, fontSize: 11 }}>
                      in use
                    </span>
                  )}
                </div>
                <div className="meta break">
                  {pc.base.replace(/^https?:\/\//, '')} · last seen {relativeTime(pc.lastSeen)}
                </div>
              </div>
              {!inUse && (
                <button className="btn sm" onClick={() => use(pc)} aria-label={`Switch to ${pc.hostName || pc.base}`}>
                  Use
                </button>
              )}
              <button className="icon-btn" onClick={() => remove(pc)} aria-label={`Remove ${pc.hostName || pc.base}`}>
                <Icon name="trash" />
              </button>
            </div>
          )
        })}
      </div>
      <p className="tiny muted" style={{ margin: '10px 0 0' }}>
        One PC is in front at a time. Use switches the picture, the control link and every request to that PC.
        The remove button forgets that PC on this phone only.
      </p>
    </div>
  )
}
