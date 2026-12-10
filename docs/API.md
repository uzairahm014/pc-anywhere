# Host API

Base: `https://<host>:8789`. All JSON. Authenticated calls need
`Authorization: Bearer <deviceId>.<secret>`.

Loopback requests without a token are treated as the PC's own panel. A request that carries an
invalid token is always rejected.

## Public

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | `{ ok, version, uptime }` |
| GET | `/api/info` | product, host name, device count, pairing state, stream summary, URLs, TLS mode |
| POST | `/api/pair/claim` | body `{ code, deviceName, platform }` → `{ deviceId, token, hostName, version }` |

## Pairing and devices

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/pair/qr` | `{ dataUrl, link, code, expiresAt, hostUrl }` for the PC panel |
| POST | `/api/pair/new` | new one-time code and link |
| GET | `/api/devices` | paired devices (no secrets) |
| DELETE | `/api/devices/:id` | revoke one device |
| POST | `/api/devices/revoke-all` | revoke everything |
| GET | `/api/audit` | last 120 audit entries |
| GET | `/api/system` | CPU, memory, GPU, monitors, encoders |
| GET/POST | `/api/access` | body `{ enabled }` → `{ enabled }`. The remote access switch. While it is off every other route answers 423; this one and `/api/info` keep answering |
| GET | `/api/net` | Tailscale state, addresses, serve status |
| POST | `/api/net/tailscale-serve` | run `tailscale serve` for HTTPS on 443 |
| GET/PATCH | `/api/config` | read or update stream, security and TLS settings |

## Streaming

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/stream/start` | start the encoder with optional overrides |
| POST | `/api/stream/offer` | body `{ sdp, fps, bitrate, monitor, fit, audio }` → `{ sdp, videoPayloadType }` |
| POST | `/api/stream/stop` | close peer, free encoder |
| POST | `/api/stream/restart` | restart encoder (new keyframe) |
| GET | `/api/stream/settings` | current options and live statistics |
| WS | `/ws/control` | input, clipboard, stats, ping |
| WS | `/ws/stream` | H.264 Annex-B for the WebCodecs fallback |

Control messages are JSON objects with `t`:

```
{t:'move', x, y}           normalised 0..1 across the virtual desktop
{t:'moveRel', dx, dy}      relative movement in pixels
{t:'button', button:'left'|'right'|'middle', action:'down'|'up'|'click'|'double'}
{t:'wheel', delta}         wheel notches (120 = one notch)
{t:'hwheel', delta}
{t:'key', vk, down}        Windows virtual key code
{t:'combo', keys:['Ctrl','V']}
{t:'text', text}           Unicode text insertion
{t:'clipboard.get'|'clipboard.set', text}
{t:'keyframe'}
{t:'ping', ts}             → {t:'pong', ts}
{t:'stats', rtt, dropped}  feeds adaptive bitrate
```

## Screen and clipboard

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/screen?monitor=0` | one JPEG of that display as a data URL: `{ image, width, height, bytes, at }`. A number past the last display falls back to the primary display |
| GET | `/api/clipboard` | `{ text }` from the PC clipboard |
| POST | `/api/clipboard` | body `{ text }` → sets the PC clipboard, max 200,000 characters |

A locked PC captures a black picture: Windows hides the desktop and no app may bypass that.

## Send, open

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/send?name=photo.jpg` | raw file body → saved in `Downloads\PC ANYWHERE`, answers `{ path, folder, bytes }`. Send `content-type: application/octet-stream` |
| POST | `/api/open` | body `{ target }` → opens a web link (http or https only) or a file that is on the PC, in the PC. Answers `{ ok, opened }` |

