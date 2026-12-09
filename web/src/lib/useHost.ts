import { useCallback, useEffect, useRef, useState } from 'react'
import { api, loadSession, type InfoResponse, type Session, type SystemInfo } from './api'

export type HostState = {
  session: Session | null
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
  const [info, setInfo] = useState<InfoResponse | null>(null)
  const [system, setSystem] = useState<SystemInfo | null>(null)
  const [latency, setLatency] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const timer = useRef<number | null>(null)

  const refresh = useCallback(async () => {
    const current = loadSession()
    if (!current) return
    const started = performance.now()
    try {
      // A cheap request measures round-trip time; the heavy calls run in parallel.
      const [, i, s] = await Promise.all([
        api<{ ok: boolean }>(current, '/health'),
        api<InfoResponse>(current, '/api/info'),
        api<SystemInfo>(current, '/api/system'),
      ])
      setInfo(i)
      setSystem(s)
      setLatency(Math.round(performance.now() - started))
      setError(null)
    } catch (err) {
      setError((err as Error).message)
    }
  }, [])

  // Re-read the stored session when the tab becomes visible again (pairing happens in another tab).
  useEffect(() => {
    const sync = () => {
      const stored = loadSession()
      setSession((prev) => (prev?.token === stored?.token && prev?.base === stored?.base ? prev : stored))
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
    setInfo(null)
    setSystem(null)
  }, [])

  return {
    session,
    info,
    system,
    online: Boolean(info?.online),
    latency,
    error,
    refresh,
    signOut,
  }
}
