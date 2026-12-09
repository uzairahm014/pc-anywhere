import { spawn, type ChildProcess } from 'node:child_process'
import type { Log } from './logger.js'
import { id } from './util.js'

export type ShellKind = 'powershell' | 'cmd' | 'pwsh'

export type RunResult = {
  exitCode: number
  output: string
  cancelled: boolean
  durationMs: number
}

const SHELLS: Record<ShellKind, { file: string; args: string[] }> = {
  powershell: { file: 'powershell.exe', args: ['-NoLogo', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', '-'] },
  cmd: { file: 'cmd.exe', args: ['/Q', '/K', 'chcp 65001>nul'] },
  pwsh: { file: 'pwsh.exe', args: ['-NoLogo', '-NoProfile', '-Command', '-'] },
}

/**
 * A real shell on the PC, run as the signed-in user.
 * Commands are separated by a sentinel so the phone sees a definite finish line.
 * A full PTY is not used: it needs a native ConPTY helper, so interactive
 * full-screen programs are out of scope and the UI says so.
 */
export class TerminalSession {
  private proc: ChildProcess | null = null
  private buffer = ''
  private marker = ''
  private active: {
    lines: string[]
    done: (result: RunResult) => void
    startedAt: number
    cancelled: boolean
  } | null = null
  shell: ShellKind = 'powershell'

  constructor(private readonly log: Log) {}

  private startProc(shell: ShellKind): void {
    const spec = SHELLS[shell]
    const proc = spawn(spec.file, spec.args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
    this.proc = proc
    proc.stdout?.setEncoding('utf8')
    proc.stderr?.setEncoding('utf8')
    proc.stdout?.on('data', (chunk: string) => this.onData(chunk))
    proc.stderr?.on('data', (chunk: string) => this.onData(chunk))
    proc.on('exit', (code) => {
      this.log.info(`terminal ${shell} exited (${code})`)
      if (this.active) {
        const { done, lines, startedAt, cancelled } = this.active
        this.active = null
        done({ exitCode: code ?? -1, output: lines.join(''), cancelled, durationMs: Date.now() - startedAt })
      }
      this.proc = null
    })
  }

  private onData(chunk: string): void {
    this.buffer += chunk
    if (!this.active) return
    const idx = this.buffer.indexOf(this.marker)
    if (idx >= 0) {
      const text = this.buffer.slice(0, idx)
      this.active.lines.push(text)
      const rest = this.buffer.slice(idx + this.marker.length)
      this.buffer = ''
      const codeMatch = rest.match(/^(\d+)/)
      const exitCode = codeMatch ? Number(codeMatch[1]) : 0
      const { done, lines, startedAt, cancelled } = this.active
      this.active = null
      this.buffer = rest.slice(codeMatch ? codeMatch[0].length : 0)
      done({ exitCode, output: lines.join(''), cancelled, durationMs: Date.now() - startedAt })
      return
    }
    this.active.lines.push(chunk)
    if (this.active.lines.length > 400) this.active.lines.shift()
  }

  run(command: string, shell: ShellKind = 'powershell'): Promise<RunResult> {
    if (this.active) return Promise.reject(new Error('a command is already running; stop it first'))
    if (!this.proc || shell !== this.shell) {
      this.proc?.kill()
      this.shell = shell
      this.startProc(shell)
    }
    const marker = `__PCA_${id(4).replace(/[^A-Za-z0-9]/g, '')}__`
    this.marker = marker
    this.buffer = ''
    this.log.info(`terminal run (${shell}): ${command.slice(0, 200)}`)
    return new Promise<RunResult>((resolve, reject) => {
      this.active = {
        lines: [],
        done: resolve,
        startedAt: Date.now(),
        cancelled: false,
      }
      const timeout = setTimeout(() => {
        this.killTree()
        reject(new Error('command timed out after 10 minutes'))
      }, 10 * 60 * 1000)
      const finish = this.active.done
      this.active.done = (result) => {
        clearTimeout(timeout)
        finish(result)
      }
      const payload =
        shell === 'cmd'
          ? `${command}\r\necho ${marker}%ERRORLEVEL%\r\n`
          : `${command}\nWrite-Output "${marker}$LASTEXITCODE"\n`
      try {
        this.proc?.stdin?.write(payload)
      } catch (err) {
        clearTimeout(timeout)
        this.active = null
        reject(err as Error)
      }
    })
  }

  cancel(): void {
    if (!this.active) return
    this.active.cancelled = true
    this.killTree()
  }

  private killTree(): void {
    const pid = this.proc?.pid
    if (!pid) return
    spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true })
    this.proc = null
  }

  /** One elevated command. Windows shows a real UAC prompt on the PC. */
  async runElevated(command: string): Promise<{ launched: boolean }> {
    const inner = `Start-Process powershell -Verb RunAs -ArgumentList '-NoProfile','-Command','${command.replace(/'/g, "''")}'`
    const encoded = Buffer.from(inner, 'utf16le').toString('base64')
    const proc = spawn('powershell.exe', ['-NoProfile', '-EncodedCommand', encoded], { windowsHide: true })
    return new Promise((resolve, reject) => {
      proc.on('exit', (code) => {
        if (code === 0) resolve({ launched: true })
        else reject(new Error('UAC prompt was declined or failed'))
      })
    })
  }

  dispose(): void {
    this.killTree()
  }
}
