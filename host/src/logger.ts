import fs from 'node:fs'
import path from 'node:path'
import { ensureDir } from './util.js'

type Level = 'debug' | 'info' | 'warn' | 'error'

const LEVELS: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 }

export class Logger {
  private min: number
  constructor(
    private readonly file: string | null,
    minLevel: Level = (process.env.PCA_LOG_LEVEL as Level) || 'info',
  ) {
    this.min = LEVELS[minLevel] ?? 20
    if (file) ensureDir(path.dirname(file))
  }

  private write(level: Level, scope: string, message: string, extra?: unknown): void {
    if (LEVELS[level] < this.min) return
    const line = {
      t: new Date().toISOString(),
      level,
      scope,
      message,
      ...(extra === undefined ? {} : { extra }),
    }
    const text = JSON.stringify(line)
    const stamp = `${line.t} ${level.toUpperCase().padEnd(5)} [${scope}] ${message}`
    if (level === 'error' || level === 'warn') console.error(stamp, extra ?? '')
    else console.log(stamp, extra ?? '')
    if (this.file) {
      try {
        fs.appendFileSync(this.file, text + '\n')
      } catch {
        /* disk full or locked: console still works */
      }
    }
  }

  child(scope: string) {
    return {
      debug: (m: string, e?: unknown) => this.write('debug', scope, m, e),
      info: (m: string, e?: unknown) => this.write('info', scope, m, e),
      warn: (m: string, e?: unknown) => this.write('warn', scope, m, e),
      error: (m: string, e?: unknown) => this.write('error', scope, m, e),
    }
  }
}

export type Log = ReturnType<Logger['child']>
