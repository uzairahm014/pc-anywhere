import { useEffect, useMemo, useState } from 'react'
import { Icon, Logo, type IconName } from './components/Icon'
import { Viewer } from './components/Viewer'
import { AccessOff, isAccessOff } from './components/AccessOff'
import { ShareScreen } from './components/ShareScreen'
import { useHost } from './lib/useHost'
import type { RemoteOptions } from './lib/remote'
import { ConnectView } from './views/ConnectView'
import { FilesView } from './views/FilesView'
import { AppsView } from './views/AppsView'
import { TerminalView } from './views/TerminalView'
import { SettingsView } from './views/SettingsView'
import { GamingView } from './views/GamingView'
import { AddToHomeScreen } from './components/AddToHomeScreen'
import { OfflineShell } from './components/OfflineShell'
import { PairPage } from './views/PairPage'
import { DownloadPage } from './views/DownloadPage'
import { SetupPage } from './views/SetupPage'

export type TabId = 'connect' | 'desktop' | 'gaming' | 'files' | 'apps' | 'terminal' | 'settings'

const TABS: Array<{ id: TabId; label: string; icon: IconName }> = [
  { id: 'connect', label: 'Connect', icon: 'bolt' },
  { id: 'desktop', label: 'Desktop', icon: 'monitor' },
  { id: 'gaming', label: 'Gaming', icon: 'gamepad' },
  { id: 'files', label: 'Files', icon: 'folder' },
  { id: 'apps', label: 'Apps', icon: 'grid' },
  { id: 'terminal', label: 'Term', icon: 'terminal' },
  { id: 'settings', label: 'Settings', icon: 'sliders' },
]

const TITLES: Record<TabId, string> = {
  connect: 'Connect',
  desktop: 'Desktop',
  gaming: 'Gaming',
  files: 'Files',
  apps: 'Applications',
  terminal: 'Terminal',
  settings: 'Settings',
}

export default function App() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/'
  if (path === '/pair') return <PairPage />
  if (path === '/download') return <DownloadPage />
  if (path === '/setup') return <SetupPage />
  return <MainApp />
}

