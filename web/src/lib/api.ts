export type Session = {
  base: string
  token: string
  hostName: string
  deviceId: string
}

const KEY = 'pcanywhere.session.v1'
const LIST_KEY = 'pcanywhere.sessions.v1'

/** A PC this phone has paired with, and when it was last used. */
export type StoredPc = Session & { lastSeen: number }

function readPcs(): StoredPc[] {
  try {
    const raw = localStorage.getItem(LIST_KEY)
    const list = raw ? (JSON.parse(raw) as StoredPc[]) : []
    if (!Array.isArray(list)) return []
    return list.filter((pc) => typeof pc?.base === 'string' && typeof pc?.token === 'string')
  } catch {
    return []
  }
}

function writePcs(list: StoredPc[]): void {
  localStorage.setItem(LIST_KEY, JSON.stringify(list))
}

/** Every PC this phone knows, newest first. */
export function loadPcs(): StoredPc[] {
  return readPcs().sort((a, b) => b.lastSeen - a.lastSeen)
}

/** Put a paired PC in the list, or move it to the top and refresh its name. */
export function rememberPc(session: Session): void {
  const rest = readPcs().filter((pc) => pc.base !== session.base)
  rest.push({ ...session, lastSeen: Date.now() })
  writePcs(rest)
}

/** Forget one PC on this phone. If it is the PC in front, the phone goes back to pairing. */
export function forgetPc(base: string): void {
  writePcs(readPcs().filter((pc) => pc.base !== base))
  if (loadSession()?.base === base) clearSession()
}

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Session
    if (!parsed.base || !parsed.token) return null
    return parsed
  } catch {
    return null
  }
}

export function saveSession(session: Session): void {
  localStorage.setItem(KEY, JSON.stringify(session))
  rememberPc(session)
  // A new token ends the "pair again" state, so the pair screen must not stay on the screen.
  clearNeedsPair()
}

const NEED_KEY = 'pcanywhere.needsPair.v1'

/** A PC this phone must pair with again, because its token ended or the PC took its access away. */
export type NeedsPair = { base: string; hostName: string; at: number }

/**
 * Remember that this phone lost its token for a PC, and keep the PC address.
 * The old token is gone, so the pair screen can fill the address in and the owner only types the code.
 */
export function markNeedsPair(base: string, hostName: string): void {
  try {
    localStorage.setItem(NEED_KEY, JSON.stringify({ base: normalizeBase(base), hostName, at: Date.now() }))
  } catch {
    /* a full storage must not stop the app */
  }
}

