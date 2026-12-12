import { useState } from 'react'

const KEY = 'pcanywhere.a2hs.hiddenUntil'
const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000

function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  )
}

function hiddenForNow(): boolean {
  try {
    const until = Number(localStorage.getItem(KEY) ?? 0)
    return until > Date.now()
  } catch {
    return false
  }
}

/**
 * One line on the first visit: how to put the viewer on the home screen. It stays away for seven
 * days after the owner hides it, and it never shows when the viewer already runs from the home screen.
 */
export function AddToHomeScreen() {
  const [hidden, setHidden] = useState(() => isStandalone() || hiddenForNow())
  if (hidden) return null

  const hide = () => {
    try {
      localStorage.setItem(KEY, String(Date.now() + SEVEN_DAYS))
    } catch {
      // Private mode: the line simply comes back next time.
    }
    setHidden(true)
  }

  return (
    <div className="a2hs" role="status">
      <span className="a2hs-text">Add to your home screen: Share, then Add to Home Screen</span>
      <button className="a2hs-hide" onClick={hide}>
        Hide for 7 days
      </button>
    </div>
  )
}
