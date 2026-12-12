import { Icon, Logo } from '../components/Icon'

export function SetupPage() {
  return (
    <div className="landing">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Logo size={44} />
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 750, letterSpacing: -0.4, fontSize: 17 }}>PC ANYWHERE</div>
          <div className="tiny muted">Setup</div>
        </div>
        <a className="btn sm" href="/">Open app</a>
      </div>

      <h1>
        From zero to <span className="grad">remote control</span>
      </h1>
      <p className="lede">
        Four steps. The PC does the hard part: it installs the encoder, starts the host and prints a QR code.
      </p>

      <div className="hero-band">
        <ol className="steps">
          <li>
            <strong>Install the host.</strong> Run <code>PC-Anywhere-Setup.exe</code> on the Windows PC. It installs
            ffmpeg with NVENC, enables the firewall rule and registers the host to start at login.
          </li>
          <li>
            <strong>Turn on Tailscale.</strong> The installer adds Tailscale if it is missing. Sign in once on the
            PC, then install the Tailscale app on the iPhone and sign in with the same account. This is what makes
            the PC reachable on mobile data.
          </li>
          <li>
            <strong>Scan the code.</strong> Open the PC panel at <code>http://127.0.0.1:8788</code>. Scan the QR code
            with the iPhone Camera app. It opens the pairing page with the address and the one-time code filled in.
          </li>
          <li>
            <strong>Add to Home Screen.</strong> In Safari: Share → Add to Home Screen. Then open PC ANYWHERE from
            the Home Screen.
          </li>
        </ol>
      </div>

      <div className="grid-2" style={{ marginTop: 16 }}>
        <div className="feature">
          <Icon name="shield" />
          <h3>Certificate warning, once</h3>
          <p>
            A fresh install uses a self-signed certificate. The phone warns once; accept it. Press “Enable Tailscale
            HTTPS” in Settings for a real certificate and no warning at all.
          </p>
        </div>
        <div className="feature">
          <Icon name="wifi" />
          <h3>Away from home</h3>
          <p>
            Direct connections work when the networks allow it. When they do not, Tailscale relays the traffic
            through its free DERP network, encrypted end to end. That is why Tailscale is the recommended path.
          </p>
        </div>
        <div className="feature">
          <Icon name="power" />
          <h3>The PC must be awake</h3>
          <p>
            Sleep stops remote access. The installer disables sleep while the PC is plugged in. Wake-on-LAN from the
            phone is not included.
          </p>
        </div>
        <div className="feature">
          <Icon name="gamepad" />
          <h3>Consoles</h3>
          <p>
            PS5 and Xbox stream through their official PC apps, which this app displays. Switch needs a capture
            card. No browser can speak console protocols directly.
          </p>
        </div>
      </div>

      <div className="hero-band">
        <div style={{ fontWeight: 650, marginBottom: 8 }}>If something does not work</div>
        <div className="muted tiny" style={{ lineHeight: 1.8 }}>
          <p><strong>PC offline:</strong> is the host running? Check the tray or <code>http://127.0.0.1:8788/health</code>.</p>
          <p><strong>No video:</strong> the PC needs an NVIDIA driver with NVENC. The host falls back to H.264 anyway; check Settings → Activity.</p>
          <p><strong>Pairing fails:</strong> the 6-digit code expires in 5 minutes and works once. Three wrong codes make the PC wait 60 seconds. Create a new one on the PC panel.</p>
          <p><strong>Black screen with sounds:</strong> the desktop may be locked. Unlock it on the PC once.</p>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10, marginTop: 20, flexWrap: 'wrap' }}>
        <a className="btn primary" href="/download"><Icon name="download" /> Get the host</a>
        <a className="btn" href="/">Open the app</a>
      </div>
    </div>
  )
}
