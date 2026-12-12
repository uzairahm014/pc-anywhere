import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../components/Icon'
import { ConfirmSheet, Sheet } from '../components/Sheet'
import { api, type Session, type TerminalResult } from '../lib/api'
import { loadList, pushList } from '../lib/keep'
import { COMMANDS, COMMAND_GROUPS } from '../lib/commands'

type Line = { kind: 'in' | 'out' | 'err' | 'dim'; text: string }

const CMD_KEY = 'pcanywhere.commands.v1'
const CMD_LIMIT = 20

export function TerminalView({ session }: { session: Session }) {
  const [lines, setLines] = useState<Line[]>([
    { kind: 'dim', text: 'PC ANYWHERE terminal · runs as your signed-in Windows user\n' },
  ])
  const [command, setCommand] = useState('')
  const [shell, setShell] = useState<'powershell' | 'cmd'>('powershell')
  const [busy, setBusy] = useState(false)
  const [history, setHistory] = useState<string[]>([])
  const [historyIndex, setHistoryIndex] = useState(-1)
  const [elevateOpen, setElevateOpen] = useState(false)
  // The last twenty commands stay on this phone, so a command used again is one tap away.
  const [recent, setRecent] = useState<string[]>(() => loadList(CMD_KEY, CMD_LIMIT))
  const [savedOpen, setSavedOpen] = useState(false)
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [find, setFind] = useState('')
  const shown = useMemo(() => {
    const q = find.trim().toLowerCase()
    if (!q) return COMMANDS
    return COMMANDS.filter((item) =>
      `${item.label} ${item.hint} ${item.cmd} ${item.group}`.toLowerCase().includes(q),
    )
  }, [find])
  const outputRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (outputRef.current) outputRef.current.scrollTop = outputRef.current.scrollHeight
  }, [lines])

  const append = (line: Line) => setLines((prev) => [...prev.slice(-400), line])

  const run = async (text: string) => {
    if (!text.trim() || busy) return
    append({ kind: 'in', text: `\nPS ${text}\n` })
    setBusy(true)
    setHistory((prev) => [text, ...prev].slice(0, 60))
    setHistoryIndex(-1)
    setRecent(pushList(CMD_KEY, text, CMD_LIMIT))
    try {
      const result = await api<TerminalResult>(session, '/api/term/run', {
        method: 'POST',
        body: JSON.stringify({ command: text, shell }),
      })
      append({ kind: 'out', text: result.output || '(no output)' })
      append({
        kind: result.exitCode === 0 ? 'dim' : 'err',
        text: `\n[exit ${result.exitCode} · ${(result.durationMs / 1000).toFixed(1)}s]\n`,
      })
    } catch (err) {
      append({ kind: 'err', text: `${(err as Error).message}\n` })
    } finally {
      setBusy(false)
    }
  }

  const cancel = async () => {
    await api(session, '/api/term/cancel', { method: 'POST' }).catch(() => undefined)
    append({ kind: 'err', text: '\n[cancelled]\n' })
    setBusy(false)
  }

  const elevated = async (text: string) => {
    try {
      await api(session, '/api/term/elevated', {
        method: 'POST',
        body: JSON.stringify({ command: text, confirm: true }),
      })
      append({ kind: 'dim', text: '\nElevated shell launched. Accept the UAC prompt on the PC.\n' })
    } catch (err) {
      append({ kind: 'err', text: `${(err as Error).message}\n` })
    }
  }

  return (
    <div className="fade-up">
      <div className="card" style={{ padding: 12 }}>
        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          <select className="select" style={{ flex: 1 }} value={shell} onChange={(e) => setShell(e.target.value as 'powershell' | 'cmd')}>
            <option value="powershell">PowerShell</option>
            <option value="cmd">Command Prompt</option>
          </select>
          <button className="btn sm" onClick={() => setSavedOpen(true)}>
            <Icon name="star" /> Saved
          </button>
          <button className="btn sm" onClick={() => setLines([])}>Clear</button>
          {busy && (
            <button className="btn sm danger" onClick={() => void cancel()}>
              <Icon name="close" /> Stop
            </button>
          )}
        </div>

        <div className="term" ref={outputRef}>
          {lines.map((line, index) => (
            <span key={index} className={line.kind}>{line.text}</span>
          ))}
          {busy && <span className="dim">running…</span>}
        </div>

        <div className="term-input">
          <input
            className="input"
            placeholder={shell === 'powershell' ? 'Get-Process | Select -First 5' : 'ipconfig /all'}
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                void run(command)
                setCommand('')
              } else if (e.key === 'ArrowUp') {
                const next = Math.min(history.length - 1, historyIndex + 1)
                if (history[next]) {
                  setHistoryIndex(next)
                  setCommand(history[next])
                }
                e.preventDefault()
              } else if (e.key === 'ArrowDown') {
                const next = Math.max(-1, historyIndex - 1)
                setHistoryIndex(next)
                setCommand(next === -1 ? '' : history[next] ?? '')
                e.preventDefault()
              }
            }}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
          <button className="btn primary" onClick={() => { void run(command); setCommand('') }} disabled={busy || !command.trim()}>
            Run
          </button>
        </div>
      </div>

      <div className="btn-row">
        <button className="btn sm" onClick={() => setLibraryOpen(true)}>
          <Icon name="grid" /> Library
        </button>
        <button className="btn sm" onClick={() => void run('Get-Process | Sort-Object CPU -Descending | Select-Object -First 10 ProcessName, CPU, WorkingSet')}>
          Top processes
        </button>
        <button className="btn sm" onClick={() => void run('Get-Service | Where-Object Status -eq "Running" | Select-Object -First 15 Name, DisplayName')}>
          Services
        </button>
        <button className="btn sm" onClick={() => void run('Get-Volume | Select-Object DriveLetter, FileSystemLabel, SizeRemaining, Size')}>
          Disks
        </button>
        <button className="btn sm" onClick={() => setElevateOpen(true)}>
          <Icon name="shield" /> Elevated
        </button>
      </div>

      <div className="card plain" style={{ marginTop: 12 }}>
        <h2>About this shell</h2>
        <div className="tiny muted" style={{ lineHeight: 1.7 }}>
          Commands run as your logged-in user through a persistent PowerShell process. A command stops when you
          press Stop. Elevated commands open a separate window after a real Windows UAC prompt on the PC — this
          app cannot approve UAC for you. Full-screen interactive tools (vim, top) are not supported because a
          browser terminal has no Windows console host.
        </div>
      </div>

      <Sheet open={libraryOpen} title="Command library" onClose={() => setLibraryOpen(false)}>
        <div className="sheet-body">
          <div className="field">
            <label htmlFor="pca-lib-find">Find a command</label>
            <input
              id="pca-lib-find"
              className="input"
              placeholder={`Search ${COMMANDS.length} commands`}
              value={find}
              onChange={(e) => setFind(e.target.value)}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
            />
          </div>
          {shown.length === 0 && <div className="tiny muted">No command matches “{find}”.</div>}
          {COMMAND_GROUPS.map((group) => {
            const items = shown.filter((item) => item.group === group)
            if (items.length === 0) return null
            return (
              <div key={group} style={{ marginTop: 12 }}>
                <div className="tiny muted" style={{ marginBottom: 6, letterSpacing: 0.4, textTransform: 'uppercase' }}>
                  {group}
                </div>
                <div className="list">
                  {items.map((item) => (
                    <button
                      key={item.id}
                      className="list-row"
                      style={{ width: '100%', background: 'transparent', border: 0, color: 'inherit', textAlign: 'left' }}
                      onClick={() => {
                        setCommand(item.cmd)
                        setLibraryOpen(false)
                      }}
                    >
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div className="title" style={{ fontSize: 13.5 }}>{item.label}</div>
                        <div className="meta">{item.hint}</div>
                      </div>
                      <Icon name="chevron-right" className="muted" />
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
          <div className="tiny muted" style={{ marginTop: 12, lineHeight: 1.7 }}>
            A tap puts the command in the box. Nothing runs until you press Run. All {COMMANDS.length} commands
            only read from the PC: none deletes or stops anything.
          </div>
        </div>
      </Sheet>

      <Sheet open={savedOpen} title="Saved commands" onClose={() => setSavedOpen(false)}>
        <div className="sheet-body">
          {recent.length === 0 && (
            <div className="tiny muted" style={{ lineHeight: 1.7 }}>
              No command yet. Every command you run goes onto this list, which stays on this phone.
            </div>
          )}
          <div className="list">
            {recent.map((item) => (
              <button
                key={item}
                className="list-row"
                style={{ width: '100%', background: 'transparent', border: 0, color: 'inherit', textAlign: 'left' }}
                onClick={() => {
                  setCommand(item)
                  setSavedOpen(false)
                }}
              >
                <div className="row-icon">
                  <Icon name="terminal" />
                </div>
                <div className="grow">
                  <div className="title mono break" style={{ fontSize: 12.5, fontWeight: 500 }}>{item}</div>
                </div>
                <Icon name="chevron-right" className="muted" />
              </button>
            ))}
          </div>
        </div>
      </Sheet>

      <ConfirmSheet
        open={elevateOpen}
        title="Run with administrator rights?"
        confirmLabel="Open UAC prompt"
        body={
          <div className="sheet-body">
            This opens a PowerShell window on the PC and asks Windows for administrator approval. Approve it on the
            PC to continue. The command runs only after you approve.
            <input
              className="input"
              style={{ marginTop: 12 }}
              placeholder="Command to run elevated"
              value={command}
              onChange={(e) => setCommand(e.target.value)}
            />
          </div>
        }
        onConfirm={() => void elevated(command)}
        onClose={() => setElevateOpen(false)}
      />
    </div>
  )
}
