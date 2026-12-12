import { useCallback, useEffect, useState } from 'react'
import { Icon } from './Icon'
import { api, type Session } from '../lib/api'
import { bytes, relativeTime } from '../lib/format'

type Entry = { name: string; path: string; dir: boolean; size: number; mtime: number; ext: string }

/**
 * Files from one folder on the PC, and the clipboard picture going the other way. The folder is
 * the one the phone already sends files to; a typed path opens another one.
 */
export function PcFiles({ session }: { session: Session | null }) {
  const [folder, setFolder] = useState('')
  const [folderInput, setFolderInput] = useState('')
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [percent, setPercent] = useState<number | null>(null)
  const [received, setReceived] = useState<number | null>(null)

  const load = useCallback(
    async (target?: string) => {
      if (!session) return
      setError(null)
      try {
        const result = await api<{ folder: string; entries: Entry[] }>(
          session,
          `/api/fs/panel${target ? `?path=${encodeURIComponent(target)}` : ''}`,
        )
        setFolder(result.folder)
        setFolderInput(result.folder)
        setEntries(result.entries.filter((entry) => !entry.dir))
      } catch (err) {
        setError((err as Error).message)
        setEntries([])
      }
    },
    [session],
  )

  useEffect(() => {
    void load()
  }, [load])

  const download = async (entry: Entry) => {
    if (!session) return
    setBusy(entry.path)
    setPercent(0)
    setReceived(null)
    setNote(`Getting ${entry.name}…`)
    try {
      const response = await fetch(`${session.base}/api/fs/download?path=${encodeURIComponent(entry.path)}`, {
        headers: { authorization: `Bearer ${session.token}` },
      })
      if (!response.ok) throw new Error(`the PC refused the file (${response.status})`)
      const total = Number(response.headers.get('content-length') ?? entry.size)
      const reader = response.body?.getReader()
      const chunks: Uint8Array[] = []
      let count = 0
      if (reader) {
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          chunks.push(value)
          count += value.length
          setPercent(total ? Math.min(100, Math.round((count / total) * 100)) : null)
        }
      }
      const blob = new Blob(chunks as BlobPart[])
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = entry.name
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 20_000)
      setReceived(count)
      setNote(`${entry.name} is on this phone · ${bytes(count)} of ${bytes(total)}`)
    } catch (err) {
      setNote(`The file did not come: ${(err as Error).message}`)
    } finally {
      setBusy(null)
      setPercent(null)
    }
  }

  const saveClipboardPicture = async () => {
    if (!session) return
    setBusy('clipboard')
    setNote('Reading the clipboard picture…')
    try {
      if (!navigator.clipboard || !('read' in navigator.clipboard)) {
        throw new Error('this browser cannot read the clipboard. Copy the picture in Photos, then use Send from the phone.')
      }
      const items = await navigator.clipboard.read()
      const item = items.find((entry) => entry.types.includes('image/png'))
      if (!item) throw new Error('the clipboard holds no PNG picture. Copy a picture first.')
      const blob = await item.getType('image/png')
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result).replace(/^data:image\/png;base64,/, ''))
        reader.onerror = () => reject(new Error('the picture could not be read'))
        reader.readAsDataURL(blob)
      })
      const result = await api<{ name: string; bytes: number; folder: string }>(session, '/api/fs/clipboard-image', {
        method: 'POST',
        body: JSON.stringify({ data: base64, folder: folder || undefined }),
      })
      setNote(`Saved ${result.name} (${bytes(result.bytes)}) in ${result.folder}`)
      void load(folder)
    } catch (err) {
      setNote(`The picture was not saved: ${(err as Error).message}`)
    } finally {
      setBusy(null)
    }
  }

  if (!session) return null

  return (
    <div className="card" id="pc-files" data-received={received ?? ''}>
      <div className="card-head">
        <h2>Files from the PC</h2>
        <button className="btn sm" onClick={() => void load(folderInput)} disabled={busy !== null}>
          <Icon name="refresh" /> Refresh
        </button>
      </div>
      <div className="field" style={{ marginBottom: 10 }}>
        <label>Folder on the PC</label>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            className="input mono"
            value={folderInput}
            onChange={(event) => setFolderInput(event.target.value)}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            style={{ fontSize: 12.5 }}
          />
          <button className="btn sm" onClick={() => void load(folderInput)} disabled={!folderInput || busy !== null}>
            Open
          </button>
        </div>
      </div>
      {entries === null && <div className="tiny muted">Reading {folderInput || 'the folder'}…</div>}
      {entries?.length === 0 && !error && <div className="tiny muted">This folder holds no files.</div>}
      {error && <div className="tiny muted">The folder could not be read: {error}</div>}
      <div className="list">
        {entries?.map((entry) => (
          <button
            key={entry.path}
            className="list-row"
            data-file={entry.name}
            onClick={() => void download(entry)}
            disabled={busy !== null}
          >
            <div className="row-icon">
              <Icon name={entry.ext === '.png' || entry.ext === '.jpg' || entry.ext === '.jpeg' ? 'image' : entry.ext === '.mp4' || entry.ext === '.mov' ? 'video' : 'file'} />
            </div>
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="title" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {entry.name}
              </div>
              <div className="meta">
                {bytes(entry.size)} · {new Date(entry.mtime).toLocaleString()} ({relativeTime(entry.mtime)})
              </div>
            </div>
            <Icon name="download" className="muted" />
          </button>
        ))}
      </div>
      {percent !== null && (
        <div style={{ marginTop: 10 }}>
          <div className="tiny muted">{percent}%</div>
          <div className="progress">
            <span style={{ width: `${percent}%` }} />
          </div>
        </div>
      )}
      <button className="btn block" style={{ marginTop: 12 }} onClick={() => void saveClipboardPicture()} disabled={busy !== null}>
        <Icon name="image" /> {busy === 'clipboard' ? 'Saving…' : 'Save the clipboard picture on the PC'}
      </button>
      <div className="tiny muted" id="pc-files-note" style={{ marginTop: 8 }}>
        {note ?? 'Tap a file to get it on this phone. A copied picture becomes a PNG in the folder above.'}
      </div>
    </div>
  )
}
