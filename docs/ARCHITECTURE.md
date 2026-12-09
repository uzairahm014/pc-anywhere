# Architecture

## Two processes on the PC, one in the browser

```
┌──────────────────────── Windows 11, logged-in session ────────────────────────┐
│                                                                               │
│  PCAnywhere.exe  (Node 20+, packaged)                                         │
│   ├─ HTTPS/HTTP server :8789 / :8788  ── REST + WebSocket                     │
│   ├─ ffmpeg  ── ddagrab (Desktop Duplication) → h264_nvenc → RTP :410xx       │
│   ├─ ffmpeg  ── PCM stdin → libopus → RTP :410xx                              │
│   └─ werift  ── RTP → SRTP → DTLS → ICE (UDP 42000-42100)                     │
│                                                                               │
│  PCAnywhere.Helper.exe  (C#)                                                  │
│   ├─ SendInput (mouse, keyboard, Unicode text)                                │
│   ├─ clipboard, monitor geometry, session state                               │
│   └─ WASAPI loopback capture → s16le PCM on stdout                            │
│                                                                               │
└───────────────────────────────────────────────────────────────────────────────┘
                                    ▲ TLS + SRTP over Tailscale / LAN / any network
                                    ▼
┌──────────────────────── iPhone, Safari, standalone PWA ──────────────────────┐
│  React app: WebRTC receiver (H.264 + Opus) or WebCodecs fallback              │
│  Touch gestures → control WebSocket → SendInput                               │
└───────────────────────────────────────────────────────────────────────────────┘
```

## Why these components

**Desktop Duplication, not GDI.** `ddagrab` asks DXGI for the desktop texture on the GPU. Frames
never touch system memory when the encoder can take D3D11 surfaces directly, which is why a
2560×1440 stream holds 59 fps on this machine. GDI capture copies through the CPU and caps far
lower.

**NVENC, not CPU x264.** The GPU encodes H.264 at 60–120 fps with the `p1` + `ull` (ultra low
latency) preset. The host detects available encoders at startup, prefers `h264_nvenc`, and falls
back to H.264 through a different path if NVENC is unavailable. It reports the real encoder name in
`/api/stream/settings`.

**WebRTC, not Moonlight.** A browser cannot speak the GameStream/Moonlight protocol: it needs raw
UDP, custom encryption and a handshake browsers do not expose. WebRTC is the browser's own
low-latency, encrypted, congestion-controlled transport. werift implements WebRTC on the host side
with no native modules, so the host stays a single portable binary.

**A separate native helper.** Node cannot call `SendInput`, read the Windows clipboard or capture
WASAPI audio. A small C# program compiled at install time (or shipped prebuilt) does those four
things and nothing else. It runs as the logged-in user in the interactive session, which is exactly
where input injection and desktop capture must happen. Nothing is installed as a Session 0 service.

**RTP on loopback.** ffmpeg writes standard RTP to `127.0.0.1`. The host rewrites SSRC and payload
type to match the negotiated answer, then hands each packet to werift's sender, which wraps it in
SRTP. The browser sees a normal WebRTC video track.

**SPS/PPS in the answer.** NVENC emits SPS/PPS inside the first IDR. The host reads them from the
RTP stream, derives `profile-level-id` and puts both into `a=fmtp` `sprop-parameter-sets`, which is
what Safari needs to start decoding immediately.

**WebCodecs fallback.** Some networks block UDP entirely. If ICE fails within 9 seconds, the client
opens `/ws/stream`, the host depacketises H.264 into Annex-B access units, and the browser decodes
them with `VideoDecoder` into a canvas. Slower to recover from loss, but it works over plain HTTPS.

**Audio timeline.** WASAPI loopback delivers nothing when the PC is silent. The host feeds 20 ms of
silence into the Opus encoder whenever the capture buffer runs dry, so the audio RTP timeline never
drifts behind video.

## Request flow

1. `POST /api/pair/claim` with the one-time code → device token (`deviceId.secret`).
2. Every later request carries `Authorization: Bearer <token>`; the host compares a SHA-256 hash in
   constant time. WebSockets pass the token as a `Sec-WebSocket-Protocol` value, never in the URL.
3. `POST /api/stream/offer` starts the encoder if needed, waits for parameter sets, builds the
   WebRTC answer and returns it.
4. Control messages (`move`, `button`, `wheel`, `key`, `text`, `clipboard.*`) travel over
   `/ws/control` and end in `SendInput`.
5. `POST /api/stream/stop` closes the peer and frees the NVENC session.

## Adaptive bitrate

The client sends round-trip time and dropped-frame deltas every second. The host averages ten
samples and, at most every six seconds, steps the bitrate by ±20–30 %. Because NVENC cannot
reconfigure mid-stream, a step restarts the encoder, which costs roughly 300–600 ms. GOP is two
seconds, and a restart begins with an IDR, so the picture returns immediately.

## Concurrency

One encoder and one viewer session at a time by design: NVENC consumer cards allow a small number
of simultaneous encode sessions, and a single stream keeps latency predictable. A second viewer
replaces the first.

## Deployment topology

- The PWA is static. It is served from Vercel, or from the host itself if you prefer.
- The Vercel functions (`api/health`, `api/ice`, `api/version`) are informational: liveness, ICE
  server configuration from environment variables, and release metadata.
- Media, control, files and terminal traffic go **directly** from the phone to the host over TLS.
  Tailscale provides the encrypted route and NAT traversal. No PC ANYWHERE server sees your screen.
