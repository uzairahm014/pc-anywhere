# Security model

PC ANYWHERE gives a remote device full control of a Windows PC. The design assumes that is a
dangerous capability and constrains it accordingly.

## Identity and pairing

- The host creates a **six-digit one-time code** (100000–999999) valid for **5 minutes**. It is shown
  on the PC panel and in the host console.
- **Ten pairing tries a minute for each address.** A try over the limit answers `429` with the wait
  line and a `retry-after` header. The code stays valid, so after the wait the same phone may try
  again. A code is destroyed once it is used.
- The panel lists every paired phone with its name, platform and last seen time, and a **Block**
  button. Block marks the token dead, closes that phone's sockets with code **4003** (the phone shows
  "Blocked by the PC"), closes the peer connections and stops the encoder at once.
- A successful claim returns a token of the form `<deviceId>.<32-byte secret>`. The host stores only
  `SHA-256(secret)`. Comparison uses `crypto.timingSafeEqual`.
- A token lives **30 days**. Every use moves the end date forward (the new date is written to disk at
  most once an hour). An ended token answers `401` with `code: pair-again`, and the phone shows
  "Pair again". Each token is revocable from Settings, which invalidates it immediately.
- The PC's own panel is reachable without a token **only from loopback** (127.0.0.1 / ::1). If a
  request carries a token, that token must be valid — a bad token is never rescued by the loopback
  rule.

## Rate limits

| Call | Limit | Counted by |
| --- | --- | --- |
| `POST /api/pair/claim` | 10 a minute | the caller's address |
| any API route with a token | 60 a minute | the device id |
| `POST /api/stream/offer`, `/start`, `/restart` | 5 a minute | the device id |

A call over a limit answers `429` with `{"error":"… Wait N second(s), then try again.","retryAfter":N}`
and a `retry-after` header. The windows live in memory, so a restart of the host clears them. The
PC's own panel is not counted.

## Transport

- HTTPS with TLS 1.2+ on port 8789. A self-signed certificate is generated on first run, or
  Tailscale issues a real Let's Encrypt certificate for `<host>.<tailnet>.ts.net`.
- Video and audio use **WebRTC**: DTLS-SRTP with mandatory encryption, per-peer certificates.
- The host's API refuses unauthenticated requests with 401 before reading the body of a handler.
- CORS is permissive at the HTTP layer because authentication is by bearer token, not cookies. There
  are no cookies, so there is no cross-site request forgery surface.

## Remote reachability

The host binds to all interfaces so Tailscale and the LAN can reach it. It never opens a port on
your router by itself. Recommended path:

1. Tailscale app on the PC and on the iPhone, same account. Traffic is WireGuard-encrypted and
   authenticated per device, and works behind CGNAT through DERP relays.
2. Optional: `tailscale serve --bg --https=443 http://127.0.0.1:8788` publishes the panel with a
   trusted certificate on port 443. `POST /api/net/tailscale-serve` does this for you.

Do not port-forward 8788/8789 to the internet. The host would still require a token, but exposing a
desktop service to the open internet is a bad trade.

## Privileged operations

- **Nothing runs elevated by default.** The host runs as the signed-in user.
- An elevated command opens a new PowerShell window with `Start-Process -Verb RunAs`. Windows shows
  its own UAC prompt on the PC. The API cannot approve UAC, and this is intentional.
- Destructive file operations require `confirm: true`. The UI always shows a confirmation sheet.
- Deletions refuse drive roots. Paths are resolved and checked against the drive allowlist, so
  `..\..` traversal cannot escape.
- ZIP extraction rejects entries that resolve outside the destination (zip-slip).
- Power actions (sleep, restart, shutdown) require `confirm: true`.
- Uploads are written with the client-supplied name sanitised to remove `\ / : * ? " < > |`.

## Audit

`%LOCALAPPDATA%\PCAnywhere\audit.jsonl` records pairing successes and failures, revocations, file
deletions and uploads, app launches and uninstalls, console launches, terminal commands (first 160
characters), elevated requests and power actions. Timestamps are ISO 8601. Settings shows the most
recent entries.

## What is deliberately not done

- No hardcoded credentials, secrets or keys anywhere in the source.
- No "trust this device forever" wildcard: every device is a row you can delete.
- No silent software installation: winget jobs stream their output, and vendor uninstallers run in
  the open.
- No unauthenticated shell. The terminal WebSocket and the REST runner both require a device token.
- No certificate pinning bypass or `--ignore-certificate-errors` advice.

## Threat model summary

| Threat | Mitigation |
| --- | --- |
| Someone scans the QR code | Code is single-use and expires; the QR also carries the host URL, so a leaked screenshot within 5 minutes is the real risk. Three wrong codes stop every try for 60 seconds |
| Token stolen from the phone | Revoke the device in Settings; the hash stops matching at once |
| Malicious page in the same browser | Tokens live in this origin's `localStorage`; another origin cannot read them, and CORS does not send cookies |
| Attacker on the LAN | TLS with certificate, bearer token, no anonymous endpoints except `/health` and `/api/info` |
| Rogue app on the PC | It already has your user rights; PC ANYWHERE does not add elevation |
| Relay operator | Tailscale relays are end-to-end encrypted WireGuard; a TURN relay for WebRTC sees only SRTP |
