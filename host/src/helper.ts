import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import type { Log } from './logger.js'
import { id } from './util.js'

export type HelperReply = Record<string, unknown>

/**
 * Bridge to the native helper. The helper does what Node cannot:
 * SendInput, clipboard, monitor geometry and WASAPI loopback audio.
 * It runs in the logged-in user session, so it can reach the real desktop.
 */
export class Helper {
  private proc: ChildProcessWithoutNullStreams | null = null
  private buffer = ''
  private readonly pending = new Map<string, { resolve: (v: HelperReply) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }>()
  private restarting = false

  constructor(
    readonly exePath: string,
    private readonly log: Log,
  ) {}

  get available(): boolean {
    return fs.existsSync(this.exePath)
  }

  start(): void {
    if (!this.available) {
      this.log.warn(`native helper not found at ${this.exePath}; input and audio are off`)
      return
    }
    if (this.proc) return
    const proc = spawn(this.exePath, ['serve'], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    })
    this.proc = proc
    proc.stdout.setEncoding('utf8')
    proc.stdout.on('data', (chunk: string) => this.onData(chunk))
    proc.stderr.setEncoding('utf8')
    proc.stderr.on('data', (chunk: string) => {
      const text = chunk.trim()
      if (text) this.log.debug(`helper: ${text.slice(0, 400)}`)
    })
    proc.on('exit', (code) => {
      this.log.warn(`native helper exited (${code})`)
      this.proc = null
      for (const [, p] of this.pending) {
        clearTimeout(p.timer)
        p.reject(new Error('helper exited'))
      }
      this.pending.clear()
      if (!this.restarting) {
        setTimeout(() => {
          if (!this.proc) this.start()
        }, 1500)
      }
    })
    this.log.info('native helper started')
  }

  private onData(chunk: string): void {
    this.buffer += chunk
    let idx = this.buffer.indexOf('\n')
    while (idx >= 0) {
      const line = this.buffer.slice(0, idx).trim()
      this.buffer = this.buffer.slice(idx + 1)
      if (line) this.dispatch(line)
      idx = this.buffer.indexOf('\n')
    }
    if (this.buffer.length > 2_000_000) this.buffer = ''
  }

  private dispatch(line: string): void {
    let msg: { id?: string; ok?: boolean; result?: unknown; error?: string }
    try {
      msg = JSON.parse(line)
    } catch {
      this.log.debug(`helper sent non-json: ${line.slice(0, 200)}`)
      return
    }
    const pending = msg.id ? this.pending.get(msg.id) : undefined
    if (!pending) return
    clearTimeout(pending.timer)
    this.pending.delete(msg.id as string)
    if (msg.ok) pending.resolve((msg.result ?? {}) as HelperReply)
    else pending.reject(new Error(msg.error ?? 'helper error'))
  }

  call(op: string, args: Record<string, unknown> = {}, timeoutMs = 8000): Promise<HelperReply> {
    if (!this.proc) this.start()
    if (!this.proc) return Promise.reject(new Error('native helper unavailable'))
    const requestId = id(6)
    const payload = JSON.stringify({ id: requestId, op, ...args })
    return new Promise<HelperReply>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId)
        reject(new Error(`helper timeout: ${op}`))
      }, timeoutMs)
      this.pending.set(requestId, { resolve, reject, timer })
      this.proc?.stdin.write(payload + '\n')
    }).catch((err) => {
      this.log.warn(`helper call failed: ${op}`, String(err))
      throw err
    })
  }

  async monitors(): Promise<Array<{ index: number; x: number; y: number; width: number; height: number; primary: boolean; name: string }>> {
    try {
      const res = await this.call('monitors')
      if (Array.isArray(res)) return res as Array<{ index: number; x: number; y: number; width: number; height: number; primary: boolean; name: string }>
      return []
    } catch {
      return []
    }
  }

  audioCapture(rate = 48000, channels = 2): ReturnType<typeof spawn> | null {
    if (!this.available) return null
    return spawn(this.exePath, ['capture-audio', String(rate), String(channels)], {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
  }

  stop(): void {
    this.restarting = true
    this.proc?.kill()
    this.proc = null
  }

  resolveExe(packageRoot: string): string {
    const candidates = [
      this.exePath,
      path.join(packageRoot, 'PCAnywhere.Helper.exe'),
      path.join(packageRoot, '..', 'PCAnywhere.Helper.exe'),
    ]
    return candidates.find((p) => fs.existsSync(p)) ?? this.exePath
  }
}
