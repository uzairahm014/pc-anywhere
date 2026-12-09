import { useCallback, useEffect, useMemo, useState } from 'react'
import { Icon } from '../components/Icon'
import { ConfirmSheet, Sheet } from '../components/Sheet'
import { api, type InstalledApp, type Job, type RunningApp, type Session } from '../lib/api'

type Tab = 'installed' | 'running' | 'install'

export function AppsView({ session }: { session: Session }) {
  const [tab, setTab] = useState<Tab>('installed')
  const [installed, setInstalled] = useState<InstalledApp[]>([])
  const [running, setRunning] = useState<RunningApp[]>([])
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [job, setJob] = useState<Job | null>(null)
  const [wingetQuery, setWingetQuery] = useState('')
  const [wingetOutput, setWingetOutput] = useState('')
  const [uninstallTarget, setUninstallTarget] = useState<{ name: string; uninstall: string } | null>(null)
  const [closeTarget, setCloseTarget] = useState<RunningApp | null>(null)

  const loadInstalled = useCallback(
    async (force = false) => {
      setBusy(true)
      try {
        const result = await api<{ apps: InstalledApp[] }>(session, `/api/apps?force=${force ? 1 : 0}`)
        setInstalled(result.apps)
        setError(null)
      } catch (err) {
        setError((err as Error).message)
      } finally {
        setBusy(false)
      }
    },
    [session],
  )

  const loadRunning = useCallback(async () => {
    try {
      const result = await api<{ apps: RunningApp[] }>(session, '/api/apps/running')
      setRunning(result.apps)
    } catch (err) {
      setError((err as Error).message)
    }
  }, [session])

  useEffect(() => {
    void loadInstalled()
    void loadRunning()
  }, [loadInstalled, loadRunning])

  useEffect(() => {
    if (!job || job.status !== 'running') return
    const timer = window.setInterval(async () => {
      try {
        const next = await api<Job>(session, `/api/jobs/${job.id}`)
        setJob(next)
      } catch {
        /* host busy */
      }
    }, 1200)
    return () => window.clearInterval(timer)
  }, [job, session])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return installed
    return installed.filter((app) => app.name.toLowerCase().includes(q) || app.publisher.toLowerCase().includes(q))
  }, [installed, query])

  const launch = async (app: InstalledApp) => {
    try {
      await api(session, '/api/apps/launch', {
        method: 'POST',
        body: JSON.stringify({ path: app.location }),
      })
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const searchWinget = async () => {
    if (!wingetQuery.trim()) return
    setBusy(true)
    try {
      const text = await api<string>(session, `/api/apps/search?q=${encodeURIComponent(wingetQuery)}`)
      setWingetOutput(text)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const install = async (id: string) => {
    try {
      const next = await api<Job>(session, '/api/apps/install', { method: 'POST', body: JSON.stringify({ id }) })
      setJob(next)
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const parseWinget = (text: string): Array<{ id: string; name: string; version: string }> => {
    const lines = text.split('\n')
    const rows: Array<{ id: string; name: string; version: string }> = []
    for (const line of lines) {
      if (!/^[\w.\-]+\.[\w.\-]+/.test(line.trim())) continue
      const parts = line.trim().split(/\s{2,}/)
      if (parts.length >= 3) rows.push({ name: parts[0], id: parts[1], version: parts[2] })
    }
    return rows.slice(0, 25)
  }

  return (
    <div className="fade-up">
      <div className="btn-row" style={{ marginBottom: 12 }}>
        {(['installed', 'running', 'install'] as Tab[]).map((item) => (
          <button key={item} className={`btn sm ${tab === item ? 'primary' : ''}`} onClick={() => setTab(item)}>
            {item === 'installed' ? 'Installed' : item === 'running' ? 'Running' : 'Install'}
          </button>
        ))}
        <div className="spacer" />
        <button className="btn sm" onClick={() => void (tab === 'running' ? loadRunning() : loadInstalled(true))} disabled={busy}>
          <Icon name="refresh" />
        </button>
      </div>

      {error && <div className="notice warn-notice" style={{ marginBottom: 12 }}>{error}</div>}

      {tab === 'installed' && (
        <>
          <input
            className="input"
            placeholder="Search installed applications"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ marginBottom: 12 }}
          />
          <div className="list">
            {filtered.length === 0 && <div className="empty">{busy ? 'Reading the registry…' : 'No applications found'}</div>}
            {filtered.slice(0, 200).map((app, index) => (
              <div className="list-row" key={`${app.name}-${index}`}>
                <div className="row-icon"><Icon name="app" /></div>
                <div className="grow">
                  <div className="title">{app.name}</div>
                  <div className="meta">
                    {app.publisher || 'Unknown publisher'}
                    {app.version ? ` · ${app.version}` : ''}
                  </div>
                </div>
                {app.location ? (
                  <button className="icon-btn" onClick={() => void launch(app)} aria-label="Launch">
                    <Icon name="play" />
                  </button>
                ) : null}
                {app.uninstall ? (
                  <button
                    className="icon-btn"
                    onClick={() => setUninstallTarget({ name: app.name, uninstall: app.uninstall })}
                    aria-label="Uninstall"
                  >
                    <Icon name="trash" />
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        </>
      )}

      {tab === 'running' && (
        <div className="list">
          {running.length === 0 && <div className="empty">No windowed applications</div>}
          {running.map((app) => (
            <div className="list-row" key={app.pid}>
              <div className="row-icon"><Icon name="app" /></div>
              <div className="grow">
                <div className="title">{app.title || app.name}</div>
                <div className="meta">
                  {app.name} · PID {app.pid} · {app.memoryMb} MB
                </div>
              </div>
              <button className="icon-btn" onClick={() => setCloseTarget(app)} aria-label="Close">
                <Icon name="close" />
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'install' && (
        <>
          <div className="card">
            <h2>Windows Package Manager</h2>
            <div className="btn-row">
              <input
                className="input"
                style={{ flex: 1, minWidth: 180 }}
                placeholder="Search winget, e.g. blender"
                value={wingetQuery}
                onChange={(e) => setWingetQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void searchWinget()}
              />
              <button className="btn primary" onClick={() => void searchWinget()} disabled={busy}>
                <Icon name="search" />
              </button>
            </div>
            <div className="tiny muted" style={{ marginTop: 10 }}>
              Installs run visibly with the Windows installer. UAC prompts appear on the PC, never bypassed.
            </div>
          </div>

          {wingetOutput && (
            <div className="card plain">
              <h2>Results</h2>
              <div className="list">
                {parseWinget(wingetOutput).map((row) => (
                  <div className="list-row" key={row.id}>
                    <div className="grow">
                      <div className="title">{row.name}</div>
                      <div className="meta mono">{row.id} · {row.version}</div>
                    </div>
                    <button className="btn sm primary" onClick={() => void install(row.id)}>Install</button>
                  </div>
                ))}
                {parseWinget(wingetOutput).length === 0 && (
                  <pre className="mono" style={{ whiteSpace: 'pre-wrap', padding: 12, margin: 0, color: 'var(--dim)' }}>
                    {wingetOutput.slice(0, 1200)}
                  </pre>
                )}
              </div>
            </div>
          )}
        </>
      )}

      <Sheet open={Boolean(job)} title={job ? `${job.kind}: ${job.target}` : ''} onClose={() => setJob(null)}>
        {job && (
          <>
            <div className="status-line" style={{ marginBottom: 10 }}>
              <span className={`dot ${job.status === 'running' ? 'warn live' : job.status === 'done' ? 'ok' : 'bad'}`} />
              {job.status}{job.exitCode != null ? ` · exit ${job.exitCode}` : ''}
            </div>
            <pre className="term" style={{ maxHeight: '44vh' }}>{job.output.join('') || 'Waiting for output…'}</pre>
            {job.status === 'running' && (
              <button
                className="btn danger block"
                style={{ marginTop: 12 }}
                onClick={async () => {
                  await api(session, `/api/jobs/${job.id}/cancel`, { method: 'POST' })
                }}
              >
                Cancel
              </button>
            )}
          </>
        )}
      </Sheet>

      <ConfirmSheet
        open={Boolean(closeTarget)}
        title="Close application?"
        danger
        confirmLabel="Close"
        body={closeTarget ? `${closeTarget.title || closeTarget.name} will be asked to close. Unsaved work can be lost.` : ''}
        onConfirm={async () => {
          if (!closeTarget) return
          await api(session, '/api/apps/close', { method: 'POST', body: JSON.stringify({ pid: closeTarget.pid }) }).catch(() => undefined)
          await loadRunning()
        }}
        onClose={() => setCloseTarget(null)}
      />

      <ConfirmSheet
        open={Boolean(uninstallTarget)}
        title="Uninstall application?"
        danger
        confirmLabel="Run the uninstaller"
        body={`${uninstallTarget?.name ?? ''} will be uninstalled by its own Windows uninstaller. That window appears on the PC and may ask for administrator approval.`}
        onConfirm={async () => {
          if (!uninstallTarget) return
          try {
            await api(session, '/api/apps/uninstall-local', {
              method: 'POST',
              body: JSON.stringify({ uninstall: uninstallTarget.uninstall, confirm: true }),
            })
            setUninstallTarget(null)
            await loadInstalled(true)
          } catch (err) {
            setError((err as Error).message)
          }
        }}
        onClose={() => setUninstallTarget(null)}
      />
    </div>
  )
}
