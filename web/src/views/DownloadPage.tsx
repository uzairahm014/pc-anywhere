import { Icon, Logo } from '../components/Icon'
import { ShareRow } from '../components/ShareRow'
import { LiveCounter } from '../components/LiveCounter'

const RELEASES = [
  {
    file: 'PC-Anywhere-1.0.0-Setup.exe',
    label: 'Windows 11 host installer',
    meta: 'x64 · NVENC · starts at login',
    available: true,
  },
  {
    file: 'PC-Anywhere-1.0.0-windows-x64.zip',
    label: 'Windows host (portable)',
    meta: 'Unzip anywhere, run PCAnywhere.exe',
    available: true,
  },
  {
    file: 'PCAnywhere-unsigned.ipa',
    label: 'iPhone app (unsigned)',
    meta: 'arm64 · sign it with your Apple ID before iOS installs it',
    available: true,
  },
]

export function DownloadPage() {
  return (
    <div className="landing">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Logo size={44} />
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 750, letterSpacing: -0.4, fontSize: 17 }}>PC ANYWHERE</div>
          <div className="tiny muted">Release 1.0.0</div>
        </div>
        <a className="btn sm" href="/">Open app</a>
      </div>

      <h1>
        Your PC. <span className="grad">Everywhere.</span>
      </h1>
      <p className="lede">
        A Windows host that streams the real desktop with NVIDIA hardware encoding, and a browser client that
        works on iPhone, iPad, Mac and any modern browser.
      </p>

      <div className="hero-band">
        <div style={{ fontWeight: 650, marginBottom: 12 }}>Downloads</div>
        <div className="list">
          {RELEASES.map((release) => (
            <a className="list-row" key={release.file} href={`/api/download?file=${encodeURIComponent(release.file)}`} download>
              <div className="row-icon"><Icon name="download" /></div>
              <div className="grow">
                <div className="title">{release.label}</div>
                <div className="meta mono">{release.file} · {release.meta}</div>
              </div>
              <Icon name="chevron-right" className="muted" />
            </a>
          ))}
        </div>
        <div className="notice warn-notice" style={{ marginTop: 14 }}>
          The Windows build is not code-signed, so SmartScreen shows “Unknown publisher” once. Choose “More info →
          Run anyway”. Signing needs a paid certificate.
        </div>
      </div>

      <LiveCounter />

      <div className="grid-2" style={{ marginTop: 16 }}>
        <div className="feature">
          <Icon name="desktop" />
          <h3>Real desktop, not a picture</h3>
          <p>Mouse, trackpad, full keyboard, clipboard, audio and multi-monitor capture through Desktop Duplication.</p>
        </div>
        <div className="feature">
          <Icon name="gamepad" />
          <h3>Gaming-grade latency</h3>
          <p>NVENC H.264 at 60–120 fps over WebRTC with SRTP, adaptive bitrate and a WebCodecs fallback.</p>
        </div>
        <div className="feature">
          <Icon name="wifi" />
          <h3>Works off your network</h3>
          <p>Tailscale gives a free encrypted path. Tailscale Serve gives a trusted certificate on port 443.</p>
        </div>
        <div className="feature">
          <Icon name="shield" />
          <h3>Locked by default</h3>
          <p>One-time pairing codes, per-device tokens, revocation, confirmation on destructive actions and a full activity log.</p>
        </div>
      </div>

      <div className="hero-band">
        <div style={{ fontWeight: 650, marginBottom: 10 }}>Platform support, stated plainly</div>
        <div className="list">
          <div className="list-row">
            <div className="row-icon"><Icon name="check" /></div>
            <div className="grow">
              <div className="title">Windows 11 · host</div>
              <div className="meta">Desktop Duplication and NVENC are Windows-only. This is the host you install.</div>
            </div>
          </div>
          <div className="list-row">
            <div className="row-icon"><Icon name="check" /></div>
            <div className="grow">
              <div className="title">iPhone, iPad, Mac, Android · client</div>
              <div className="meta">Open this site, pair once, add to Home Screen. No App Store app is needed.</div>
              <div className="meta" style={{ marginTop: 6 }}>
                The easiest path is this site added to the Home Screen: no signing, no expiry. The .ipa above is built
                by GitHub Actions and is <strong>unsigned</strong>, so iOS refuses it until you sign it with your own
                Apple ID (Sideloadly or AltStore, seven days) or your own certificate.
              </div>
            </div>
          </div>
          <div className="list-row">
            <div className="row-icon" style={{ color: 'var(--warn)' }}><Icon name="info" /></div>
            <div className="grow">
              <div className="title">macOS and Linux host builds</div>
              <div className="meta">
                There is no DMG or DEB. A macOS or Linux host cannot use Windows Desktop Duplication, so this
                release does not ship one. Macs and Linux machines work as clients.
              </div>
            </div>
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10, marginTop: 20, flexWrap: 'wrap' }}>
        <a className="btn primary" href="/setup"><Icon name="info" /> Setup guide</a>
        <a className="btn" href="/">Pair a device</a>
      </div>

      <div className="hero-band">
        <div style={{ fontWeight: 650, marginBottom: 6 }}>Help more people find it</div>
        <div className="muted tiny" style={{ lineHeight: 1.7, marginBottom: 12 }}>
          PC ANYWHERE is free and has no ad budget. A share, a star or a post in a forum does more than any
          campaign. The source is public, so anyone can check the claims on this page.
        </div>
        <ShareRow />
      </div>

      <div className="muted tiny" style={{ marginTop: 26, lineHeight: 1.7 }}>
        PC ANYWHERE is self-hosted. Nothing is routed through a PC ANYWHERE server: the phone connects straight to
        your PC over TLS and WebRTC, with Tailscale as the encrypted network. This website only serves the client
        and the downloads.
      </div>
    </div>
  )
}
