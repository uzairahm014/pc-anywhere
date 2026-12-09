# Setup

## 1. On the PC (Windows 11)

Run `PC-Anywhere-1.0.0-Setup.exe`.

The installer:

1. asks for administrator rights once (firewall rule + Program Files),
2. copies `PCAnywhere.exe` and `PCAnywhere.Helper.exe`,
3. adds inbound rules for TCP 8788/8789 and UDP 42000–42100,
4. registers the host to start at login (HKCU `Run`),
5. creates Desktop and Start menu shortcuts,
6. runs `PCAnywhere.exe --setup`, which finds or installs **ffmpeg with NVENC**, checks for
   **Tailscale**, disables sleep while plugged in, and reports anything only you can do,
7. starts the host and opens <http://127.0.0.1:8788/>.

That panel shows the QR code, the pairing code, GPU/CPU facts and every URL the phone can use.

If Windows SmartScreen warns "Unknown publisher", choose **More info → Run anyway**. Code signing
needs a paid certificate; the build is not signed.

## 2. Make the PC reachable when you are away

Pick one:

**Tailscale (recommended, free for personal use)**

1. Install the Tailscale app on the iPhone from the App Store.
2. Sign in with the **same account** as the PC.
3. In the Tailscale admin console, enable **HTTPS Certificates** for the tailnet once.
4. In PC ANYWHERE → Settings, press **Enable Tailscale HTTPS**. This runs
   `tailscale serve --bg --https=443 http://127.0.0.1:8788` so the phone gets a trusted certificate
   on `https://<your-pc>.<tailnet>.ts.net` with no browser warning.

The PC panel then shows the `ts.net` address. Use that when pairing.

**LAN only**

Works on the same Wi-Fi with `https://<lan-ip>:8789`. The certificate is self-signed, so Safari
warns once: open the URL directly, accept the warning, then return to the app.

## 3. On the iPhone

1. Open the Camera app and point it at the QR code on the PC panel. It opens the pairing page with
   the address and code already filled in.
   No camera? Open the panel's link in Safari and type the code by hand.
2. Press **Pair**. The phone stores a device token.
3. In Safari: **Share → Add to Home Screen**. Do this once.
4. Open **PC ANYWHERE** from the Home Screen, press **Connect now**.

From then on the app opens straight to you PC. Tap **Connect now** and your desktop appears.

## 4. Controls

| Gesture | Action |
| --- | --- |
| Tap | Left click |
| Double tap | Double click |
| Long press (0.5 s) | Right click |
| Drag | Move the mouse (trackpad mode moves relatively) |
| Two-finger drag | Scroll |
| Pinch | Zoom the picture |
| Keyboard button | iOS keyboard types into the PC; the key row sends Win, Ctrl, Alt, Shift, Tab, Esc, arrows |

Toolbar: trackpad/direct toggle, keyboard, paste to PC, copy from PC, show desktop, Alt-Tab, reset
zoom, Windows key.

## 5. Daily use

- The PC must be awake and the host running. It starts at login.
- Vercel hosts the client; your PC hosts the stream. Nothing else is in the path.
- Files, Applications and Terminal live in the same app with the same token.

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Panel does not load | Host not running: start `PCAnywhere.exe`. Check `%LOCALAPPDATA%\PCAnywhere\logs\host.log` |
| "PC offline" on the phone | Phone cannot reach the PC's address. Turn Tailscale on, on both devices |
| Certificate warning | Self-signed certificate. Enable Tailscale HTTPS, or accept the warning once |
| Connect now spins | GPU driver without NVENC, or another app holds all encode sessions. Settings → Activity shows encoder errors |
| Black screen, audio works | The Windows session is locked. Unlock the PC once, then reconnect |
| Pairing code rejected | Expired (10 min) or already used. Press **New pairing code** on the PC panel |
| Video is choppy on mobile data | Lower the bitrate in Settings, or let adaptive bitrate step down |
| 4K stream on a 1440p monitor | A virtual display is active. Choose the display in Settings → Streaming quality |
