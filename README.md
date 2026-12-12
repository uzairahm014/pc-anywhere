# PC ANYWHERE

[![Live site](https://img.shields.io/badge/live-pcanywhere.vercel.app-2f7fe0)](https://pcanywhere.vercel.app)
[![Release](https://img.shields.io/badge/release-1.0.0-3fb950)](https://pcanywhere.vercel.app/download)
[![Platform](https://img.shields.io/badge/host-Windows%2011-0078D4)](#honest-limits)
[![Tests](https://img.shields.io/badge/tests-25%2F25%20passing-3fb950)](docs/TESTING.md)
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

## Install on Windows

One file: `PCAnywhere-Setup-1.0.0.exe` (66.4 MB) from the
[v1.0.0 release](https://github.com/uzairahm014/pc-anywhere/releases/tag/v1.0.0).

- It installs for you only, in `%LOCALAPPDATA%\Programs\PCAnywhere`. Windows asks for no
  administrator.
- It adds a Start menu entry, `PC ANYWHERE`, that starts the host and the tray icon, and an
  `Uninstall PC ANYWHERE` entry next to it. Windows → Settings → Apps shows the same app.
- At the end it asks two questions: **Start PC ANYWHERE now** (ticked) and **Start PC ANYWHERE
  with Windows** (not ticked). Start with Windows is off unless you tick it.
- A silent install is `PCAnywhere-Setup-1.0.0.exe /S`. It installs with no window and starts
  nothing.
- Uninstall removes the files, both Start menu entries, the Windows entry, the sign-in value and
  the firewall rules. Your pairings stay in `%LOCALAPPDATA%\PCAnywhere` unless you add
  `-PurgeData`.

`SHA256SUMS.txt` sits beside the installer on the release page.

## Quick start

```bash
cd host
npm install
npm run build              # tsc -> dist
node dist/index.js         # prints the panel URL, the pair code, a terminal QR and the addresses
node dist/index.js --tone  # a sound check: a quiet 440 Hz tone replaces the room sound
node dist/index.js --local-only  # safe case: both ports answer on this PC only, not on the Wi-Fi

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
| `host/release/PC-Anywhere-1.0.0-release.zip` | 89.9 MB (binaries, installer, docs, checksums) |

---

## What it does

| Area | Implementation | Status |
| --- | --- | --- |
| Desktop capture | `ddagrab` (Desktop Duplication API) → NVENC | Real, measured 59 fps at 2560×1440 |
| Video transport | WebRTC (werift) with SRTP, H.264 + Opus | Real, verified end to end |
| Fallback transport | WebSocket with H.264 Annex-B into WebCodecs | Real, used when WebRTC is blocked |
| Audio | WASAPI loopback, Opus 160 kbps stereo | Real, verified with `volumedetect` |
| Mouse / keyboard | `SendInput` through a C# helper | Real, verified |
| Clipboard | Win32 clipboard read/write, both directions from the phone. In the viewer, the clipboard button opens a text box: **Send to the PC** puts the text on the PC clipboard, **Read from the PC** brings the PC clipboard into a box on the phone and puts it on the phone clipboard. A line says what happened | Real. The page sent `clipboard.set` with the text and `clipboard.get`, and showed `Sent to the PC clipboard` when the same text came back from the PC. The read sent `clipboard.get`, showed the PC text, and the phone clipboard held `text that was on the PC`. The echo in that check came from an injected reply, so the PC clipboard was not changed |
| Screen picture | One JPEG of the display you pick from `gdigrab`, 1600 px wide, about 130 KB | Real, no stream needed |
| Send from the phone | Pick a photo or a file and it lands in `Downloads\PC ANYWHERE`. A progress bar shows how much has gone, and a green line names the file and the folder when it is there. Each file is capped at 50 MB, and the card says the cap | Real. An 8 MB file went to the real PC with the bar moving from 0% to 100%, and the line read `pca-check-…bin is on the PC in C:\Users\uzair\Downloads\PC ANYWHERE`. A 51 MB file was refused with `too-big.bin is 51.0 MB. The cap is 50 MB, so it stayed on this phone.` and no request was made |
| Product page | `/welcome` is a plain HTML page, not part of the viewer and not behind a pair. It says what PC ANYWHERE does in five lines, shows three screens, links the installer with its size and SHA-256, gives the four pairing steps and answers six questions. It has its own title, description, canonical link and sitemap entry | Real. `curl /welcome` with no cookies answered 200 with the title `PC ANYWHERE — your Windows PC on your iPhone`, the canonical `https://pcanywhere.vercel.app/welcome`, five lines, three images that all loaded, four steps and six questions. The sitemap holds 5 addresses, `welcome` among them. The site updates when Vercel builds this commit |
| Home screen app | The viewer has a manifest (`PC ANYWHERE`, short name `PC ANYWHERE`, theme `#05070a`, 192 and 512 icons) and a service worker that holds the shell. The first visit shows one line: `Add to your home screen: Share, then Add to Home Screen`, with `Hide for 7 days`. With no network the viewer shows `The PC is offline` and the name of the last paired PC, not the browser error | Real. The manifest read name `PC ANYWHERE`, short name `PC ANYWHERE`, theme `#05070a`, display `standalone`, start_url `/`. `/icon-192.png` answered 200, `image/png`, 7452 bytes, 192×192; `/icon-512.png` answered 200, `image/png`, 25627 bytes, 512×512. With the browser offline the screen read `The PC is offline`, `Last PC: HomePC`, and `Try again`. A pairing link opened the viewer and paired (the Connect screen showed `HOMEPC`, 5 ms). `Hide for 7 days` removed the line and it stayed away after a reload |
| Updates | The host reads a small `latest.json` from the newest release when it starts, and once a day after that. The panel shows one line: `Version 1.0.1 is ready` with a Download button that opens the release file, or `You have the newest version (1.0.0).`. A `Check for updates` button asks again at once | Real. With a test `latest.json` that held version 9.9.9, the panel read `Version 9.9.9 is ready` and the Download button pointed at `http://127.0.0.1:8799/PCAnywhere-Setup-9.9.9.exe`. After the real file was put back and the host restarted, the panel read `You have the newest version (1.0.0).` and the Download button was gone. The real check read `https://github.com/uzairahm014/pc-anywhere/releases/latest/download/latest.json` |
| Connection log | The host panel shows one line per event, with the time, the phone and what happened: phone paired, phone blocked, stream started, stream stopped, file sent, file received. It keeps the last 200 lines in a file, so they survive a restart. `Export the log` writes `pcanywhere-log.txt` next to the host program, and `Clear the log` asks once | Real. The panel cleared the log, then showed `No events yet.`. After one pair, one file send, one file receive and one block, the log held 5 lines with the phone names `Browser` and `Old iPhone SE`. `Export the log` wrote 5 lines to `host\dist\pcanywhere-log.txt`, 390 bytes, and the file held the same 5 lines |
| Get a file from the PC | A panel lists one folder on the PC (`Downloads\PC ANYWHERE` by default, or a folder you type) with each file's name, size and date. A tap sends the file to the phone and a line shows the bytes received. A second button takes a picture from the phone clipboard and saves it on the PC as a PNG in the same folder, then prints the name and the folder | Real. Two test files showed as `pca-large.bin` 400.0 KB and `pca-small.txt` 1.9 KB with their dates. A tap on the small one read `pca-small.txt is on this phone · 1.9 KB of 1.9 KB`, and the browser saved 1920 bytes, the same size as the file. A 96×64 PNG on the clipboard was saved as `phone-image-2026-12-12T14-34-59.png`, 5003 bytes with a real PNG header (`89504e470d0a1a0a`), in `C:\Users\uzair\Downloads\PC ANYWHERE` |
| Open on the PC | Paste a link, and the PC browser opens it: no shell, only http or https and real files | Real, refusals covered by a test |
| One-tap actions | 50 buttons on the Connect screen: 12 sites on the PC browser, 34 Windows keys and 4 sound keys, with a search box. The card starts closed. Cut, Close tab and Lock the PC ask for a second tap | Real. All 50 were checked against a logging stub. On the real PC these were pressed: Show desktop, Run, Windows search, Task view, PC settings, Files, Save a screenshot, Close tab, Paste, Undo, Clipboard panel, Widgets, the snip overlay, Task Manager, Snap left, Snap right, Switch app, Minimize, Full screen, New tab, Find on the page and the two volume keys. A bare Print Screen did nothing on Windows 11, so that button now sends Win + Print Screen. The rest are not claimed: see `docs/TESTING.md` |
| Sound | The PC sound (WASAPI loopback, Opus) comes over the same WebRTC link as the picture. A bar under the picture has a mute button, a volume slider and a line that says `Sound playing`, `Silent: nothing is playing on the PC`, `Muted on this phone` or `No sound track on this link`. The level comes from the audio the browser really receives, not from a timer | Real. With the host started as `--tone` (a quiet 440 Hz tone through the same Opus encoder and RTP path), the line read `Sound playing` with a measured level of 0.031, the link carried 1 audio track, and the host sent about 50 audio packets a second. The mute button set the video element to muted and the bar's gain to 0, and the line read `Muted on this phone`. Unmute brought `Sound playing` back. A slider at 30 set the volume to 0.3 in an earlier check |
| Screen switch | The viewer lists every screen the PC reports, with a number and a size, says `Screen 1 of 2`, and a tap asks the host for that screen with a new offer, so screen 2 replaces screen 1 | Real. With a second screen fed by a page stub, the chips read `Screen 1 of 2`, a tap sent an offer with `monitor: 1`, and the label became `Screen 2 of 2`. This PC has one display, so the second screen itself shows no picture |
| Stay awake | While a desktop is open, the phone asks the browser to keep the screen on, so it does not sleep in the middle of a game or a copy. Closing the desktop gives the lock back | Real in Chromium: the page asked for one screen lock when the desktop opened and gave it back when the desktop closed. Not tried on an iPhone, which may refuse the lock when the battery is low |
| More than one PC | The host shows its short name. The phone keeps every PC it has paired with. Each row shows the name, the address and the last seen time. One tap on **Use** moves the picture, the control link and every request to that PC, and the bin icon forgets that PC on the phone | Real. Two hosts ran on ports 8788 and 8790 as `HOMEPC` and `UZAIR-LAPTOP`, and one phone paired with both. The list showed both with their names and `last seen just now`. **Use** on the other PC reloaded the app to it: the top bar took its name, the picture was 3840×2160 with frames moving, the control socket opened to that PC only, and that PC answered `/api/system` 200 with the phone's token while the other PC answered 401. The bin icon left one row |
| Picture quality | A panel in the viewer with three choices: resolution (720p, 1080p, Native), frame rate (30, 60) and bitrate (2, 6, 12 Mbps). A change restarts the encoder on the PC with the new size, rate and bitrate and keeps the link open, so the picture comes back by itself. A line under the choices shows the latency in ms, the frames per second and the bitrate in use | Real. Each choice reached the PC (the host log says `quality change applied`) and the picture followed: 720p showed 1280×720 at 55 fps, 1080p showed 1920×1080, 30 fps showed 28–30 fps in the viewer, and 6 Mbps stayed at 6 Mbps. The picture kept moving after every change, and the line read `1 ms · 29 fps · 6 Mbps` at the end. The host reports 1920×1088 for 1080p because the encoder pads the edges; the phone shows 1080 lines |
| Your voice | A microphone button in the viewer sends the phone microphone to the PC on the same WebRTC link and the same Opus codec as the sound. The state chip says `Mic on`, and a Mute button silences it without closing the microphone | Real in Chromium with its fake microphone: the host counted 299 audio packets in 6 seconds (about 50 a second, one every 20 ms) and logged `phone microphone track arrived`. The chip read `Mic on`, then `Mic muted`, and the button closed the line again. The PC does not use it as a microphone yet: Windows apps see a microphone only through a virtual cable, which this build does not install |
| Start with Windows | A checkbox in the PC panel, **Start PC ANYWHERE when you sign in to Windows**, writes one value in `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` and a small launcher file, so the host starts with no window. `--minimised` starts the host with no banner and puts an icon in the tray with **Open the panel** and **Stop PC ANYWHERE** | Real for the value and the tray process: the panel wrote `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\PCAnywhere` = `wscript.exe "…\pcanowhere-silent.vbs"` and read it back, and clearing the box removed the value and the launcher. The tray process started with `--minimised` and stayed alive. The icon itself was not seen, and no sign-out was done, so the start at sign-in is not claimed |
| Virtual gamepad | A pad on the phone screen: stick, D-pad, A, B, X, Y, L1/R1, L2/R2 and two mouse buttons. The four corners of the D-pad send R, F, 1 and 2. It sends real key presses (A is Enter, B is Esc, X is Space, Y is Tab, L1/R1 are Q and E, L2/R2 hold Shift and Ctrl, the corners of the D-pad are R, F, 1 and 2, the stick and the D-pad are the arrow keys) and real mouse clicks. The stick has eight ways to point, so a push to a corner moves on a diagonal. Seven shortcut keys sit in the middle of the pad (Esc, Tab, Alt+Tab, Ctrl+C, Ctrl+V, Enter and Win) and each one flashes for about a quarter of a second when it fires. The pad lights the arrow keys that are down, so a finger on the stick can see what the PC got. The size follows the screen, so it fits a phone or a tablet in both directions | Real. The keys were recorded from the page: A sent Enter, B sent Esc, the D-pad sent an arrow, the stick sent an arrow, L2 sent Shift, R2 sent Ctrl, LMB and RMB sent a left and a right click, and the D-pad corners sent `vk 82` (R), `vk 70` (F), `vk 49` (1) and `vk 50` (2). A push of the stick to the top right sent Up and Right as two keys down, then both up when the finger lifted. All 20 controls stayed inside a 430×932 and a 932×430 screen, above the bar, and none sat on another. The messages were blocked in that check, so nothing was typed or clicked on the PC |
| Share a screen | A one-time code and a link, so a second phone, tablet or laptop can pair and watch the same display. The other device gets its own token, and you can remove it in Settings | Real. The code and the link came from the host. A second device was not here to watch |
| Sound and media keys | Volume up, volume down, mute, play or pause, next and back, sent as real key presses | Real, covered by a test |
| Live peek | A new screen picture every 2.5 s while the card is open, about 130 KB each. One capture at a time, and it pauses while the tab is hidden | Real, checked in the browser at 430 px; no second ffmpeg started |
| Tap to click | Tap the screen picture and the PC gets a real left click at that point. A drag moves the mouse, a long press is a right click, and two fingers that tap twice send a right click | Real, covered by a test for the refusals. In Chromium a tap on the picture sent a left click while the gamepad was open, and a drag sent 6 mouse moves and no click. A two-finger double tap sent `button right click`, one two-finger tap sent nothing, and a one-finger double tap still sent a left double click |
| Link state | A pill under the top bar says Connected, Reconnecting… or Offline. A dropped link comes back by itself: the wait doubles from 1 s to 10 s, six tries, then Offline with a Try again button | Real. The control link was closed in Chromium; the pill went `Connected` → `Reconnecting…` → `Connecting…` → `Connected`, 4 sockets were made in total, and the 3840×2160 video played again from the start |
| Typing and keys | Any text, plus 25 shortcuts (Enter, Esc, Tab, Alt+Tab, Win+D, Ctrl+S, arrows, F5, PrintScreen…) and scroll up or down | Real key presses through the helper |
| Windows | The open windows on the PC: tap one to bring it to the front, or close it | Real |
| PC facts | Wi-Fi name, network addresses, battery, printers, uptime, memory and the busiest apps | Real, read from Windows |
| Search | Find a file by name in Desktop, Downloads, Documents, Pictures, Videos and Music | Real, breadth first, 30 results |
| Speak and message | The Windows voice says your text, or a message box appears on the PC | Real |
| Notes | Text from the phone saved in `Documents\\PC ANYWHERE` | Real, covered by a test |
| Links on the PC | The PC downloads a link into `Downloads\\PC ANYWHERE` | Real |
| ZIP | Zip a file or folder on the PC, next to the original | Real, covered by a test |
| Print | Send a file to the default printer of the PC | Real |
| Brightness | Set the panel brightness on a laptop; a desktop says it cannot | Real, the real error is shown |
| Wallpaper | A photo from the phone becomes the PC wallpaper | Real, through the helper |
| Recycle Bin | Empty it from the phone, after a confirm | Real |
| Newest files | The newest files in Desktop, Downloads, Documents and Pictures, one tap to the phone | Real |
| Multiple displays | Monitors enumerated. The Connect screen picks a display for the picture, Live and taps; each stream picks its own | Real. The picker was checked with a second display fed by a page stub, because this PC has one display |
| File manager | Browse, upload, download, rename, copy, move, delete, ZIP extract | Real |
| Applications | Registry + Start menu listing, launch, close, winget install/uninstall | Real |
| Terminal | Persistent PowerShell/CMD, output, stop, elevated via UAC | Real (no PTY) |
| Consoles | PS Remote Play, Xbox app, OBS passthrough | Real launchers |
| Remote access | Tailscale (free) or LAN, optional `tailscale serve` HTTPS | Real |
| Pairing | One-time 6-digit code that lives for 5 minutes on the PC panel, per-device tokens, and a Paired phones list on the panel with a name, the last seen time and a Block button that cuts that phone off at once. Ten tries a minute for each address. The list shows the 10 newest phones with a **Show all** button, and a **Block all phones** button with one confirm that removes every phone and stops the picture | Real. A good code paired, and Block closed the phone's link and showed `Blocked by the PC`. Ten wrong tries answered `401`, and the eleventh answered `429 Too many pairing tries from this address. Wait 60 second(s), then try again.` with `retry-after: 60`. On this PC the list had 57 test phones: it showed 10 and `Showing the 10 newest of 57 phones.`, **Show all** showed 57, and **Block all phones** asked once, then answered `Blocked 57 phone(s). They must pair again.` and left `No phones paired yet` with the button disabled |
| Security | A phone token lives 30 days and every use moves the end date forward. An ended token answers `401` with `code: pair-again` and the phone shows `Pair again`. Limits: 10 pairing tries a minute for each address, 60 requests a minute for each phone, 5 picture starts a minute for each phone, all with a wait line on `429`. The host serves HTTPS on 8789 with a certificate it makes on the first run, and keeps plain HTTP on 8788 for the PC itself. A Security card in the panel has four measured lines | Real. A token with a 2 second life worked, moved forward on use, and after it ended answered `401 Pair again. The 30-day token for this phone ended.`; in Chromium the app then showed `Offline · Pair again. This phone must pair with the PC once more.` The 61st request and the 6th picture start from one phone both got `429` with the wait line. The certificate reads `CN=HOMEPC`, valid `Dec 12 16:04:16 2026 GMT` to `Dec 9 16:04:16 2036 GMT`. The security card read `TLS: on, self-signed, port 8789.`, `Phones paired: 57 phones.`, `Pairing code: ends in 5 minute(s).` and `From another machine: no, Windows listens on 127.0.0.1:8788 only, so another machine cannot connect.` The last line says no because this session's sandbox turns every bind into `127.0.0.1` |
| Pair by QR code | The panel draws a QR code that holds the phone link and the live pairing code. The Camera app opens the link, the phone pairs by itself, and the code is typed by hand just as well. The QR is made again with a new code when the old code ends, and the card counts the seconds down | Real. A decoder read the picture as `http://127.0.0.1:5173/pair?h=…&c=187660`, and the code inside it matched the panel's `187660`. Opening that link paired the phone and the viewer came up `Connected`. A second phone typed the next code by hand and paired. After the code ended, the panel showed `710807`, the QR picture changed, the countdown started again at 4:53, and the old code answered `401 Wrong pairing code.` |
| Network bind | Both ports listen on every network card (`0.0.0.0`) by default, so a phone on the same Wi-Fi can reach the PC. `--local-only` keeps them on `127.0.0.1`. The start screen prints the bind address and every address it listens on | Code is in place and the start screen prints `Bind 0.0.0.0 (every network card) · TCP 8788, 8789` with `Listen http://192.168.1.132:8788/`. It was not proven here: the test session on this PC runs in a sandbox that turns every bind into `127.0.0.1`, including a plain Node server and a bind straight to `192.168.1.132`. From inside that sandbox `netstat -ano` shows `TCP 127.0.0.1:8788` and `curl http://192.168.1.132:8788/health` gives no answer, so the last run of the check was still 3 of 4. Install the host outside this session and the same check is the proof |
| First-run check | One button in the PC panel checks five things and shows PASS or FAIL with the fix for each: the host answers, the address Windows really listens on (read from `netstat`, not from what the host asked for), the ports listen, Windows Firewall has the inbound rule, and the home network address answers. The firewall line offers to add the rule and says that Windows needs administrator rights | Real. The listening line is the honest one: `netstat shows 127.0.0.1:8788, but the host asked for 0.0.0.0. Windows is keeping this PC to itself. This test machine does that.` On this PC the card showed 3 of 5: host, ports and firewall passed; the listening line and the home network line failed. A second host on ports 8796 and 8797 made the firewall check fail with the exact line `netsh advfirewall firewall add rule name="PC ANYWHERE" dir=in action=allow protocol=TCP localport=8796,8797`. The Add rule button without administrator rights returned `The requested operation requires elevation (Run as administrator).` The elevated add was not run: the Windows approval prompt timed out |
| Phone link | One card shows the address to give the phone and why it is that one: the Tailscale address while Tailscale is up, the home network address otherwise, and this PC only as the last resort. It also shows the pairing code and a QR code of the full link | Real. The card read `Tailscale · https://homepc.tail6016b5.ts.net:8789` with `Tailscale is up, so this address works on any network, including mobile data.`, code `983426`. A decoder read the QR as `https://pcanywhere.vercel.app/pair?h=https%3A%2F%2Fhomepc.tail6016b5.ts.net%3A8789&c=983426`, the same link the card shows |
| Remote access switch | On or off from the phone. Off stops the encoder, closes every viewer and answers 423 until the phone switches it back on | Real, covered by an e2e test |
| PC power | Lock, sleep, hibernate, log off, restart, shut down, screen off, shut down in 30 or 60 minutes, cancel a timed shutdown | Real. A browser cannot wake a PC that is off |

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
   website can bypass it, and this one does not try. A signed `.ipa` also needs an Apple
   Developer certificate that this project does not have. GitHub Actions builds an **unsigned**
   `.ipa`; iOS refuses it until you sign it with your own Apple ID (Sideloadly, AltStore: seven
   days, free) or your own certificate. The easiest iPhone path stays the Home Screen app.
3. **Tailscale must be installed on the iPhone from the App Store** and signed in. The PC can
   install Tailscale automatically; iOS cannot.
4. **A USB cable cannot pair an iPhone with the PC.** Safari has no access to the USB link. Use the
   QR code or the code typed by hand.
5. **A virtual Xbox gamepad needs ViGEmBus**, a kernel driver this build does not install. Games
   that accept keyboard and mouse work today; the Bluetooth controller is mapped to keys.
6. **Consoles have no browser protocol.** PS5 and Xbox stream through their own PC apps, which this
   app displays. Switch has no official remote play at all; it needs a capture card.
7. **Your voice needs a virtual microphone on the PC.** The phone audio really arrives at the PC host and is counted there, but Windows apps see a microphone only through a virtual audio cable such as VB-Cable. Install one, set its input as the PC's default output device, and the phone sound reaches it. This build does not install a driver.
8. **The terminal has no PTY**, so full-screen console programs (`vim`, `top`) do not work. Normal
   commands, scripts, builds and long output do.
8. **HDR is not supported.** The stream is 8-bit SDR.
9. **Sleep stops remote access.** Wake-on-LAN is not implemented.
10. **Adaptive bitrate is coarse.** NVENC cannot change bitrate mid-stream, so the host restarts the
    encoder with a new bitrate at most every 6 seconds. That is a short visual hiccup.
11. **A hidden page pauses the picture, not the encoder.** When the page goes out of sight the phone stops showing the stream and asks for a fresh frame when it comes back, and the sockets stay open. The PC keeps encoding in the meantime, so a long time in the background still uses its GPU and your data.
12. **The screen lock can be refused.** While a desktop is open, the page asks the browser to keep
    the phone screen on. iOS and Android drop that lock when the page goes to the background or
    the battery is low, so the screen can still sleep. Nothing breaks when that happens.

Full detail: `docs/LIMITS.md`. Security model: `docs/SECURITY.md`. Deploy: `docs/DEPLOY.md`.

## The iPhone app

`ios/` holds a small WKWebView shell: one window, the site, and the app icon. It accepts the
PC's self-signed certificate the way Safari does after its warning, because a web view has no
warning page. Build it yourself, or let GitHub Actions do it:

1. Open **Actions → Build IPA → Run workflow** on the repository.
2. Download the `PCAnywhere-unsigned-ipa` artifact.
3. Sign it with your Apple ID (Sideloadly or AltStore, seven days per sign) or your own
   certificate, then install it.

The workflow runs on a macOS runner, so it needs no Mac on your desk and no Apple account of
its own. Unsigned means iOS will not open it until step 3.

### The usage counter

The site shows two real numbers on the home page and on the release page: **PCs running it** and
**downloads**.

- A host sends one short POST to `/api/installs` on its first start. The body holds the app
  version, the platform name and a salted hash of the Windows machine id. That hash is the key:
  a restart, a second copy or a reinstall of the app keeps the same hash, so the number moves
  once per PC. The hash cannot be turned back into the machine id, and no name, PC name, address
  or file is sent. Set `PCA_TELEMETRY=off` to stop it.
- A download counts when someone uses a download link on the site (one per visitor per day), and
  from the real asset counts on the GitHub release.
- Abuse protection, so the numbers stay worth reading: one install per PC, at most three new PCs
  per address per day, one download count per visitor per day, a ceiling of 400 download counts
  per hour, and a request without a valid install id is refused. Addresses are salted and hashed
  into the bucket name and are never stored in clear text.
- Nothing is seeded or estimated. If the counter store cannot be reached, the page says so.
- **The numbers are best-effort.** The free counter store (`abacus.jasoncameron.dev`) is public and
  needs no account, so anyone who reads this repository can write to it directly. The limits above
  stop a casual script and a single visitor, not a determined person. Treat the number as a signal,
  not as proof.
- Check the endpoints against a scratch namespace without touching the live numbers:
  `cd web && node scripts/check-counters.mjs`.

---

## Share it

PC ANYWHERE has no ad budget. If it is useful to you, a star on this repo and a post in a forum is
what brings the next user. Ready-to-paste text for Hacker News, Reddit, X and Product Hunt is in
`docs/LAUNCH.md`.
