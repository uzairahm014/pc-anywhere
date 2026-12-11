/** The browser screen lock, typed here so a build never depends on the version of the DOM types. */
type Sentinel = { release: () => Promise<void> }
type LockApi = { request: (type: 'screen') => Promise<Sentinel> }

/**
 * Keep the phone screen on while a desktop is open, so a long game or a file copy is not cut off
 * when the phone sleeps. The call returns a function that gives the lock back.
 *
 * A browser may say no: iOS and Android drop the lock when the page is hidden or the battery is
 * low. Then nothing happens and the screen behaves as before.
 */
export function keepScreenOn(): () => void {
  const api = (navigator as Navigator & { wakeLock?: LockApi }).wakeLock
  let sentinel: Sentinel | null = null
  let stopped = false

  const request = async () => {
    if (stopped || !api || document.visibilityState !== 'visible') return
    let got: Sentinel | null = null
    try {
      got = await api.request('screen')
    } catch {
      got = null
    }
    if (sentinel && sentinel !== got) void sentinel.release().catch(() => {})
    // A close can happen while the browser is still answering: give the lock straight back.
    if (stopped) {
      void got?.release().catch(() => {})
      return
    }
    sentinel = got
  }

  // The browser drops the lock when the page goes to the background, so ask again on the way back.
  const onVisible = () => void request()
  void request()
  document.addEventListener('visibilitychange', onVisible)

  return () => {
    stopped = true
    document.removeEventListener('visibilitychange', onVisible)
    void sentinel?.release().catch(() => {})
    sentinel = null
  }
}
