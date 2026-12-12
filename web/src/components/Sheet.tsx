import { createPortal } from 'react-dom'
import type { ReactNode } from 'react'

export function Sheet({
  open,
  title,
  children,
  onClose,
}: {
  open: boolean
  title: string
  children: ReactNode
  onClose: () => void
}) {
  if (!open) return null
  // A sheet goes on the body, not inside the card that opened it. A card sits inside the
  // page, and a long page then pushes a "fixed" sheet down with it.
  return createPortal(
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-handle" />
        <h3>{title}</h3>
        {children}
      </div>
    </>,
    document.body,
  )
}

export function ConfirmSheet({
  open,
  title,
  body,
  confirmLabel = 'Confirm',
  danger,
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  body: ReactNode
  confirmLabel?: string
  danger?: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <Sheet open={open} title={title} onClose={onClose}>
      <div className="sheet-body">{body}</div>
      <div className="btn-row" style={{ marginTop: 18 }}>
        <button className="btn ghost" style={{ flex: 1 }} onClick={onClose}>
          Cancel
        </button>
        <button
          className={`btn ${danger ? 'danger' : 'primary'}`}
          style={{ flex: 1.2 }}
          onClick={() => {
            onConfirm()
            onClose()
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </Sheet>
  )
}
