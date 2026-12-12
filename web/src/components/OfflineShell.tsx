import { Icon, Logo } from './Icon'
import { loadPcs } from '../lib/api'

/**
 * What the home screen shows when the phone has no network at all. The service worker serves this
 * page itself, so the owner sees the name of the last PC instead of the browser's error.
 */
export function OfflineShell() {
  const last = loadPcs()[0]
  return (
    <div className="offline" role="alert">
      <Logo />
      <h1>The PC is offline</h1>
      <p className="offline-pc">
        {last ? `Last PC: ${last.hostName}` : 'No PC has been paired on this phone yet.'}
      </p>
      <p className="offline-hint">
        This phone has no network, or it cannot reach that PC. Join the same Wi-Fi as the PC, or turn on
        Tailscale on both, then try again.
      </p>
      <button className="btn primary" onClick={() => window.location.reload()}>
        <Icon name="refresh" /> Try again
      </button>
    </div>
  )
}
