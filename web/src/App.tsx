import { useEffect, useMemo, useState } from 'react'
import { Icon, Logo, type IconName } from './components/Icon'
import { Viewer } from './components/Viewer'
import { AccessOff, isAccessOff } from './components/AccessOff'
import { ShareScreen } from './components/ShareScreen'
import { useHost } from './lib/useHost'
import type { RemoteOptions } from './lib/remote'
import { ConnectView, PairSheet } from './views/ConnectView'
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

// Every tab has its own page, also before this phone is paired. Each page says what that
// section does, and one tap goes straight to the pairing code.
type LockedTabId = Exclude<TabId, 'connect'>

const LOCKED: Record<LockedTabId, { icon: IconName; title: string; lead: string; points: string[] }> = {
  desktop: {
    icon: 'monitor',
    title: 'Your desktop, full screen',
    lead: 'This tab shows the real Windows 11 desktop of your PC and lets you use it from this phone.',
    points: [
      'Live picture with hardware H.264 encoding',
      'Mouse, trackpad, keyboard and scrolling',
      'Clipboard both ways, and PC sound',
      'One, two or three displays',
    ],
  },
  gaming: {
    icon: 'gamepad',
    title: 'Games at low delay',
    lead: 'The whole desktop streams, so every game works: Steam, Epic, EA, Xbox and emulators.',
    points: [
      '60 to 120 frames each second',
      'A Bluetooth controller that Safari reports',
      'Console and capture card targets',
      'Bitrate that steps down when the link drops packets',
    ],
  },
  files: {
    icon: 'folder',
    title: 'Files on the PC',
    lead: 'Browse the drives of the PC, move files both ways, and tidy folders from this phone.',
    points: [
      'Upload photos and files with a live progress bar',
      'Download any file to this phone',
      'Rename, make a folder, delete with a confirm',
      'Tap a ZIP file to extract it',
    ],
  },
  apps: {
    icon: 'grid',
    title: 'Applications',
    lead: 'See what is installed and what is running, then start or close it from here.',
    points: [
      'The installed list from the Windows registry',
      'Running windows with memory use and PID',
      'Search and install with Windows Package Manager',
      'Uninstall through the real Windows uninstaller',
    ],
  },
  terminal: {
    icon: 'terminal',
    title: 'Terminal',
    lead: 'Run PowerShell or Command Prompt on the PC as your own Windows user.',
    points: [
      'Command history with the arrow keys',
      'One tap for top processes, services and disks',
      'Stop a long command at any time',
      'Administrator commands after a real UAC prompt on the PC',
    ],
  },
  settings: {
    icon: 'sliders',
    title: 'Settings',
    lead: 'Quality, remote access, paired phones, power and the activity log live here.',
    points: [
      'Frame rate, bitrate and display',
      'The remote access on and off switch',
      'Block a phone at any time',
      'Lock, sleep, restart or shut down the PC',
    ],
  },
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
    // Before pairing, the other tabs still open their own page instead of the Connect page again.
    if (!host.session) {
      if (tab === 'connect') return <ConnectView host={host} onOpen={openViewer} onTab={setTab} />
      return <LockedTab tab={tab} onTab={setTab} />
    }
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

function LockedTab({ tab, onTab }: { tab: LockedTabId; onTab: (tab: TabId) => void }) {
  const spec = LOCKED[tab]
  const [pairOpen, setPairOpen] = useState(false)
  return (
    <div className="fade-up">
      <div className="card hero">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
          <div className="row-icon" style={{ width: 44, height: 44 }}>
            <Icon name={spec.icon} />
          </div>
          <div>
            <div style={{ fontSize: 17, fontWeight: 700, letterSpacing: -0.3 }}>{spec.title}</div>
            <div className="tiny muted">Not paired with a PC yet</div>
          </div>
        </div>
        <p className="muted" style={{ fontSize: 13.5, margin: '0 0 14px', lineHeight: 1.6 }}>{spec.lead}</p>
        <div className="list">
          {spec.points.map((point) => (
            <div className="list-row" key={point} style={{ paddingTop: 10, paddingBottom: 10 }}>
              <div className="row-icon" style={{ color: 'var(--accent)' }}>
                <Icon name="check" />
              </div>
              <div className="grow">
                <div className="title" style={{ fontSize: 13.5, fontWeight: 550 }}>{point}</div>
              </div>
            </div>
          ))}
        </div>
        <button className="btn primary block" style={{ marginTop: 14 }} onClick={() => setPairOpen(true)}>
          <Icon name="phone" /> Pair this phone to use it
        </button>
        <div className="btn-row" style={{ marginTop: 8 }}>
          <button className="btn ghost" style={{ flex: 1 }} onClick={() => onTab('connect')}>
            <Icon name="bolt" /> Connect
          </button>
          <a className="btn ghost" href="/setup" style={{ flex: 1 }}>
            <Icon name="info" /> Setup guide
          </a>
        </div>
      </div>

      <div className="card plain">
        <h2>Before you start</h2>
        <div className="muted tiny" style={{ lineHeight: 1.75 }}>
          Pairing needs one thing from the PC: the 6-digit code that the PC ANYWHERE host shows on the PC screen.
          Get the host on the PC, then type its address and the code here. The code ends after 5 minutes and works
          one time.
        </div>
      </div>

      <PairSheet open={pairOpen} onClose={() => setPairOpen(false)} />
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
