import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ApiError,
  api,
  loadNeedsPair,
  loadSession,
  rememberPc,
  type InfoResponse,
  type NeedsPair,
  type Session,
  type SystemInfo,
} from './api'

export type HostState = {
  session: Session | null
  /** Set when the PC stopped accepting this phone's token. The app then shows the pair screen. */
  needsPair: NeedsPair | null
  info: InfoResponse | null
  system: SystemInfo | null
  online: boolean
  latency: number | null
  error: string | null
  refresh: () => Promise<void>
  signOut: () => void
}

export function useHost(): HostState {
  const [session, setSession] = useState<Session | null>(() => loadSession())
  const [needsPair, setNeedsPair] = useState<NeedsPair | null>(() => loadNeedsPair())
  const [info, setInfo] = useState<InfoResponse | null>(null)
  const [system, setSystem] = useState<SystemInfo | null>(null)
  const [latency, setLatency] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const timer = useRef<number | null>(null)

  // One place for a failed call. A token that ended is not an offline PC: the phone pairs again.
  const fail = useCallback((err: unknown) => {
    setError((err as Error).message)
    // api() dropped the dead token already, so the app goes to the pair screen now.
    if (err instanceof ApiError && err.pairAgain) {
      setSession(null)
      setNeedsPair(loadNeedsPair())
      setInfo(null)
      setSystem(null)
    }
  }, [])

  const refresh = useCallback(async () => {
    const current = loadSession()
    if (!current) return
    const started = performance.now()
    // /api/info answers even while remote access is switched off, so the screen can say why
    // every other request is refused instead of showing an offline host.
    try {
      const i = await api<InfoResponse>(current, '/api/info')
      setInfo(i)
      // The PC may have been renamed since this phone paired. Keep the list of PCs correct.
      if (i.hostName && i.hostName !== current.hostName) rememberPc({ ...current, hostName: i.hostName })
      setLatency(Math.round(performance.now() - started))
    } catch (err) {
      fail(err)
      return
    }
    try {
      setSystem(await api<SystemInfo>(current, '/api/system'))
      setError(null)
    } catch (err) {
      fail(err)
    }
  }, [fail])

  // Re-read the stored session when the tab becomes visible again (pairing happens in another tab).
  useEffect(() => {
    const sync = () => {
      const stored = loadSession()
      setSession((prev) => (prev?.token === stored?.token && prev?.base === stored?.base ? prev : stored))
      setNeedsPair(loadNeedsPair())
    }
    window.addEventListener('visibilitychange', sync)
    window.addEventListener('focus', sync)
    return () => {
      window.removeEventListener('visibilitychange', sync)
      window.removeEventListener('focus', sync)
    }
  }, [])

  useEffect(() => {
    if (!session) {
      setInfo(null)
      return
    }
    void refresh()
    timer.current = window.setInterval(() => void refresh(), 4000)
    return () => {
      if (timer.current) window.clearInterval(timer.current)
    }
  }, [session, refresh])

  const signOut = useCallback(() => {
    localStorage.clear()
    setSession(null)
    setNeedsPair(null)
    setInfo(null)
    setSystem(null)
  }, [])

  return {
    session,
    needsPair,
    info,
    system,
    online: Boolean(info?.online),
    latency,
    error,
    refresh,
    signOut,
  }
}