`/api/open` uses no shell. A link other than http or https, or a file that is not on the PC, is refused with 400.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/media` | body `{ key }` → a real key press on the PC. Keys: `playpause`, `next`, `prev`, `stop`, `mute`, `volup`, `voldown`. Anything else is refused with 400 |
| GET | `/api/fs/recent?limit=12` | `{ entries }`, newest first, from Desktop, Downloads, Documents, Pictures, Videos and Music, two folders deep, at most 50 entries |

## PC tools

Every route answers with the real result or the real error. Nothing reports success that did not happen.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/screen` | one capture at a time for each display: a second request for the same display while a picture is in progress gets that same picture, so ffmpeg never runs twice for it; a request for another display gets its own capture |
| GET | `/api/pc` | `{ hostName, user, addresses, wifi, uptimeSeconds, memory }` |
| GET | `/api/pc/devices` | `{ battery, printers }` from CIM and the print spooler |
| GET | `/api/pc/processes` | the eight busiest apps by memory |
| GET | `/api/pc/search?q=` | files whose name contains `q` in the home folders, at most 30, breadth first |
| POST | `/api/pc/click` | `{ x, y, button, monitor }` → one real click, `x` and `y` are 0 to 1 across the picture |
| POST | `/api/pc/key` | `{ key }` or `{ keys: ['Ctrl','S'] }` → real key presses. An unknown key is refused with 400 |
| POST | `/api/pc/type` | `{ text }` → Unicode text into the window that has focus, at most 4000 characters |
| POST | `/api/pc/scroll` | `{ delta }` → wheel turns on the window under the mouse, -1200 to 1200 |
| POST | `/api/pc/monitor-off` | turns the display off until the next input |
| POST | `/api/pc/speak` | `{ text }` → the Windows voice says it, at most 2000 characters |
| POST | `/api/pc/message` | `{ text }` → a message box on the PC, at most 500 characters |
| POST | `/api/pc/note` | `{ name, text }` → text saved in `Documents\\PC ANYWHERE`, answers `{ path, bytes }` |
| POST | `/api/pc/fetch` | `{ url }` → the PC downloads an http or https file into `Downloads\\PC ANYWHERE` |
| POST | `/api/pc/zip` | `{ path }` → a real ZIP next to the file or folder, answers `{ zip, bytes }` |
| POST | `/api/pc/print` | `{ path }` → the PC sends a file to its default printer |
| POST | `/api/pc/brightness` | `{ level }` 0 to 100. A desktop panel refuses with the real Windows error |
| POST | `/api/pc/wallpaper` | raw image body → that picture becomes the PC wallpaper, `{ ok, path, bytes }` |
| POST | `/api/pc/recycle` | `{ confirm: true }` → empties the Recycle Bin |
| POST | `/api/power` | `{ action, confirm, delaySeconds }`. Actions: `lock`, `sleep`, `hibernate`, `logoff`, `restart`, `shutdown`, `screenoff`, `cancel` |
| POST | `/api/apps/focus` | `{ pid }` → brings that window to the front |

## Files

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/fs/list?path=` | entries, parent, roots |
| GET | `/api/fs/stat?path=` | one entry |
| POST | `/api/fs/mkdir` | `{ path }` |
| POST | `/api/fs/rename` | `{ from, to }` |
| POST | `/api/fs/move` | `{ from, toDir }` |
| POST | `/api/fs/copy` | `{ from, toDir }` |
| POST | `/api/fs/delete` | `{ paths, confirm }` |
| POST | `/api/fs/unzip` | `{ path, destination }` |
| GET | `/api/fs/download?path=` | streamed file with `Range` support |
| POST | `/api/fs/upload?path=&x-filename:` | raw body streamed to disk |

## Applications

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/apps` | registry and Start menu apps |
| GET | `/api/apps/running` | windowed processes |
| GET | `/api/apps/search?q=` | winget search output |
| POST | `/api/apps/launch` | `{ path, args, elevated }` |
| POST | `/api/apps/close` | `{ pid }` or `{ name }` |
| POST | `/api/apps/install` | `{ id }` → job |
| POST | `/api/apps/uninstall` | `{ id, confirm }` → winget job |
| POST | `/api/apps/uninstall-local` | `{ uninstall, confirm }` → vendor uninstaller |
| GET | `/api/jobs/:id` | job state and output |
| POST | `/api/jobs/:id/cancel` | stop a job |

## Terminal, consoles, power

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/term/run` | `{ command, shell }` → `{ exitCode, output, cancelled, durationMs }` |
| POST | `/api/term/cancel` | kill the running command |
| POST | `/api/term/elevated` | `{ command, confirm }` → real UAC prompt |
| WS | `/ws/terminal` | same operations over a socket |
| GET | `/api/consoles` | detected launchers and console apps |
| POST | `/api/consoles/:id/start` | launch PS Remote Play, Xbox, OBS, Steam… |
| POST | `/api/power` | `{ action: 'lock'|'sleep'|'restart'|'shutdown', confirm }` |

## Web (Vercel)

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | liveness |
| GET | `/api/ice` | STUN list plus optional TURN from env |
| GET | `/api/version` | release metadata and download links |

## Errors

Non-2xx responses carry `{ error: "message" }`. `400` means a refused or invalid request, `401` a
missing or invalid token, `404` an unknown path, `500` an unexpected failure. The host logs every
failure with the method and path.
