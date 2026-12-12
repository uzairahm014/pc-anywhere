import fs from 'node:fs'
import path from 'node:path'

export type LogEvent =
  | 'phone paired'
  | 'phone blocked'
  | 'stream started'
  | 'stream stopped'
  | 'file sent'
  | 'file received'

export type LogLine = { at: number; device: string; event: LogEvent; detail: string }

const MAX_LINES = 200

function stamp(at: number): string {
  const d = new Date(at)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

/** One line as a person reads it: time, phone, event, detail. */
export function formatLine(line: LogLine): string {
  return `${stamp(line.at)} | ${line.device || 'unknown phone'} | ${line.event}${line.detail ? ` | ${line.detail}` : ''}`
}

/**
 * Who used the PC, one line per event. It lives in a JSON file in the data folder, so it survives a
 * restart, and it never grows past the last 200 lines.
 */
export class ConnectionLog {
  private lines: LogLine[] = []

  constructor(private readonly file: string) {
    try {
      const raw = fs.readFileSync(this.file, 'utf8')
      const parsed = raw
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as LogLine)
        .filter((line) => typeof line?.at === 'number' && typeof line?.event === 'string')
      this.lines = parsed.slice(-MAX_LINES)
    } catch {
      this.lines = []
    }
  }

  add(event: LogEvent, device: string, detail = ''): LogLine {
    const line: LogLine = { at: Date.now(), device, event, detail }
    this.lines.push(line)
    if (this.lines.length > MAX_LINES) this.lines = this.lines.slice(-MAX_LINES)
    this.save()
    return line
  }

  list(): LogLine[] {
    return [...this.lines]
  }

  text(): string[] {
    return this.lines.map(formatLine)
  }

  clear(): void {
    this.lines = []
    this.save()
  }

  /** Write a plain text copy next to the host program. */
  exportTo(folder: string): { path: string; lines: number } {
    const target = path.join(folder, 'pcanywhere-log.txt')
    const body = `${this.text().join('\n')}${this.lines.length ? '\n' : ''}`
    fs.writeFileSync(target, body, 'utf8')
    return { path: target, lines: this.lines.length }
  }

  private save(): void {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      fs.writeFileSync(this.file, this.lines.map((line) => JSON.stringify(line)).join('\n') + (this.lines.length ? '\n' : ''), 'utf8')
    } catch {
      // A log that cannot be saved must not stop the host.
    }
  }
}