function MainApp() {
  const host = useHost()
  // The home screen opens with no network now and then. The shell says so plainly.
  const [online, setOnline] = useState(() => navigator.onLine !== false)
  useEffect(() => {
    const up = () => setOnline(true)
    const down = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [])
  const [tab, setTab] = useState<TabId>('connect')
  const [viewer, setViewer] = useState<'desktop' | 'gaming' | null>(null)
  const [streamOptions, setStreamOptions] = useState<RemoteOptions>({
    fps: 60,
    bitrate: 24,
    codec: 'h264',
    monitor: 0,
    fit: false,
    audio: true,
  })

  const openViewer = (mode: 'desktop' | 'gaming') => {
    const settings = host.info?.stream
    if (settings) {
      setStreamOptions((prev) => ({
        ...prev,
        fps: settings.fps ?? prev.fps,
        bitrate: settings.bitrateMbps ?? prev.bitrate,
        monitor: prev.monitor,
      }))
    }
    setViewer(mode)
  }

  const content = useMemo(() => {
    if (!host.session) return <ConnectView host={host} onOpen={openViewer} onTab={setTab} />
    // The host refuses every request while remote access is off, so each tab shows the same way back on
    // instead of a generic error or a stale status pill.
    if (isAccessOff(host) && tab !== 'connect' && tab !== 'settings') return <AccessOff host={host} />
    switch (tab) {
      case 'connect':
        return <ConnectView host={host} onOpen={openViewer} onTab={setTab} />
      case 'desktop':
        return <DesktopTab onOpen={() => openViewer('desktop')} host={host} />
      case 'gaming':
        return <GamingView session={host.session} onOpen={() => openViewer('gaming')} />
      case 'files':
        return <FilesView session={host.session} />
      case 'apps':
        return <AppsView session={host.session} />
      case 'terminal':
        return <TerminalView session={host.session} />
      case 'settings':
        return <SettingsView host={host} />
      default:
        return null
    }
  }, [host, tab])

  // No hooks below this point, so the offline shell can replace the whole screen.
  if (!online) return <OfflineShell />

  return (
    <div className="app">
      <header className="topbar">
        <Logo size={38} />
        <div className="titles">
          <h1>
            {TITLES[tab]}
            {host.info?.hostName && <span className="pill" style={{ fontWeight: 500 }}>{host.info.hostName}</span>}
          </h1>
          <div className="sub">
            {host.session
              ? isAccessOff(host)
                ? 'Remote access is off · switch it on below'
                : host.error
                  ? `Offline · ${host.error}`
                  : `${host.online ? 'Online' : 'Connecting'}${host.latency ? ` · ${host.latency} ms` : ''} · ${host.system?.gpu?.name ?? 'PC ANYWHERE'}`
              : host.needsPair
                ? 'The token ended · pair again'
                : 'Not paired with a PC yet'}
          </div>
        </div>
        <span className={`dot ${isAccessOff(host) || host.needsPair ? 'warn' : host.online ? 'ok live' : host.session ? 'warn' : 'bad'}`} />
      </header>

      <main className={`content ${tab === 'gaming' ? '' : ''}`}>{content}</main>

      <nav className="tabbar" aria-label="Main">
        {TABS.map((item) => (
          <button
            key={item.id}
            className={`tab ${tab === item.id ? 'active' : ''}`}
            onClick={() => setTab(item.id)}
            aria-current={tab === item.id ? 'page' : undefined}
          >
            <Icon name={item.icon} />
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      <AddToHomeScreen />

      {viewer && host.session && (
        <Viewer
          session={host.session}
          options={viewer === 'gaming' ? { ...streamOptions, fps: Math.max(60, streamOptions.fps) } : streamOptions}
          gaming={viewer === 'gaming'}
          monitors={host.system?.monitors ?? []}
          onMonitor={(index) => setStreamOptions((prev) => ({ ...prev, monitor: index }))}
          onClose={() => setViewer(null)}
        />
      )}
    </div>
  )
}

function DesktopTab({ host, onOpen }: { host: ReturnType<typeof useHost>; onOpen: () => void }) {
  const monitors = host.system?.monitors ?? []
  return (
    <div className="fade-up">
      <div className="card hero">
        <div className="card-head">
          <h2>Your desktop</h2>
          <span className={`pill ${host.online ? 'ok' : 'bad'}`}>{host.online ? 'Ready' : 'PC offline'}</span>
        </div>
        <p className="muted" style={{ margin: '0 0 14px', fontSize: 13.5 }}>
          Full mouse, trackpad, keyboard, clipboard and audio. Optimised for the iPhone 13 Pro Max display.
        </p>
        <button className="btn primary block" onClick={onOpen} disabled={!host.online}>
          <Icon name="play" /> Open my desktop
        </button>
      </div>

      <div className="card">
        <h2>Displays</h2>
        {monitors.length === 0 && <div className="empty">No display detected</div>}
        <div className="list">
          {monitors.map((m) => (
            <div className="list-row" key={m.index}>
              <div className="row-icon">
                <Icon name="monitor" />
              </div>
              <div className="grow">
                <div className="title">
                  Display {m.index + 1} {m.primary && <span className="pill" style={{ marginLeft: 6 }}>primary</span>}
                </div>
                <div className="meta">
                  {m.width} × {m.height} at {m.x},{m.y}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {host.session && <ShareScreen session={host.session} monitors={monitors} />}

      <div className="card plain">
        <h2>Controls</h2>
        <div className="muted tiny" style={{ lineHeight: 1.8 }}>
          Tap = left click · double tap = double click · long press = right click · two fingers = scroll ·
          pinch = zoom · drag = move mouse. Switch to trackpad mode for relative movement.
        </div>
      </div>
    </div>
  )
}
