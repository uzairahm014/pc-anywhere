import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon, type IconName } from '../components/Icon'
import { ConfirmSheet, Sheet } from '../components/Sheet'
import { api, type FileEntry, type Listing, type Session } from '../lib/api'
import { bytes, fileIcon } from '../lib/format'

const ICONS: Record<string, IconName> = {
  folder: 'folder',
  image: 'image',
  video: 'video',
  archive: 'zip',
  app: 'app',
  text: 'file',
  audio: 'audio',
  file: 'file',
}

export function FilesView({ session }: { session: Session }) {
  const [listing, setListing] = useState<Listing | null>(null)
  const [path, setPath] = useState<string>('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [selectMode, setSelectMode] = useState(false)
  const [upload, setUpload] = useState<{ name: string; percent: number } | null>(null)
  const [download, setDownload] = useState<{ name: string; percent: number } | null>(null)
  const [renameTarget, setRenameTarget] = useState<FileEntry | null>(null)
  const [newName, setNewName] = useState('')
  const [mkdirOpen, setMkdirOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [info, setInfo] = useState<FileEntry | null>(null)
  const fileInput = useRef<HTMLInputElement | null>(null)

  const load = useCallback(
    async (target?: string) => {
      setBusy(true)
      setError(null)
      try {
        const next = await api<Listing>(session, `/api/fs/list?path=${encodeURIComponent(target ?? path ?? '')}`)
        setListing(next)
        setPath(next.path)
        setSelected([])
      } catch (err) {
        setError((err as Error).message)
      } finally {
        setBusy(false)
      }
    },
    [path, session],
  )

  useEffect(() => {
    void load('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const toggle = (entryPath: string) => {
    setSelected((prev) => (prev.includes(entryPath) ? prev.filter((p) => p !== entryPath) : [...prev, entryPath]))
  }

  const uploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    for (const file of Array.from(files)) {
      await new Promise<void>((resolve) => {
        const xhr = new XMLHttpRequest()
        xhr.open('POST', `${session.base}/api/fs/upload?path=${encodeURIComponent(path || listing?.path || '')}`)
        xhr.setRequestHeader('authorization', `Bearer ${session.token}`)
        xhr.setRequestHeader('x-filename', file.name)
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) setUpload({ name: file.name, percent: Math.round((event.loaded / event.total) * 100) })
        }
        xhr.onload = () => {
          setUpload(null)
          resolve()
        }
        xhr.onerror = () => {
          setError(`Upload failed: ${file.name}`)
          setUpload(null)
          resolve()
        }
        xhr.send(file)
      })
    }
    await load()
  }

  const downloadEntry = async (entry: FileEntry) => {
    setDownload({ name: entry.name, percent: 0 })
    try {
      const response = await fetch(`${session.base}/api/fs/download?path=${encodeURIComponent(entry.path)}`, {
        headers: { authorization: `Bearer ${session.token}` },
      })
      if (!response.ok) throw new Error(`Download failed (${response.status})`)
      const total = Number(response.headers.get('content-length') ?? 0)
      const reader = response.body?.getReader()
      const chunks: BlobPart[] = []
      let received = 0
      if (reader) {
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          if (value) {
            chunks.push(value)
            received += value.length
            if (total) setDownload({ name: entry.name, percent: Math.round((received / total) * 100) })
          }
        }
      }
      const blob = new Blob(chunks)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = entry.name
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      setTimeout(() => URL.revokeObjectURL(url), 20_000)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setDownload(null)
    }
  }

  const removeSelected = async () => {
    try {
      await api(session, '/api/fs/delete', { method: 'POST', body: JSON.stringify({ paths: selected, confirm: true }) })
      setSelectMode(false)
      await load()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const doRename = async () => {
    if (!renameTarget || !newName) return
    const target = `${path}\\${newName}`
    try {
      await api(session, '/api/fs/rename', { method: 'POST', body: JSON.stringify({ from: renameTarget.path, to: target }) })
      setRenameTarget(null)
      await load()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const doMkdir = async () => {
    if (!newName) return
    try {
      await api(session, '/api/fs/mkdir', { method: 'POST', body: JSON.stringify({ path: `${path}\\${newName}` }) })
      setMkdirOpen(false)
      await load()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const doUnzip = async (entry: FileEntry) => {
    try {
      await api(session, '/api/fs/unzip', { method: 'POST', body: JSON.stringify({ path: entry.path, destination: null }) })
      await load()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const crumbs = path.split('\\').filter(Boolean)

  return (
    <div className="fade-up">
      <div className="card" style={{ padding: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button className="icon-btn" onClick={() => listing?.parent && void load(listing.parent)} disabled={!listing?.parent}>
            <Icon name="arrow-left" />
          </button>
          <div className="mono truncate" style={{ flex: 1, color: 'var(--dim)' }} title={path}>
            {crumbs.length ? crumbs.map((c) => c).join(' › ') : 'This PC'}
          </div>
          <button className="icon-btn" onClick={() => void load()} disabled={busy}>
            <Icon name="refresh" />
          </button>
        </div>
        <div className="btn-row" style={{ marginTop: 10 }}>
          <button className="btn sm" onClick={() => fileInput.current?.click()}>
            <Icon name="upload" /> Upload
          </button>
          <button className="btn sm" onClick={() => { setNewName(''); setMkdirOpen(true) }}>
            <Icon name="plus" /> Folder
          </button>
          <button className={`btn sm ${selectMode ? 'primary' : ''}`} onClick={() => { setSelectMode((s) => !s); setSelected([]) }}>
            {selectMode ? `Selected ${selected.length}` : 'Select'}
          </button>
          {selectMode && selected.length > 0 && (
            <>
              <button className="btn sm danger" onClick={() => setConfirmDelete(true)}>
                <Icon name="trash" /> Delete
              </button>
            </>
          )}
        </div>
        <input ref={fileInput} type="file" multiple hidden onChange={(e) => void uploadFiles(e.target.files)} />
        {upload && (
          <div style={{ marginTop: 10 }}>
            <div className="tiny muted">Uploading {upload.name} · {upload.percent}%</div>
            <div className="progress"><span style={{ width: `${upload.percent}%` }} /></div>
          </div>
        )}
        {download && (
          <div style={{ marginTop: 10 }}>
            <div className="tiny muted">Downloading {download.name} · {download.percent}%</div>
            <div className="progress"><span style={{ width: `${download.percent}%` }} /></div>
          </div>
        )}
        {error && <div className="notice warn-notice" style={{ marginTop: 10 }}>{error}</div>}
      </div>

      <div className="list">
        {listing?.entries.length === 0 && <div className="empty">This folder is empty</div>}
        {listing?.entries.map((entry) => {
          const isSelected = selected.includes(entry.path)
          return (
            <div
              key={entry.path}
              className={`list-row ${isSelected ? 'selected' : ''}`}
              onClick={() => {
                if (selectMode) toggle(entry.path)
                else if (entry.dir) void load(entry.path)
                else if (['.zip'].includes(entry.ext)) void doUnzip(entry)
                else setInfo(entry)
              }}
            >
              <div className="row-icon" style={entry.dir ? { color: 'var(--accent)' } : undefined}>
                <Icon name={ICONS[fileIcon(entry)] ?? 'file'} />
              </div>
              <div className="grow">
                <div className="title">{entry.name}</div>
                <div className="meta">
                  {entry.dir ? 'Folder' : bytes(entry.size)} · {new Date(entry.mtime).toLocaleDateString()}
                </div>
              </div>
              {selectMode ? (
                <span className={`dot ${isSelected ? 'ok' : ''}`} />
              ) : (
                <button
                  className="icon-btn"
                  onClick={(event) => {
                    event.stopPropagation()
                    setRenameTarget(entry)
                    setNewName(entry.name)
                  }}
                  aria-label="Rename"
                >
                  <Icon name="more" />
                </button>
              )}
            </div>
          )
        })}
      </div>

      <div className="card plain" style={{ marginTop: 12 }}>
        <div className="tiny muted" style={{ lineHeight: 1.7 }}>
          Tap a ZIP to extract it. Uploads stream straight to the PC and show progress. Destructive actions always
          ask first.
        </div>
      </div>

      <Sheet open={Boolean(renameTarget)} title={renameTarget?.name ?? ''} onClose={() => setRenameTarget(null)}>
        <div className="field">
          <label>New name</label>
          <input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} />
        </div>
        <div className="btn-row">
          {renameTarget && !renameTarget.dir && (
            <button className="btn" onClick={() => { void downloadEntry(renameTarget); setRenameTarget(null) }}>
              <Icon name="download" /> Download
            </button>
          )}
          {renameTarget && renameTarget.ext === '.zip' && (
            <button className="btn" onClick={() => { void doUnzip(renameTarget); setRenameTarget(null) }}>
              <Icon name="zip" /> Extract
            </button>
          )}
          <button className="btn primary" onClick={() => void doRename()}>
            Rename
          </button>
        </div>
      </Sheet>

      <Sheet open={mkdirOpen} title="New folder" onClose={() => setMkdirOpen(false)}>
        <div className="field">
          <label>Folder name</label>
          <input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} autoFocus />
        </div>
        <button className="btn primary block" onClick={() => void doMkdir()}>Create</button>
      </Sheet>

      <Sheet open={Boolean(info)} title="File information" onClose={() => setInfo(null)}>
        {info && (
          <>
            <div className="list">
              <Row k="Name" v={info.name} />
              <Row k="Path" v={info.path} />
              <Row k="Size" v={bytes(info.size)} />
              <Row k="Modified" v={new Date(info.mtime).toLocaleString()} />
              <Row k="Type" v={info.ext || 'unknown'} />
            </div>
            <div className="btn-row" style={{ marginTop: 14 }}>
              <button className="btn primary" onClick={() => void downloadEntry(info)}>
                <Icon name="download" /> Download
              </button>
              <button className="btn" onClick={() => { setRenameTarget(info); setNewName(info.name); setInfo(null) }}>
                Rename
              </button>
            </div>
          </>
        )}
      </Sheet>

      <ConfirmSheet
        open={confirmDelete}
        title="Delete files?"
        danger
        confirmLabel={`Delete ${selected.length} item(s)`}
        body="This removes the selected items from the PC permanently. This cannot be undone."
        onConfirm={() => void removeSelected()}
        onClose={() => setConfirmDelete(false)}
      />
    </div>
  )
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="list-row">
      <div className="grow">
        <div className="meta">{k}</div>
        <div className="title break" style={{ whiteSpace: 'normal' }}>{v}</div>
      </div>
    </div>
  )
}
