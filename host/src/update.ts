import fs from 'node:fs'
import path from 'node:path'
import { dataDir } from './config.js'

/** The release page. The newest release answers at /releases/latest. */
export const RELEASES_URL = 'https://github.com/uzairahm014/pc-anywhere/releases/latest'
/** The small file the release page holds. A test can point PCA_UPDATE_URL somewhere else. */
export const LATEST_JSON_URL =
  process.env.PCA_UPDATE_URL ?? 'https://github.com/uzairahm014/pc-anywhere/releases/latest/download/latest.json'

const DAY_MS = 24 * 60 * 60 * 1000

export type UpdateState = {
  current: string
  latest: string | null
  newer: boolean
  file: string | null
  size: number | null
  sha256: string | null
  /** Where the Download button sends the owner. */
  url: string | null
  checkedAt: number | null
  error: string | null
  /** The file the check read. It is shown, so a wrong address is easy to see. */
  source: string
}

/** 1.2.10 is newer than 1.2.9. A part that is not a number counts as 0. */
export function compareVersions(a: string, b: string): number {
  const parts = (value: string) => value.replace(/^v/i, '').split('.').map((part) => Number.parseInt(part, 10) || 0)
  const left = parts(a)
  const right = parts(b)
  const length = Math.max(left.length, right.length)
  for (let index = 0; index < length; index += 1) {
    const one = left[index] ?? 0
    const two = right[index] ?? 0
    if (one !== two) return one > two ? 1 : -1
  }
  return 0
}

function cacheFile(): string {
  return path.join(dataDir(), 'update.json')
}

function blank(current: string): UpdateState {
  return {
    current,
    latest: null,
    newer: false,
    file: null,
    size: null,
    sha256: null,
    url: null,
    checkedAt: null,
    error: null,
    source: LATEST_JSON_URL,
  }
}

/** Reads latest.json. Every failure becomes a line the panel can print, never a thrown error. */
export async function readLatest(current: string, url = LATEST_JSON_URL): Promise<UpdateState> {
  const state = blank(current)
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)
    let response: Response
    try {
      response = await fetch(url, {
        signal: controller.signal,
        headers: { accept: 'application/json', 'user-agent': `PCAnywhere/${current}` },
      })
    } finally {
      clearTimeout(timer)
    }
    if (!response.ok) throw new Error(`the server answered ${response.status}`)
    const data = (await response.json()) as Record<string, unknown>
    const latest = String(data.version ?? '').replace(/^v/i, '').trim()
    if (!/^\d+(\.\d+)*$/.test(latest)) throw new Error('latest.json holds no version')
    const file = typeof data.file === 'string' && data.file ? data.file : null
    // The download sits next to latest.json, so a fake file in a test works the same way.
    const folder = url.slice(0, url.lastIndexOf('/') + 1)
    const download = typeof data.url === 'string' && data.url ? data.url : file ? `${folder}${file}` : RELEASES_URL
    return {
      ...state,
      latest,
      newer: compareVersions(latest, current) > 0,
      file,
      size: Number.isFinite(Number(data.size)) && Number(data.size) > 0 ? Number(data.size) : null,
      sha256: typeof data.sha256 === 'string' && data.sha256 ? data.sha256 : null,
      url: download,
      checkedAt: Date.now(),
    }
  } catch (error) {
    const message = (error as Error).name === 'AbortError' ? 'the check took too long' : (error as Error).message
    return { ...state, checkedAt: Date.now(), error: message }
  }
}

/** The last answer, kept on disk so a restart does not check again in the same day. */
export class UpdateChecker {
  private state: UpdateState

  constructor(private readonly current: string) {
    this.state = this.load() ?? blank(current)
  }

  get last(): UpdateState {
    return this.state
  }

  /** A day has passed since the last answer, or nothing was ever read. */
  get stale(): boolean {
    return this.state.checkedAt === null || Date.now() - this.state.checkedAt > DAY_MS
  }

  async check(force = false): Promise<UpdateState> {
    if (!force && !this.stale) return this.state
    this.state = await readLatest(this.current)
    this.save()
    return this.state
  }

  private load(): UpdateState | null {
    try {
      const data = JSON.parse(fs.readFileSync(cacheFile(), 'utf8')) as UpdateState
      // An answer from a different address is no answer: the test file must never stick.
      if (data.current !== this.current || data.source !== LATEST_JSON_URL || typeof data.checkedAt !== 'number') return null
      return data
    } catch {
      return null
    }
  }

  private save(): void {
    try {
      fs.mkdirSync(path.dirname(cacheFile()), { recursive: true })
      fs.writeFileSync(cacheFile(), JSON.stringify(this.state), 'utf8')
    } catch {
      // A check that cannot be saved must not stop the host.
    }
  }
}
