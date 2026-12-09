# PC ANYWHERE

[![Live site](https://img.shields.io/badge/live-pcanywhere.vercel.app-2f7fe0)](https://pcanywhere.vercel.app)
[![Release](https://img.shields.io/badge/release-1.0.0-3fb950)](https://pcanywhere.vercel.app/download)
[![Platform](https://img.shields.io/badge/host-Windows%2011-0078D4)](#honest-limits)
[![Tests](https://img.shields.io/badge/e2e%20tests-10%2F10%20passing-3fb950)](docs/TESTING.md)
[![Downloads](https://img.shields.io/github/downloads/uzairahm014/pc-anywhere/total?label=downloads)](https://github.com/uzairahm014/pc-anywhere/releases)
[![Stars](https://img.shields.io/github/stars/uzairahm014/pc-anywhere?label=stars)](https://github.com/uzairahm014/pc-anywhere/stargazers)
[![Cost](https://img.shields.io/badge/price-free%20%C2%B7%20self--hosted-ffb020)](#what-it-does)

Remote desktop, game streaming and PC management for your own Windows machine, from any browser.
No app store, no subscription, no third-party relay for the media path.

- **Host**: Windows application (Node.js, packaged as a single `.exe`) that captures the real
  desktop with Desktop Duplication, encodes with NVIDIA NVENC and serves an encrypted API, WebRTC
  video and a browser client.
- **Client**: React + TypeScript PWA built with Vite. Installs to the iPhone Home Screen, runs
  standalone, works in Safari on iOS 16.4 and newer.
- **Web**: the same PWA deployed to Vercel with three small serverless endpoints (health, ICE
  configuration, release metadata). The hosted site never sees your desktop traffic.

**Live site: <https://pcanywhere.vercel.app>** · **Source: <https://github.com/uzairahm014/pc-anywhere>**

Everything below was built and run on a real Windows 11 machine with an RTX 5070 Ti. What passed
testing, and what did not, is stated in `docs/TESTING.md`.

---

## Quick start

```bash
cd host
npm install
npm run build              # tsc -> dist
node dist/index.js         # prints the panel URL, the pairing code and a terminal QR

cd ../web
npm install
npm run dev                # http://127.0.0.1:5173
```

Open <http://127.0.0.1:8788/> on the PC. Scan the QR code with the iPhone Camera app. In Safari,
Share → Add to Home Screen. Open PC ANYWHERE and press **Connect now**.

Production build:

```bash
cd web && npm run build                     # -> web/dist (deploy this to Vercel)
cd ../host && npm run build:exe             # -> host/release/PCAnywhere.exe
powershell -ExecutionPolicy Bypass -File ../scripts/build-installer.ps1
```

`build-installer.ps1` produces `PC-Anywhere-1.0.0-Setup.exe` (IExpress, ships with Windows) and a
portable ZIP. `node scripts/package.mjs` then builds the full release ZIP, writes `SHA256SUMS.txt`
and copies the artifacts into `web/public/downloads/`, which is what the site's release page serves.

Built artifacts on this machine:

| File | Size |
| --- | --- |
| `host/release/PC-Anywhere-1.0.0-Setup.exe` | 26.9 MB |
| `host/release/PC-Anywhere-1.0.0-windows-x64.zip` | 31.6 MB |
| `host/release/PC-Anywhere-1.0.0-release.zip` | 89.8 MB (binaries, installer, docs, checksums) |

---

## What it does

| Area | Implementation | Status |
| --- | --- | --- |
| Desktop capture | `ddagrab` (Desktop Duplication API) → NVENC | Real, measured 59 fps at 2560×1440 |
| Video transport | WebRTC (werift) with SRTP, H.264 + Opus | Real, verified end to end |
| Fallback transport | WebSocket with H.264 Annex-B into WebCodecs | Real, used when WebRTC is blocked |
| Audio | WASAPI loopback, Opus 160 kbps stereo | Real, verified with `volumedetect` |
| Mouse / keyboard | `SendInput` through a C# helper | Real, verified |
| Clipboard | Win32 clipboard read/write | Real |
| Multiple displays | Monitors enumerated, one selected per stream | Real |
| File manager | Browse, upload, download, rename, copy, move, delete, ZIP extract | Real |
| Applications | Registry + Start menu listing, launch, close, winget install/uninstall | Real |
| Terminal | Persistent PowerShell/CMD, output, stop, elevated via UAC | Real (no PTY) |
| Consoles | PS Remote Play, Xbox app, OBS passthrough | Real launchers |
| Remote access | Tailscale (free) or LAN, optional `tailscale serve` HTTPS | Real |
| Pairing | One-time 8-character code, per-device tokens, revocation, audit log | Real |

---

## Layout

```
pcanywhere/
  host/                 Windows host (TypeScript, Node 20+)
    src/                server, stream, webrtc, helper bridge, files, apps, terminal
    helper/             C# source + compiled native helper
    installer/          install.ps1, uninstall.ps1, README
    test/               end-to-end tests against a live host
  web/                  PWA (React + Vite) and Vercel functions in web/api
  scripts/              icon renderer, installer builder, release packager
  docs/                 architecture, security, setup, consoles, limits, testing, API, deploy
```

---

## Configuration

`%LOCALAPPDATA%\PCAnywhere\config.json`. Edit through Settings in the app, or stop the host and
edit the file. Ports `8788` (HTTP, door + panel) and `8789` (HTTPS). WebRTC media uses UDP
42000–42100.

Environment overrides for tests and portable runs: `PCA_DATA_DIR`, `PCA_HTTP_PORT`,
`PCA_HTTPS_PORT`, `PCA_VIEWER_URL`, `PCA_LOG_LEVEL`.

---

## Honest limits

These are real constraints, not missing features that were forgotten:

1. **No macOS or Linux host.** A `.dmg` or `.deb` would have no Desktop Duplication and no NVENC.
   Macs and Linux machines work as *clients* of a Windows host.
2. **iOS cannot install a PWA by itself.** Add to Home Screen is a user gesture in Safari. No
   website can bypass it, and this one does not try.
3. **Tailscale must be installed on the iPhone from the App Store** and signed in. The PC can
   install Tailscale automatically; iOS cannot.
4. **A USB cable cannot pair an iPhone with the PC.** Safari has no access to the USB link. Use the
   QR code or the code typed by hand.
5. **A virtual Xbox gamepad needs ViGEmBus**, a kernel driver this build does not install. Games
   that accept keyboard and mouse work today; the Bluetooth controller is mapped to keys.
6. **Consoles have no browser protocol.** PS5 and Xbox stream through their own PC apps, which this
   app displays. Switch has no official remote play at all; it needs a capture card.
7. **The terminal has no PTY**, so full-screen console programs (`vim`, `top`) do not work. Normal
   commands, scripts, builds and long output do.
8. **HDR is not supported.** The stream is 8-bit SDR.
9. **Sleep stops remote access.** Wake-on-LAN is not implemented.
10. **Adaptive bitrate is coarse.** NVENC cannot change bitrate mid-stream, so the host restarts the
    encoder with a new bitrate at most every 6 seconds. That is a short visual hiccup.

Full detail: `docs/LIMITS.md`. Security model: `docs/SECURITY.md`. Deploy: `docs/DEPLOY.md`.

### The usage counter

The site shows two real numbers on the home page and on the release page: **PCs running it** and
**downloads**.

- A host sends one short POST to `/api/installs` on its first start and then never again. The body
  holds the app version only. No name, no IP check, no PC details. Set `PCA_TELEMETRY=off` to stop
  it. The `install-reported` file in the data folder records that the ping was sent; delete it to
  send it again.
- A download counts when someone uses a download link on the site, and from the real asset counts
  on the GitHub release.
- Nothing is seeded or estimated. If the counter store cannot be reached, the page says so.

---

## Share it

PC ANYWHERE has no ad budget. If it is useful to you, a star on this repo and a post in a forum is
what brings the next user. Ready-to-paste text for Hacker News, Reddit, X and Product Hunt is in
`docs/LAUNCH.md`.