export function loadNeedsPair(): NeedsPair | null {
  try {
    const raw = localStorage.getItem(NEED_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as NeedsPair
    return typeof parsed?.base === 'string' && parsed.base ? parsed : null
  } catch {
    return null
  }
}

export function clearNeedsPair(): void {
  try {
    localStorage.removeItem(NEED_KEY)
  } catch {
    /* nothing to clear */
  }
}

/** Drop a token the PC no longer accepts. The PC address stays, so one tap opens the pair screen. */
export function dropToken(base: string, hostName: string): void {
  markNeedsPair(base, hostName)
  forgetPc(base)
}

export function clearSession(): void {
  localStorage.removeItem(KEY)
}

export function normalizeBase(input: string): string {
  let value = input.trim().replace(/\/+$/, '')
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`
  return value
}

export const PAIR_AGAIN_MESSAGE = 'Pair again. This phone must pair with the PC once more.'
export const PAIR_REFUSED_MESSAGE = 'Pair again. The PC does not accept this phone any more.'

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** True when the PC refused the token itself, not the request. */
    readonly pairAgain = false,
  ) {
    super(message)
  }
}

export async function api<T>(session: Session | null, path: string, init: RequestInit & { base?: string } = {}): Promise<T> {
  const base = init.base ?? session?.base
  if (!base) throw new ApiError('No host set', 0)
  const headers = new Headers(init.headers)
  if (session?.token) headers.set('authorization', `Bearer ${session.token}`)
  if (init.body && !(init.body instanceof ReadableStream) && !headers.has('content-type')) {
    headers.set('content-type', 'application/json')
  }
  const response = await fetch(`${normalizeBase(base)}${path}`, {
    ...init,
    headers,
    cache: 'no-store',
  })
  const type = response.headers.get('content-type') ?? ''
  if (!response.ok) {
    let message = `${response.status} ${response.statusText}`
    let code: string | undefined
    if (type.includes('json')) {
      const data = (await response.json().catch(() => null)) as { error?: string; code?: string } | null
      if (data?.error) message = data.error
      code = data?.code
    }
    // A 401 with a token means the PC does not take this phone any more: the token ended, or the
    // owner blocked this phone. Drop it here, keep the PC address, and let the app show the pair
    // screen by itself. A 401 without a token is a wrong pairing code and stays a plain error.
    if (response.status === 401 && session?.token) {
      dropToken(base, session.hostName)
      throw new ApiError(code === 'pair-again' ? PAIR_AGAIN_MESSAGE : PAIR_REFUSED_MESSAGE, 401, true)
    }
    throw new ApiError(message, response.status)
  }
  if (type.includes('application/json')) return (await response.json()) as T
  return (await response.text()) as unknown as T
}

export type InfoResponse = {
  product: string
  version: string
  hostName: string
  online: boolean
  viewerUrl: string
  devices: number
  pairing: { active: boolean; expiresAt: number }
  streamRunning: boolean
  stream: StreamStats
  urls: string[]
  tls: { mode: string; trusted: boolean; serve: boolean }
  local: boolean
  access?: { enabled: boolean }
}

export type StreamStats = {
  running: boolean
  codec: 'h264' | 'hevc' | 'av1'
  fps: number
  bitrateMbps: number
  width: number
  height: number
  videoPackets: number
  videoBytes: number
  audioPackets: number
  audioBytes: number
  paramSets: boolean
  uptimeMs: number
  lastError: string | null
  encoder: string
}

export type SystemInfo = {
  host: {
    name: string
    platform: string
    release: string
    uptimeSeconds: number
    cpu: { model: string; cores: number; usagePercent: number }
    memory: { totalMb: number; usedMb: number; percent: number }
    disks: Array<{ drive: string; totalGb: number; freeGb: number }>
  }
  gpu: { name: string; driver: string; utilization: number | null; memoryUsedMb: number | null; memoryTotalMb: number | null; encoderSessions: number | null } | null
  monitors: Array<{ index: number; x: number; y: number; width: number; height: number; primary: boolean; name: string }>
  encoders: string[]
  capturedAt: number
}

export type FileEntry = {
  name: string
  path: string
  dir: boolean
  size: number
  mtime: number
  ext: string
}

export type Listing = {
  path: string
  parent: string | null
  entries: FileEntry[]
  roots: string[]
}

export type InstalledApp = {
  name: string
  version: string
  publisher: string
  location: string
  uninstall: string
  source: 'registry' | 'start-menu'
}

export type RunningApp = { pid: number; name: string; title: string; memoryMb: number }

export type Job = {
  id: string
  kind: string
  target: string
  status: 'running' | 'done' | 'failed' | 'cancelled'
  output: string[]
  startedAt: number
  finishedAt: number | null
  exitCode: number | null
}

export type ConsoleTarget = {
  id: string
  label: string
  available: boolean
  kind: 'console' | 'launcher' | 'capture'
  note: string
  howTo: string
  hint: string | null
}

export type TerminalResult = { exitCode: number; output: string; cancelled: boolean; durationMs: number }

export type DeviceInfo = {
  id: string
  name: string
  createdAt: number
  lastSeen: number
  lastIp: string
  platform: string
}

export type AuditEntry = {
  t: number
  event: string
  deviceName?: string
  ip?: string
  detail?: string
}
