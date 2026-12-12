import http from 'node:http'
import https from 'node:https'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFile } from 'node:child_process'
import { pipeline } from 'node:stream/promises'
import { WebSocketServer, WebSocket } from 'ws'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Auth } from './auth.js'
import { Helper } from './helper.js'
import { StreamPipeline, type Codec, type StreamOptions } from './stream.js'
import { WebRtcPeer } from './webrtc.js'
import { FileService } from './files.js'
import { AppService } from './apps.js'
import { TerminalSession } from './terminal.js'
import { consoleTargets, launchConsole, missingInstallHint } from './consoles.js'
import type { Config, Device } from './config.js'
import { saveConfig } from './config.js'
import type { Log } from './logger.js'
import { panelHtml } from './panel.js'
import { qrDataUrl, pairLink } from './qr.js'
import { snapshot } from './system.js'
import { captureScreen, type ScreenShot } from './screen.js'
import { emptyRecycleBin, fetchToPc, pcDevices, pcFacts, printFile, searchFiles, setBrightness, speak, topProcesses, writeNote, zipFolder } from './pc.js'
import { clamp, id, now } from './util.js'
import { enableTailscaleServe, lanAddresses, reachableAddresses, tailscaleServeEnabled, tailscaleStatus, type TailscaleState } from './network.js'
import { setStartup, startupState } from './startup.js'
import { addFirewallRule, listeningAddress, runChecks } from './checks.js'
import { ConnectionLog } from './connlog.js'
import { UpdateChecker } from './update.js'
import { Window } from './limits.js'
import { dataDir } from './config.js'

export type HostOptions = {
  cfg: Config
  auth: Auth
  helper: Helper
  stream: StreamPipeline
  files: FileService
  apps: AppService
  terminal: TerminalSession
  log: Log
  version: string
  tls: { key: string; cert: string } | null
  ffmpeg: string
  /** The host program on disk, which the start-at-login value must point at. */
  installPath: string
  /** 0.0.0.0 for every network card, or 127.0.0.1 for this PC only. */
  bindHost?: string
  /** self-signed, tailscale or files. The panel says which one is in use. */
  tlsSource?: string
}

type Ctx = {
  req: IncomingMessage
  res: ServerResponse
  url: URL
  params: Record<string, string>
  device: Device | null
  body: unknown
  isLocal: boolean
}

const MAX_JSON = 2 * 1024 * 1024

/** A rate limit from the environment, or its real value. The tests raise one to run many calls. */
function limitFrom(name: string, fallback: number): number {
  const value = Number(process.env[name])
  return Number.isFinite(value) && value > 0 ? value : fallback
}

function json(res: ServerResponse, status: number, data: unknown): void {
  const text = JSON.stringify(data)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(text),
  })
  res.end(text)
}

function text(res: ServerResponse, status: number, body: string, type = 'text/plain; charset=utf-8'): void {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' })
  res.end(body)
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > MAX_JSON) throw new Error('body too large')
    chunks.push(chunk as Buffer)
  }
  if (size === 0) return {}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

function isLoopback(req: IncomingMessage): boolean {
  const addr = req.socket.remoteAddress ?? ''
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1'
}

const VK: Record<string, number> = {
  Win: 0x5b, Meta: 0x5b, Ctrl: 0x11, Control: 0x11, Alt: 0x12, Shift: 0x10,
  Enter: 0x0d, Return: 0x0d, Escape: 0x1b, Esc: 0x1b, Tab: 0x09, Space: 0x20, Backspace: 0x08,
  Delete: 0x2e, Insert: 0x2d, Home: 0x24, End: 0x23, PageUp: 0x21, PageDown: 0x22,
  ArrowLeft: 0x25, ArrowUp: 0x26, ArrowRight: 0x27, ArrowDown: 0x28,
  F1: 0x70, F2: 0x71, F3: 0x72, F4: 0x73, F5: 0x74, F6: 0x75, F7: 0x76, F8: 0x77, F9: 0x78, F10: 0x79, F11: 0x7a, F12: 0x7b,
  PrintScreen: 0x2c, CapsLock: 0x14, NumLock: 0x90, ScrollLock: 0x91,
}

/** A phone sends a key name; the PC gets the real Windows virtual-key number. */
function virtualKey(name: string): number {
  const key = name.trim()
  if (VK[key]) return VK[key]
  if (/^[a-z]$/i.test(key)) return key.toUpperCase().charCodeAt(0)
  if (/^[0-9]$/.test(key)) return 0x30 + Number(key)
  const f = /^F([1-9]|1[0-2])$/i.exec(key)
  if (f) return 0x70 + Number(f[1]) - 1
  return 0
}

export class Host {
  readonly cfg: Config
  readonly auth: Auth
  readonly helper: Helper
  readonly stream: StreamPipeline
  readonly files: FileService
  readonly apps: AppService
  readonly terminal: TerminalSession
  private readonly log: Log
  private readonly version: string
  private readonly tls: { key: string; cert: string } | null
  private readonly ffmpeg: string
  private readonly installPath: string
  /** Who used the PC. It survives a restart. */
  private readonly connLog: ConnectionLog
  /** The newest release, read once a day. */
  private readonly updates: UpdateChecker
  /** 10 pairing tries a minute per address. */
  private readonly pairLimit = new Window(limitFrom('PCA_PAIR_LIMIT', 10), 60_000)
  /** 60 requests a minute per phone. The PC's own panel is not counted. */
  private readonly apiLimit = new Window(limitFrom('PCA_API_LIMIT', 60), 60_000)
  /** 5 picture starts a minute per phone. */
  private readonly streamLimit = new Window(limitFrom('PCA_STREAM_LIMIT', 5), 60_000)
  private securityCache: { at: number; value: unknown } | null = null
  private readonly tlsSource: string
  /** The address both servers listen on. */
  readonly bindHost: string

  private httpServer: http.Server | null = null
  private httpsServer: https.Server | null = null
  private wss: WebSocketServer | null = null
  private controlClients = new Set<WebSocket>()
  /** Which phone owns each open socket, so a block can cut that phone off at once. */
  private clientDevice = new Map<WebSocket, string>()
  private fallbackClients = new Set<WebSocket>()
  private peers = new Set<WebRtcPeer>()
  private tailscale: TailscaleState = { installed: false, running: false, dnsName: null, ips: [], hostName: null, online: false }
  private tailscaleAt = 0
  private serveEnabled = false
  private lastBitrateChange = 0
  /** After the phone picks a bitrate, the automatic change stays out of the way for five minutes. */
  private bitrateChosenAt = 0
  // One capture at a time for each display: two phones, or a slow PC, must never pile up
  // ffmpeg processes. Each display has its own entry, so a tap for another display never
  // gets the first display's picture.
  private screenJobs = new Map<number, Promise<ScreenShot>>()
  private rttSamples: number[] = []
  private dropSamples: number[] = []
  startedAt = now()
  private micPackets = 0
  private micBytes = 0
  /** Per kind, the last RTP sequence number and timestamp the phone got, to keep them continuous. */
  private rtpClock = {
    video: { started: false, sourceSequence: 0, sourceTime: 0, lastSequence: 0, lastTime: 0, sequenceOffset: 0, timeOffset: 0 },
    audio: { started: false, sourceSequence: 0, sourceTime: 0, lastSequence: 0, lastTime: 0, sequenceOffset: 0, timeOffset: 0 },
  }
  private stopCallback: (() => Promise<void>) | null = null

  constructor(opts: HostOptions) {
    this.cfg = opts.cfg
    this.auth = opts.auth
    this.helper = opts.helper
    this.stream = opts.stream
    this.files = opts.files
    this.apps = opts.apps
    this.terminal = opts.terminal
    this.log = opts.log
    this.version = opts.version
    this.tls = opts.tls
    this.ffmpeg = opts.ffmpeg
    this.installPath = opts.installPath
    this.bindHost = opts.bindHost === '127.0.0.1' ? '127.0.0.1' : '0.0.0.0'
    this.tlsSource = opts.tlsSource ?? (this.tls ? 'self-signed' : 'off')
    this.connLog = new ConnectionLog(path.join(dataDir(), 'connection-log.jsonl'))
    this.updates = new UpdateChecker(this.version)
    // On start and once a day after that. A failed check says so in the panel; it stops nothing.
    void this.updates.check()
    setInterval(() => void this.updates.check(), 24 * 60 * 60 * 1000).unref()

    this.stream.onVideoPacket = (packet) => {
      const payload = this.rewrite(packet, 'video')
      if (!payload) return
      for (const peer of this.peers) void peer.pushVideo(payload)
    }
    this.stream.onAudioPacket = (packet) => {
      const payload = this.rewrite(packet, 'audio')
      if (!payload) return
      for (const peer of this.peers) void peer.pushAudio(payload)
    }
    this.stream.onAccessUnit = (au) => {
      for (const client of this.fallbackClients) {
        if (client.readyState === WebSocket.OPEN) client.send(au)
      }
    }
  }

  private rewrite(packet: { payloadType: number; sequenceNumber: number; timestamp: number; ssrc: number; marker: boolean; payload: Buffer }, kind: 'video' | 'audio'): Buffer | null {
    const peer = this.peers.values().next().value as WebRtcPeer | undefined
    if (!peer) return null
    const ssrc = kind === 'video' ? peer.videoSsrc : 0
    // Build the RTP header ourselves so ssrc and payload type match the negotiated answer.
    const pt = kind === 'video' ? peer.videoPayloadType : (peer.audioPayloadType ?? 111)

    // A restarted encoder begins a new RTP clock. A browser that sees the sequence number or the
    // timestamp jump treats the new packets as old ones and the picture stalls, so every new clock
    // is moved to continue from the last packet the phone already has.
    const clock = this.rtpClock[kind]
    const sourceSequence = packet.sequenceNumber & 0xffff
    const sourceTime = packet.timestamp >>> 0
    if (!clock.started) {
      clock.started = true
    } else {
      const forward = (sourceSequence - clock.sourceSequence) & 0xffff
      // A signed difference, so a timestamp that goes backwards reads as negative.
      const timeDelta = (sourceTime - clock.sourceTime) | 0
      const jumped = forward === 0 || forward > 1000 || timeDelta < 0 || timeDelta > (kind === 'video' ? 180_000 : 96_000)
      if (jumped) {
        clock.sequenceOffset = (clock.lastSequence + 1 - sourceSequence) & 0xffff
        clock.timeOffset = (clock.lastTime + (kind === 'video' ? 3000 : 960) - sourceTime) >>> 0
      }
    }
    clock.sourceSequence = sourceSequence
    clock.sourceTime = sourceTime
    const sequence = (sourceSequence + clock.sequenceOffset) & 0xffff
    const stamp = (sourceTime + clock.timeOffset) >>> 0
    clock.lastSequence = sequence
    clock.lastTime = stamp

    const header = Buffer.alloc(12)
    header[0] = 0x80
    header[1] = (packet.marker ? 0x80 : 0) | (pt & 0x7f)
    header.writeUInt16BE(sequence, 2)
    header.writeUInt32BE(stamp, 4)
    header.writeUInt32BE((ssrc ?? packet.ssrc) >>> 0, 8)
    return Buffer.concat([header, packet.payload])
  }

  setStopCallback(cb: () => Promise<void>): void {
    this.stopCallback = cb
  }

  async start(): Promise<{ http: number; https: number }> {
    this.httpServer = http.createServer((req, res) => this.handle(req, res, false))
    this.httpsServer = this.tls ? https.createServer({ key: this.tls.key, cert: this.tls.cert }, (req, res) => this.handle(req, res, true)) : null

    this.wss = new WebSocketServer({ noServer: true })
    const upgrade = (server: http.Server) => {
      server.on('upgrade', (req: IncomingMessage, socket, head) => {
        const url = new URL(req.url ?? '/', 'https://local')
        const device = this.authenticateWs(req)
        if (!device) {
          socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n')
          socket.destroy()
          return
        }
        if (!this.cfg.access.enabled) {
          socket.write('HTTP/1.1 423 Locked\r\n\r\n')
          socket.destroy()
          return
        }
        if (!['/ws/control', '/ws/terminal', '/ws/stream'].includes(url.pathname)) {
          socket.write('HTTP/1.1 404 Not Found\r\n\r\n')
          socket.destroy()
          return
        }
        this.wss?.handleUpgrade(req, socket, head, (ws) => {
          ws.send(JSON.stringify({ t: 'auth', ok: true, device: device.name }))
          if (url.pathname === '/ws/control') this.attachControl(ws, device, req)
          if (url.pathname === '/ws/terminal') this.attachTerminal(ws, device)
          if (url.pathname === '/ws/stream') void this.attachFallback(ws, device, url)
        })
      })
    }
    upgrade(this.httpServer)
    if (this.httpsServer) upgrade(this.httpsServer)

    // Every network card by default, so a phone on the same Wi-Fi can reach the PC. `--local-only`
    // keeps both ports on this PC.
    await new Promise<void>((resolve) => this.httpServer?.listen(this.cfg.httpPort, this.bindHost, () => resolve()))
    if (this.httpsServer) {
      await new Promise<void>((resolve) => this.httpsServer?.listen(this.cfg.httpsPort, this.bindHost, () => resolve()))
    }
    return { http: this.cfg.httpPort, https: this.tls ? this.cfg.httpsPort : 0 }
  }

  async stop(): Promise<void> {
    for (const ws of [...this.controlClients, ...this.fallbackClients]) {
      try {
        ws.close()
      } catch {
        /* ignore */
      }
    }
    this.controlClients.clear()
    this.fallbackClients.clear()
    for (const peer of this.peers) await peer.close()
    this.peers.clear()
    await this.stream.stop()
    this.terminal.dispose()
    this.wss?.close()
    await new Promise<void>((resolve) => (this.httpServer ? this.httpServer.close(() => resolve()) : resolve()))
    await new Promise<void>((resolve) => (this.httpsServer ? this.httpsServer.close(() => resolve()) : resolve()))
  }

  get eventLoopOk(): boolean {
    return Boolean(this.httpServer?.listening)
  }

  async refreshTailscale(force = false): Promise<TailscaleState> {
    if (!force && now() - this.tailscaleAt < 30_000) return this.tailscale
    this.tailscale = await tailscaleStatus()
    this.serveEnabled = this.tailscale.running ? await tailscaleServeEnabled() : false
    this.tailscaleAt = now()
    return this.tailscale
  }

  async addresses(): Promise<Array<{ url: string; kind: string; trusted: boolean }>> {
    const ts = await this.refreshTailscale()
    return reachableAddresses({
      httpsPort: this.cfg.httpsPort,
      tailscale: ts,
      tunnelUrl: this.cfg.tls.cloudflareUrl,
      tailscaleServe: this.serveEnabled || Boolean(this.cfg.tls.tailscaleServe),
    })
  }

  private authenticate(req: IncomingMessage): { device: Device | null; expired: boolean } {
    const header = req.headers.authorization
    const token = header?.startsWith('Bearer ')
      ? header.slice(7)
      : (new URL(req.url ?? '/', 'https://x').searchParams.get('token') ?? null)
    // A supplied token must always be valid. Never fall back to the local bypass.
    if (token) return this.auth.verifyDetailed(token)
    if (isLoopback(req)) {
      // The PC's own panel acts as a local device; it never leaves loopback.
      return { device: { id: 'local', name: 'This PC', secretHash: '', createdAt: now(), lastSeen: now(), lastIp: '127.0.0.1', platform: 'windows' }, expired: false }
    }
    return { device: null, expired: false }
  }

  private authenticateWs(req: IncomingMessage): Device | null {
    const proto = String(req.headers['sec-websocket-protocol'] ?? '')
    const parts = proto.split(',').map((p) => p.trim())
    const token = parts[1] ?? new URL(req.url ?? '/', 'https://x').searchParams.get('token')
    return this.auth.verifyDetailed(token ?? null).device
  }

  private cors(req: IncomingMessage, res: ServerResponse): void {
    res.setHeader('access-control-allow-origin', req.headers.origin ?? '*')
    res.setHeader('access-control-allow-headers', 'authorization,content-type,x-filename,x-pca-confirm')
    res.setHeader('access-control-allow-methods', 'GET,POST,PATCH,DELETE,OPTIONS')
    res.setHeader('access-control-max-age', '86400')
    res.setHeader('vary', 'origin')
  }

  private async handle(req: IncomingMessage, res: ServerResponse, secure: boolean): Promise<void> {
    const url = new URL(req.url ?? '/', `${secure ? 'https' : 'http'}://${req.headers.host ?? 'localhost'}`)
    this.cors(req, res)
    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      res.end()
      return
    }
    const isLocal = isLoopback(req)

    // Plain HTTP is fine for the local panel and, by design, for a LAN device once TLS fails.
    if (!secure && !isLocal && url.pathname !== '/api/pair/claim' && !url.pathname.startsWith('/api/')) {
      res.writeHead(301, { location: `https://${req.headers.host?.split(':')[0]}:${this.cfg.httpsPort}${url.pathname}` })
      res.end()
      return
    }

    try {
      await this.route(req, res, url, isLocal)
    } catch (err) {
      const message = (err as Error).message || 'server error'
      this.log.warn(`${req.method} ${url.pathname} failed: ${message}`)
      if (!res.headersSent) json(res, 400, { error: message })
      else res.end()
    }
  }

  private async route(req: IncomingMessage, res: ServerResponse, url: URL, isLocal: boolean): Promise<void> {
    const method = req.method ?? 'GET'
    const segments = url.pathname.split('/').filter(Boolean)
    // A file upload is raw bytes: reading it as JSON would eat the body before the handler sees it.
    const type = String(req.headers['content-type'] ?? '').toLowerCase()
    const raw = type.startsWith('application/octet-stream') || type.startsWith('multipart/') || type.startsWith('image/')
    const body = (method === 'POST' || method === 'PATCH') && !raw ? await readJson(req).catch(() => ({})) : {}
    const auth = this.authenticate(req)
    const device = auth.device

    const needAuth = (): Device => {
      if (!device) {
        // The phone must tell the owner what to do: an old token needs a new pair, nothing else.
        if (auth.expired) {
          json(res, 401, { error: 'Pair again. The 30-day token for this phone ended.', code: 'pair-again' })
        } else {
          json(res, 401, { error: 'unauthorized' })
        }
        throw new Error('unauthorized')
      }
      return device
    }

    // ---- public ----
    if (url.pathname === '/' || url.pathname === '/pc') {
      if (!isLocal && !device) {
        text(res, 200, 'PC ANYWHERE host is running. Open the viewer URL from your phone.')
        return
      }
      text(res, 200, panelHtml(this.cfg.hostName, this.version), 'text/html; charset=utf-8')
      return
    }
    if (url.pathname === '/health') {
      const body = JSON.stringify({ ok: true, version: this.version, uptime: Math.round((now() - this.startedAt) / 1000) })
      res.writeHead(200, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'access-control-allow-origin': req.headers.origin ?? '*',
        'content-length': Buffer.byteLength(body),
      })
      res.end(body)
      return
    }
    if (url.pathname === '/api/info' && method === 'GET') {
      const urls = await this.addresses()
      json(res, 200, {
        product: 'PC ANYWHERE',
        version: this.version,
        hostName: this.cfg.hostName,
        online: true,
        viewerUrl: this.cfg.viewerUrl,
        devices: this.auth.devices().length,
        access: { enabled: this.cfg.access.enabled },
        pairing: { active: this.auth.pairingActive(), expiresAt: this.cfg.pairing?.expiresAt ?? 0 },
        streamRunning: this.stream.running,
        stream: this.stream.stats(),
        // The phone microphone: what really arrived on the host, not what the phone says it sent.
        mic: { packets: this.micPackets, bytes: this.micBytes },
        urls: urls.map((u) => u.url),
        tls: { mode: this.cfg.tls.mode, trusted: urls.some((u) => u.trusted), serve: this.serveEnabled },
        local: isLocal,
      })
      return
    }
    // Switched off: no new pairing, and every other route below refuses. The switch itself
    // stays open, so the phone that turned access off can turn it back on.
    if (!this.cfg.access.enabled && url.pathname !== '/api/access') {
      json(res, 423, { error: 'remote access is switched off on the PC', access: { enabled: false } })
      return
    }
    if (url.pathname === '/api/pair/claim' && method === 'POST') {
      const address = req.socket.remoteAddress ?? 'unknown'
      if (this.tooMany(res, this.pairLimit, address, 'Too many pairing tries from this address.')) return
      const payload = body as { code?: string; deviceName?: string; platform?: string }
      const result = this.auth.claim({
        code: String(payload.code ?? ''),
        deviceName: String(payload.deviceName ?? 'iPhone'),
        platform: String(payload.platform ?? 'unknown'),
        ip: req.socket.remoteAddress ?? '',
      })
      if (!result.ok) {
        json(res, 401, { error: result.reason })
        return
      }
      this.connLog.add('phone paired', String(payload.deviceName ?? 'iPhone'), String(payload.platform ?? 'unknown'))
      json(res, 200, {
        deviceId: result.device.id,
        token: result.token,
        hostName: this.cfg.hostName,
        version: this.version,
        stream: this.cfg.stream,
      })
      return
    }

    // ---- everything below needs a device ----
    const authed = needAuth()
    if (authed.id !== 'local' && this.tooMany(res, this.apiLimit, authed.id, 'This phone is sending too many requests.')) return

    if (url.pathname === '/api/access') {
      if (method === 'GET') {
        json(res, 200, { enabled: this.cfg.access.enabled })
        return
      }
      if (method === 'POST') {
        const p = body as { enabled?: boolean }
        if (typeof p.enabled !== 'boolean') throw new Error('enabled must be true or false')
        const enabled = await this.setAccess(p.enabled, authed)
        json(res, 200, { enabled })
        return
      }
    }
    if (url.pathname === '/api/pair/new' && method === 'POST') {
      const pairing = this.auth.newPairingCode()
      const urls = await this.addresses()
      const primary = this.cfg.tls.publicUrl ?? urls[0]?.url ?? `https://127.0.0.1:${this.cfg.httpsPort}`
      json(res, 200, { ...pairing, link: pairLink(this.cfg.viewerUrl, primary, pairing.code) })
      return
    }
    if (url.pathname === '/api/pair/link' && method === 'GET') {
      // The one address to give the phone, and why it is that one. Tailscale first, because it
      // works away from home. The home network is the fallback. This PC only is the last resort.
      if (!this.auth.pairingActive()) this.auth.newPairingCode()
      const pairing = this.auth.pairingInfo()
      await this.refreshTailscale(false)
      const ts = this.tailscale
      const httpsPort = this.cfg.httpsPort
      const lan = lanAddresses().find((address) => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address)) ?? null
      const tailscaleUp = Boolean(ts.running && (ts.dnsName || ts.ips.length > 0))
      const setAddress = this.cfg.tls.publicUrl
      const address = setAddress
        ? setAddress
        : tailscaleUp
          ? ts.dnsName
            ? `https://${ts.dnsName}:${httpsPort}`
            : `https://${ts.ips[0]}:${httpsPort}`
          : lan
            ? `http://${lan}:${this.cfg.httpPort}`
            : `http://127.0.0.1:${this.cfg.httpPort}`
      const kind = setAddress ? 'set' : tailscaleUp ? 'tailscale' : lan ? 'lan' : 'loopback'
      const reason = setAddress
        ? 'You set this address by hand, so the host uses it and nothing else.'
        : tailscaleUp
          ? 'Tailscale is up, so this address works on any network, including mobile data.'
          : lan
            ? 'Tailscale is not up, so this address works only on the same Wi-Fi as this PC.'
            : 'This PC has no network address, so only this PC can open the link.'
      const link = pairLink(this.cfg.viewerUrl, address, pairing.code ?? '')
      json(res, 200, { kind, reason, address, code: pairing.code, link, dataUrl: await qrDataUrl(link), expiresAt: pairing.expiresAt })
      return
    }
    if (url.pathname === '/api/pair/qr' && method === 'GET') {
      if (!this.auth.pairingActive()) this.auth.newPairingCode()
      const pairing = this.auth.pairingInfo()
      const urls = await this.addresses()
      const primary = this.cfg.tls.publicUrl ?? urls[0]?.url ?? `https://127.0.0.1:${this.cfg.httpsPort}`
      const link = pairLink(this.cfg.viewerUrl, primary, pairing.code ?? '')
      json(res, 200, { dataUrl: await qrDataUrl(link), link, code: pairing.code, expiresAt: pairing.expiresAt, hostUrl: primary })
      return
    }
    if (url.pathname === '/api/system' && method === 'GET') {
      json(res, 200, await snapshot(this.helper))
      return
    }
    if (url.pathname === '/api/screen' && method === 'GET') {
      // Every phone that asks for the same display while a picture is in progress gets that
      // same picture. The ffmpeg process count stays at one per display, however many taps
      // arrive. A tap for a different display starts its own capture, so the answer always
      // shows the display that was asked for.
      const monitors = await this.helper.monitors()
      const index = clamp(Number(url.searchParams.get('monitor') ?? 0), 0, Math.max(0, monitors.length - 1))
      let job = this.screenJobs.get(index)
      if (!job) {
        const started = captureScreen(this.ffmpeg, monitors[index]).finally(() => {
          if (this.screenJobs.get(index) === started) this.screenJobs.delete(index)
        })
        this.screenJobs.set(index, started)
        job = started
      }
      json(res, 200, await job)
      return
    }
    if (url.pathname === '/api/clipboard') {
      if (method === 'GET') {
        const result = await this.helper.call('clipboard.get')
        json(res, 200, { text: String(result.text ?? '') })
        return
      }
      if (method === 'POST') {
        const p = body as { text?: string }
        const text = String(p.text ?? '')
        if (text.length > 200_000) throw new Error('text is too long for the clipboard')
        await this.helper.call('clipboard.set', { text })
        this.auth.audit({ event: 'clipboard.set', deviceId: authed.id, deviceName: authed.name, detail: `${text.length} characters` })
        json(res, 200, { ok: true, length: text.length })
        return
      }
    }
    // The phone sends a photo or a file, and it lands in Downloads/PC ANYWHERE on this PC.
    if (url.pathname === '/api/send' && method === 'POST') {
      const asked = url.searchParams.get('name') ?? 'from-iphone'
      const name = path.basename(asked).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').slice(0, 180) || 'from-iphone'
      const folder = path.join(os.homedir(), 'Downloads', 'PC ANYWHERE')
      fs.mkdirSync(folder, { recursive: true })
      const destination = path.join(folder, name)
      const out = fs.createWriteStream(destination)
      let bytes = 0
      req.on('data', (chunk: Buffer) => (bytes += chunk.length))
      await pipeline(req, out)
      if (bytes === 0) {
        await fs.promises.rm(destination, { force: true })
        throw new Error('the file was empty')
      }
      this.auth.audit({ event: 'send.to.pc', deviceId: authed.id, deviceName: authed.name, detail: `${name} (${bytes} bytes)` })
      this.connLog.add('file sent', authed.name, `${name} (${bytes} bytes) from the phone to the PC`)
      json(res, 200, { path: destination, folder, bytes })
      return
    }

    // Open a web link or a file on the PC. This uses no shell, so the target cannot become a command.
    if (url.pathname === '/api/open' && method === 'POST') {
      const target = String((body as { target?: string }).target ?? '').trim()
      if (!target) throw new Error('a web link or a file on this PC is needed')
      let toOpen: string
      if (/^https?:\/\//i.test(target)) {
        if (target.length > 2000) throw new Error('that link is too long')
        toOpen = target
      } else {
        if (/^[a-z][a-z0-9+.-]*:/i.test(target)) throw new Error('only http and https links, or a file on this PC, can be opened')
        const local = this.files.resolve(target)
        if (!fs.existsSync(local)) throw new Error('that file is not on this PC')
        toOpen = local
      }
      await new Promise<void>((resolve, reject) => {
        execFile('rundll32.exe', ['url.dll,FileProtocolHandler', toOpen], { windowsHide: true, timeout: 8000 }, (err) =>
          err ? reject(new Error(`the PC could not open it: ${err.message.slice(0, 160)}`)) : resolve(),
        )
      })
      this.auth.audit({ event: 'open', deviceId: authed.id, deviceName: authed.name, detail: toOpen.slice(0, 160) })
      json(res, 200, { ok: true, opened: toOpen })
      return
    }

    // Volume and media keys on the PC, for when the phone is the remote. Real key presses, no fake state.
    if (url.pathname === '/api/media' && method === 'POST') {
      const key = String((body as { key?: string }).key ?? '')
      const allowed = ['playpause', 'next', 'prev', 'stop', 'mute', 'volup', 'voldown']
      if (!allowed.includes(key)) throw new Error('unknown media key')
      await this.helper.call('media', { key })
      this.auth.audit({ event: `media.${key}`, deviceId: authed.id, deviceName: authed.name })
      json(res, 200, { ok: true, key })
      return
    }

    // ---- PC tools ----
    if (url.pathname === '/api/pc' && method === 'GET') {
      json(res, 200, await pcFacts())
      return
    }
    if (url.pathname === '/api/pc/devices' && method === 'GET') {
      json(res, 200, await pcDevices())
      return
    }
    if (url.pathname === '/api/pc/processes' && method === 'GET') {
      json(res, 200, { processes: await topProcesses() })
      return
    }
    if (url.pathname === '/api/pc/search' && method === 'GET') {
      json(res, 200, { entries: await searchFiles(url.searchParams.get('q') ?? '') })
      return
    }
    if (url.pathname === '/api/pc/note' && method === 'POST') {
      const p = body as { name?: string; text?: string }
      const result = await writeNote(String(p.name ?? 'note'), String(p.text ?? ''))
      this.auth.audit({ event: 'pc.note', deviceId: authed.id, deviceName: authed.name, detail: result.path.slice(-80) })
      json(res, 200, result)
      return
    }
    if (url.pathname === '/api/pc/zip' && method === 'POST') {
      const p = body as { path?: string }
      const result = await zipFolder(this.files, String(p.path ?? ''))
      this.auth.audit({ event: 'pc.zip', deviceId: authed.id, deviceName: authed.name, detail: result.zip.slice(-80) })
      json(res, 200, result)
      return
    }
    if (url.pathname === '/api/pc/print' && method === 'POST') {
      const p = body as { path?: string }
      const result = await printFile(this.files, String(p.path ?? ''))
      this.auth.audit({ event: 'pc.print', deviceId: authed.id, deviceName: authed.name, detail: result.path.slice(-80) })
      json(res, 200, result)
      return
    }
    if (url.pathname === '/api/pc/fetch' && method === 'POST') {
      const p = body as { url?: string }
      const result = await fetchToPc(String(p.url ?? ''))
      this.auth.audit({ event: 'pc.fetch', deviceId: authed.id, deviceName: authed.name, detail: `${result.path.slice(-60)} (${result.bytes} bytes)` })
      json(res, 200, result)
      return
    }
    if (url.pathname === '/api/pc/speak' && method === 'POST') {
      const p = body as { text?: string }
      json(res, 200, await speak(String(p.text ?? '')))
      return
    }
    if (url.pathname === '/api/pc/message' && method === 'POST') {
      const text = String((body as { text?: string }).text ?? '').trim()
      if (!text) throw new Error('type a message for the PC')
      if (text.length > 500) throw new Error('keep the message under 500 characters')
      await this.helper.call('message', { text })
      json(res, 200, { ok: true, length: text.length })
      return
    }
    if (url.pathname === '/api/pc/brightness' && method === 'POST') {
      const p = body as { level?: number }
      json(res, 200, await setBrightness(Number(p.level)))
      return
    }
    if (url.pathname === '/api/pc/recycle' && method === 'POST') {
      const p = body as { confirm?: boolean }
      if (!p.confirm) throw new Error('confirmation required')
      const result = await emptyRecycleBin()
      this.auth.audit({ event: 'pc.recycle', deviceId: authed.id, deviceName: authed.name })
      json(res, 200, result)
      return
    }
    // A picture from the phone becomes the wallpaper of the PC.
    if (url.pathname === '/api/pc/wallpaper' && method === 'POST') {
      const folder = path.join(os.homedir(), 'Pictures', 'PC ANYWHERE')
      fs.mkdirSync(folder, { recursive: true })
      const target = path.join(folder, `wallpaper-${Date.now()}.jpg`)
      await pipeline(req, fs.createWriteStream(target))
      const stat = await fs.promises.stat(target).catch(() => null)
      if (!stat || stat.size === 0) {
        await fs.promises.rm(target, { force: true })
        throw new Error('the picture was empty')
      }
      const result = await this.helper.call('wallpaper', { path: target })
      this.auth.audit({ event: 'pc.wallpaper', deviceId: authed.id, deviceName: authed.name, detail: `${stat.size} bytes` })
      json(res, 200, { ok: result.ok === true, path: target, bytes: stat.size })
      return
    }
    // One tap on the picture is one real click on the PC screen.
    if (url.pathname === '/api/pc/click' && method === 'POST') {
      const p = body as { x?: number; y?: number; button?: string; double?: boolean; monitor?: number }
      const monitors = await this.helper.monitors()
      const index = clamp(Number(p.monitor ?? this.cfg.stream.monitor ?? 0), 0, Math.max(0, monitors.length - 1))
      const area = monitors[index] ?? { x: 0, y: 0, width: 1920, height: 1080 }
      const nx = clamp(Number(p.x ?? -1), 0, 1)
      const ny = clamp(Number(p.y ?? -1), 0, 1)
      if (!Number.isFinite(Number(p.x)) || !Number.isFinite(Number(p.y))) throw new Error('a point on the picture is needed')
      const button = p.button === 'right' ? 'right' : 'left'
      await this.helper.call('clickpx', {
        x: Math.round(area.x + nx * Math.max(0, area.width - 1)),
        y: Math.round(area.y + ny * Math.max(0, area.height - 1)),
        button,
        action: p.double ? 'double' : 'click',
      })
      json(res, 200, { ok: true, button })
      return
    }
    // Keyboard shortcuts: one key name, or a combo such as Ctrl+S.
    if (url.pathname === '/api/pc/key' && method === 'POST') {
      const p = body as { key?: string; keys?: string[] }
      const names = Array.isArray(p.keys) && p.keys.length ? p.keys.map(String) : [String(p.key ?? '')]
      const keys = names.map(virtualKey)
      if (keys.length === 0 || keys.some((vk) => vk <= 0)) throw new Error('unknown key')
      for (const vk of keys) await this.helper.call('key', { vk, down: true })
      for (const vk of [...keys].reverse()) await this.helper.call('key', { vk, down: false })
      json(res, 200, { ok: true, keys: names })
      return
    }
    if (url.pathname === '/api/pc/type' && method === 'POST') {
      const text = String((body as { text?: string }).text ?? '')
      if (!text) throw new Error('type some text first')
      if (text.length > 4000) throw new Error('keep typed text under 4000 characters')
      await this.helper.call('text', { text }, 20_000)
      json(res, 200, { ok: true, length: text.length })
      return
    }
    if (url.pathname === '/api/pc/scroll' && method === 'POST') {
      const delta = clamp(Number((body as { delta?: number }).delta ?? 0), -1200, 1200)
      if (!delta) throw new Error('a scroll amount is needed')
      await this.helper.call('wheel', { delta: Math.round(delta) })
      json(res, 200, { ok: true, delta: Math.round(delta) })
      return
    }
    if (url.pathname === '/api/pc/monitor-off' && method === 'POST') {
      await this.helper.call('monitorOff')
      json(res, 200, { ok: true })
      return
    }
    if (url.pathname === '/api/apps/focus' && method === 'POST') {
      const pid = Number((body as { pid?: number }).pid ?? 0)
      if (!pid) throw new Error('pid required')
      const result = await this.helper.call('focus', { pid })
      json(res, 200, { ok: result.ok === true })
      return
    }

    // The newest files in the folders a person uses, so the phone does not walk folders.
    if (url.pathname === '/api/fs/recent' && method === 'GET') {
      const limit = clamp(Number(url.searchParams.get('limit') ?? 12), 1, 50)
      json(res, 200, { entries: await this.files.recent(limit) })
      return
    }

    if (url.pathname === '/api/net' && method === 'GET') {
      json(res, 200, {
        tailscale: await this.refreshTailscale(true),
        urls: await this.addresses(),
        serve: this.serveEnabled,
      })
      return
    }
    if (url.pathname === '/api/net/tailscale-serve' && method === 'POST') {
      const result = await enableTailscaleServe(this.cfg.httpPort)
      this.cfg.tls.tailscaleServe = result.ok
      this.cfg.tls.trusted = result.ok
      saveConfig(this.cfg)
      this.tailscaleAt = 0
      this.auth.audit({ event: 'net.tailscaleServe', deviceId: authed.id, detail: result.detail })
      json(res, 200, { ...result, urls: await this.addresses() })
      return
    }
    if (url.pathname === '/api/setup/check' && method === 'POST') {
      const report = await runChecks(this.cfg, this.bindHost)
      this.auth.audit({ event: 'setup.check', deviceId: authed.id, detail: `${report.passed} of ${report.total} passed` })
      json(res, 200, report)
      return
    }
    if (url.pathname === '/api/setup/firewall' && method === 'POST') {
      const result = await addFirewallRule(this.cfg)
      this.auth.audit({ event: 'setup.firewall', deviceId: authed.id, detail: result.ok ? 'rule added' : 'rule was not added' })
      json(res, 200, result)
      return
    }
    if (url.pathname === '/api/startup' && method === 'GET') {
      json(res, 200, await startupState())
      return
    }
    if (url.pathname === '/api/startup' && method === 'POST') {
      const enabled = Boolean((body as { enabled?: boolean }).enabled)
      const state = await setStartup(enabled, this.installPath)
      this.cfg.autoStart = state.enabled
      saveConfig(this.cfg)
      this.auth.audit({ event: 'host.startup', deviceId: authed.id, detail: enabled ? 'on' : 'off' })
      json(res, 200, state)
      return
    }
    if (url.pathname === '/api/devices' && method === 'GET') {
      json(res, 200, { devices: this.auth.devices(), current: authed.id })
      return
    }
    if (segments[0] === 'api' && segments[1] === 'devices' && segments[2] && method === 'DELETE') {
      const name = this.auth.devices().find((device) => device.id === segments[2])?.name ?? segments[2]
      const revoked = this.auth.revoke(segments[2])
      if (revoked) {
        this.cutDevice(segments[2])
        this.connLog.add('phone blocked', name, 'blocked from the PC panel')
      }
      json(res, 200, { revoked })
      return
    }
    if (url.pathname === '/api/security' && method === 'GET') {
      json(res, 200, await this.security())
      return
    }
    if (url.pathname === '/api/update' && method === 'GET') {
      json(res, 200, this.updates.last)
      return
    }
    if (url.pathname === '/api/update/check' && method === 'POST') {
      json(res, 200, await this.updates.check(true))
      return
    }
    if (url.pathname === '/api/log' && method === 'GET') {
      json(res, 200, { lines: this.connLog.text(), entries: this.connLog.list() })
      return
    }
    if (url.pathname === '/api/log/export' && method === 'POST') {
      const result = this.connLog.exportTo(path.dirname(this.installPath))
      json(res, 200, result)
      return
    }
    if (url.pathname === '/api/log/clear' && method === 'POST') {
      this.connLog.clear()
      json(res, 200, { ok: true })
      return
    }
    if (url.pathname === '/api/devices/revoke-all' && method === 'POST') {
      const blocked = this.auth.revokeAll()
      for (const id of blocked) this.cutDevice(id)
      // Every viewer was a phone, so the picture has no one left to watch it.
      const wasRunning = this.stream.running
      for (const peer of this.peers) await peer.close()
      this.peers.clear()
      await this.stream.stop()
      if (wasRunning) this.connLog.add('stream stopped', authed.name, 'every phone was blocked')
      if (blocked.length) this.connLog.add('phone blocked', `${blocked.length} phones`, 'every phone was blocked from the PC panel')
      this.securityCache = null
      json(res, 200, { ok: true, revoked: blocked.length })
      return
    }
    if (url.pathname === '/api/audit' && method === 'GET') {
      json(res, 200, { entries: this.auth.recentAudit(120) })
      return
    }
    if (url.pathname === '/api/config' && method === 'GET') {
      const { devices: _d, ...safe } = this.cfg
      json(res, 200, safe)
      return
    }
    if (url.pathname === '/api/config' && method === 'PATCH') {
      const patch = body as Partial<Config>
      if (patch.stream) this.cfg.stream = { ...this.cfg.stream, ...patch.stream }
      if (patch.security) this.cfg.security = { ...this.cfg.security, ...patch.security }
      if (patch.tls) this.cfg.tls = { ...this.cfg.tls, ...patch.tls }
      if (typeof patch.viewerUrl === 'string') this.cfg.viewerUrl = patch.viewerUrl
      if (typeof patch.autoStart === 'boolean') this.cfg.autoStart = patch.autoStart
      saveConfig(this.cfg)
      json(res, 200, { ok: true, stream: this.cfg.stream })
      return
    }
    if (url.pathname === '/api/stream/start' && method === 'POST') {
      if (this.tooMany(res, this.streamLimit, authed.id, 'The picture was started too often.')) return
      await this.startPipeline(body as Partial<StreamOptions>)
      json(res, 200, this.stream.stats())
      return
    }
    if (url.pathname === '/api/stream/offer' && method === 'POST') {
      const payload = body as { sdp?: string; codec?: Codec; fps?: number; bitrate?: number; monitor?: number; fit?: boolean; audio?: boolean }
      if (!payload.sdp) throw new Error('sdp required')
      if (this.tooMany(res, this.streamLimit, authed.id, 'The picture was started too often.')) return
      await this.startPipeline(
        {
          codec: payload.codec,
          fps: payload.fps,
          bitrateMbps: payload.bitrate,
          monitor: payload.monitor,
          fit: payload.fit,
          audio: payload.audio,
        },
        authed.name,
      )
      const params = await this.stream.waitForParamSets(3000)
      const peer = new WebRtcPeer(this.log, this.iceServers())
      // The phone microphone comes back on the same peer connection and is counted here.
      peer.onMicPacket = (size) => {
        this.micPackets += 1
        this.micBytes += size
      }
      const answer = await peer.answer(payload.sdp, params, this.cfg.stream.audio)
      this.peers.add(peer)
      json(res, 200, { sdp: answer.sdp, videoPayloadType: answer.videoPayloadType, settings: this.stream.options, stats: this.stream.stats() })
      return
    }
    if (url.pathname === '/api/stream/stop' && method === 'POST') {
      const wasRunning = this.stream.running
      for (const peer of this.peers) await peer.close()
      this.peers.clear()
      await this.stream.stop()
      if (wasRunning) this.connLog.add('stream stopped', authed.name, 'the phone closed the picture')
      json(res, 200, { ok: true })
      return
    }
    if (url.pathname === '/api/stream/tune' && method === 'POST') {
      // A quality change from the phone: the encoder starts again with the new size, rate and
      // bitrate, and the peer connection stays open, so the picture comes back by itself.
      const payload = body as { height?: number; fps?: number; bitrateMbps?: number }
      // A chosen bitrate must stay, or the automatic change would undo it seconds later.
      if (payload.bitrateMbps !== undefined) this.bitrateChosenAt = now()
      await this.startPipeline(
        {
          height: payload.height === undefined ? undefined : clamp(Number(payload.height), 0, 4320),
          fps: payload.fps,
          bitrateMbps: payload.bitrateMbps,
        },
        authed.name,
      )
      this.log.info('quality change applied', {
        height: this.stream.options.height || 'native',
        fps: this.stream.options.fps,
        bitrateMbps: this.stream.options.bitrateMbps,
      })
      json(res, 200, { settings: this.stream.options, stats: this.stream.stats() })
      return
    }
    if (url.pathname === '/api/stream/restart' && method === 'POST') {
      if (this.tooMany(res, this.streamLimit, authed.id, 'The picture was started too often.')) return
      await this.startPipeline({})
      json(res, 200, this.stream.stats())
      return
    }
    if (url.pathname === '/api/stream/settings' && method === 'GET') {
      json(res, 200, { settings: this.stream.options, stats: this.stream.stats() })
      return
    }

    // ---- files ----
    // One folder for the phone: the one it already sends files to. A typed path opens another
    // folder, as long as it is on an allowed drive.
    if (url.pathname === '/api/fs/panel' && method === 'GET') {
      const target = url.searchParams.get('path') || this.phoneFolder()
      fs.mkdirSync(target, { recursive: true })
      const listing = await this.files.list(target)
      json(res, 200, { folder: listing.path, entries: listing.entries })
      return
    }
    // A picture copied on the phone becomes a PNG in that same folder.
    if (url.pathname === '/api/fs/clipboard-image' && method === 'POST') {
      const payload = body as { data?: string; folder?: string }
      const raw = String(payload.data ?? '').replace(/^data:image\/png;base64,/, '')
      const image = Buffer.from(raw, 'base64')
      if (image.length < 8 || image[0] !== 0x89 || image[1] !== 0x50 || image[2] !== 0x4e || image[3] !== 0x47) {
        throw new Error('that is not a PNG picture')
      }
      if (image.length > 20 * 1024 * 1024) throw new Error('the picture is bigger than 20 MB')
      const folder = payload.folder ? this.files.resolve(payload.folder) : this.phoneFolder()
      fs.mkdirSync(folder, { recursive: true })
      const stamp = new Date().toISOString().replace(/[:]/g, '-').slice(0, 19)
      let name = `phone-image-${stamp}.png`
      let destination = path.join(folder, name)
      for (let copy = 2; fs.existsSync(destination); copy += 1) {
        name = `phone-image-${stamp}-${copy}.png`
        destination = path.join(folder, name)
      }
      fs.writeFileSync(destination, image)
      this.auth.audit({ event: 'fs.clipboardImage', deviceId: authed.id, detail: `${name} ${image.length} bytes` })
      json(res, 200, { name, path: destination, bytes: image.length, folder })
      return
    }
    if (url.pathname === '/api/fs/list' && method === 'GET') {
      const target = url.searchParams.get('path') || this.files.allowedRoots[0]
      json(res, 200, await this.files.list(target))
      return
    }
    if (url.pathname === '/api/fs/stat' && method === 'GET') {
      json(res, 200, await this.files.stat(url.searchParams.get('path') ?? ''))
      return
    }
    if (url.pathname === '/api/fs/mkdir' && method === 'POST') {
      const p = body as { path?: string }
      json(res, 200, await this.files.mkdir(String(p.path ?? '')))
      return
    }
    if (url.pathname === '/api/fs/rename' && method === 'POST') {
      const p = body as { from?: string; to?: string }
      json(res, 200, await this.files.rename(String(p.from ?? ''), String(p.to ?? '')))
      return
    }
    if (url.pathname === '/api/fs/move' && method === 'POST') {
      const p = body as { from?: string; toDir?: string }
      json(res, 200, await this.files.move(String(p.from ?? ''), String(p.toDir ?? '')))
      return
    }
    if (url.pathname === '/api/fs/copy' && method === 'POST') {
      const p = body as { from?: string; toDir?: string }
      json(res, 200, await this.files.copy(String(p.from ?? ''), String(p.toDir ?? '')))
      return
    }
    if (url.pathname === '/api/fs/delete' && method === 'POST') {
      const p = body as { paths?: string[]; confirm?: boolean }
      if (this.cfg.security.requireConfirmation && !p.confirm) throw new Error('confirmation required')
      const result = await this.files.remove(p.paths ?? [])
      this.auth.audit({ event: 'fs.delete', deviceId: authed.id, deviceName: authed.name, detail: `${result.removed.length} item(s)` })
      json(res, 200, result)
      return
    }
    if (url.pathname === '/api/fs/unzip' && method === 'POST') {
      const p = body as { path?: string; destination?: string | null }
      json(res, 200, await this.files.unzip(String(p.path ?? ''), p.destination ?? null))
      return
    }
    if (url.pathname === '/api/fs/download' && method === 'GET') {
      const target = url.searchParams.get('path') ?? ''
      const { stream, size } = this.files.createReadStream(target)
      const range = req.headers.range
      res.setHeader('accept-ranges', 'bytes')
      res.setHeader('content-type', 'application/octet-stream')
      res.setHeader('content-disposition', `attachment; filename="${path.basename(target).replace(/"/g, '')}"`)
      if (range) {
        const match = range.match(/bytes=(\d*)-(\d*)/)
        const start = match && match[1] ? Number(match[1]) : 0
        const end = match && match[2] ? Number(match[2]) : size - 1
        res.writeHead(206, { 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 })
        stream.pipe(res)
        return
      }
      res.writeHead(200, { 'content-length': size })
      await pipeline(stream, res)
      this.connLog.add('file received', authed.name, `${path.basename(target)} (${size} bytes) from the PC to the phone`)
      return
    }
    if (url.pathname === '/api/fs/upload' && method === 'POST') {
      const dir = url.searchParams.get('path') ?? ''
      const name = String(req.headers['x-filename'] ?? 'upload.bin').replace(/[\\/:*?"<>|]/g, '_')
      const destination = path.join(this.files.resolve(dir), name)
      const out = fs.createWriteStream(destination)
      let bytes = 0
      req.on('data', (chunk: Buffer) => (bytes += chunk.length))
      await pipeline(req, out)
      this.auth.audit({ event: 'fs.upload', deviceId: authed.id, deviceName: authed.name, detail: `${name} (${bytes} bytes)` })
      json(res, 200, { path: destination, bytes })
      return
    }

    // ---- apps ----
    if (url.pathname === '/api/apps' && method === 'GET') {
      json(res, 200, { apps: await this.apps.installed(url.searchParams.get('force') === '1') })
      return
    }
    if (url.pathname === '/api/apps/running' && method === 'GET') {
      json(res, 200, { apps: await this.apps.running() })
      return
    }
    if (url.pathname === '/api/apps/search' && method === 'GET') {
      text(res, 200, await this.apps.wingetSearch(url.searchParams.get('q') ?? ''))
      return
    }
    if (url.pathname === '/api/apps/launch' && method === 'POST') {
      const p = body as { path?: string; args?: string; elevated?: boolean }
      if (!p.path) throw new Error('path required')
      const result = await this.apps.launch(p.path, p.args ?? '', Boolean(p.elevated))
      this.auth.audit({ event: 'app.launch', deviceId: authed.id, deviceName: authed.name, detail: p.path })
      json(res, 200, result)
      return
    }
    if (url.pathname === '/api/apps/close' && method === 'POST') {
      const p = body as { pid?: number; name?: string }
      if (p.pid) await this.apps.close(Number(p.pid))
      else if (p.name) await this.apps.closeName(String(p.name))
      else throw new Error('pid or name required')
      json(res, 200, { ok: true })
      return
    }
    if (url.pathname === '/api/apps/install' && method === 'POST') {
      const p = body as { id?: string }
      if (!p.id) throw new Error('package id required')
      json(res, 200, this.apps.install('install', p.id))
      return
    }
    if (url.pathname === '/api/apps/uninstall' && method === 'POST') {
      const p = body as { id?: string; confirm?: boolean }
      if (!p.id) throw new Error('package id required')
      if (!p.confirm) throw new Error('confirmation required')
      json(res, 200, this.apps.install('uninstall', p.id))
      return
    }
    if (url.pathname === '/api/apps/uninstall-local' && method === 'POST') {
      const p = body as { uninstall?: string; confirm?: boolean }
      if (!p.confirm) throw new Error('confirmation required')
      const result = await this.apps.uninstallLocal(String(p.uninstall ?? ''))
      this.auth.audit({ event: 'app.uninstall', deviceId: authed.id, deviceName: authed.name, detail: String(p.uninstall ?? '').slice(0, 120) })
      json(res, 200, result)
      return
    }
    if (segments[0] === 'api' && segments[1] === 'jobs' && segments[2]) {
      if (segments[3] === 'cancel' && method === 'POST') {
        json(res, 200, { cancelled: this.apps.cancelJob(segments[2]) })
        return
      }
      if (method === 'GET') {
        const job = this.apps.job(segments[2])
        if (!job) json(res, 404, { error: 'job not found' })
        else json(res, 200, job)
        return
      }
    }

    // ---- consoles ----
    if (url.pathname === '/api/consoles' && method === 'GET') {
      const list = consoleTargets().map((t) => ({ ...t, hint: t.available ? null : missingInstallHint(t.id) }))
      json(res, 200, { targets: list })
      return
    }
    if (segments[0] === 'api' && segments[1] === 'consoles' && segments[2] && segments[3] === 'start' && method === 'POST') {
      const target = consoleTargets().find((t) => t.id === segments[2])
      if (!target) throw new Error('unknown target')
      const result = await launchConsole(target, this.apps)
      this.auth.audit({ event: 'console.start', deviceId: authed.id, deviceName: authed.name, detail: target.id })
      json(res, 200, result)
      return
    }

    // ---- terminal ----
    if (url.pathname === '/api/term/run' && method === 'POST') {
      const p = body as { command?: string; shell?: 'powershell' | 'cmd' | 'pwsh' }
      if (!p.command) throw new Error('command required')
      this.auth.audit({ event: 'term.run', deviceId: authed.id, deviceName: authed.name, detail: p.command.slice(0, 160) })
      json(res, 200, await this.terminal.run(p.command, p.shell ?? 'powershell'))
      return
    }
    if (url.pathname === '/api/term/cancel' && method === 'POST') {
      this.terminal.cancel()
      json(res, 200, { ok: true })
      return
    }
    if (url.pathname === '/api/term/elevated' && method === 'POST') {
      const p = body as { command?: string; confirm?: boolean }
      if (!p.command) throw new Error('command required')
      if (!p.confirm) throw new Error('confirmation required: this shows a UAC prompt on the PC')
      this.auth.audit({ event: 'term.elevated', deviceId: authed.id, deviceName: authed.name, detail: p.command.slice(0, 160) })
      json(res, 200, await this.terminal.runElevated(p.command))
      return
    }

    // ---- power ----
    if (url.pathname === '/api/power' && method === 'POST') {
      const p = body as { action?: string; confirm?: boolean; delaySeconds?: number }
      if (!p.confirm) throw new Error('confirmation required')
      json(res, 200, await this.power(p.action ?? '', Number(p.delaySeconds ?? 5)))
      return
    }

    json(res, 404, { error: 'not found' })
  }

  private iceServers(): Array<{ urls: string; username?: string; credential?: string }> {
    const servers: Array<{ urls: string; username?: string; credential?: string }> = this.cfg.network.stun.map((urls) => ({ urls }))
    if (this.cfg.network.turn) servers.push(this.cfg.network.turn)
    return servers
  }

  /** Answers 429 with the wait line when a caller is over its window. */
  private tooMany(res: ServerResponse, window: Window, key: string, what: string): boolean {
    const answer = window.take(key)
    if (answer.allowed) return false
    res.setHeader('retry-after', String(answer.waitSeconds))
    json(res, 429, {
      error: `${what} Wait ${answer.waitSeconds} second(s), then try again.`,
      retryAfter: answer.waitSeconds,
    })
    return true
  }

  /** The four lines of the panel card. Each one is measured now, not guessed. */
  private async security(): Promise<unknown> {
    if (this.securityCache && now() - this.securityCache.at < 15_000) return this.securityCache.value
    const listen = await listeningAddress(this.cfg.httpPort).catch(() => null)
    const address = listen?.address ?? null
    const lan = Boolean(address && !['127.0.0.1', '::1', '[::1]'].includes(address))
    const pairing = this.auth.pairingInfo()
    const value = {
      tls: { on: Boolean(this.tls), source: this.tlsSource, httpsPort: this.cfg.httpsPort },
      phones: this.auth.devices().length,
      pairing: { active: pairing.active, expiresAt: pairing.expiresAt },
      reachable: {
        lan,
        address,
        detail: lan
          ? `Windows listens on ${address}:${this.cfg.httpPort}`
          : `Windows listens on ${address ?? 'nothing'}:${this.cfg.httpPort} only, so another machine cannot connect`,
      },
    }
    this.securityCache = { at: now(), value }
    return value
  }

  /** The folder the phone sends files to, and the one it takes files from. */
  private phoneFolder(): string {
    return path.join(os.homedir(), 'Downloads', 'PC ANYWHERE')
  }

  private async startPipeline(patch: Partial<StreamOptions>, phone = ''): Promise<void> {
    const monitors = await this.helper.monitors()
    const index = clamp(Number(patch.monitor ?? this.cfg.stream.monitor), 0, Math.max(0, monitors.length - 1))
    const monitor = monitors[index]
    const options: Partial<StreamOptions> = {
      codec: patch.codec ?? this.cfg.stream.codec,
      fps: patch.fps ?? this.cfg.stream.fps,
      bitrateMbps: patch.bitrateMbps ?? this.cfg.stream.bitrateMbps,
      monitor: index,
      monitorWidth: monitor?.width ?? 2560,
      monitorHeight: monitor?.height ?? 1440,
      fit: patch.fit ?? this.cfg.stream.fit === 'fit',
      height: patch.height ?? this.cfg.stream.height ?? 0,
      audio: patch.audio ?? this.cfg.stream.audio,
      aspect: { w: 2778, h: 1284 },
    }
    if (this.stream.running) {
      const same =
        this.stream.options.codec === options.codec &&
        this.stream.options.fps === options.fps &&
        this.stream.options.bitrateMbps === options.bitrateMbps &&
        this.stream.options.monitor === options.monitor &&
        this.stream.options.fit === options.fit &&
        this.stream.options.height === options.height &&
        this.stream.options.audio === options.audio
      if (same) return
    }
    const wasRunning = this.stream.running
    await this.stream.start(options)
    if (!wasRunning) {
      const height = this.stream.options.height
      this.connLog.add(
        'stream started',
        phone || 'unknown phone',
        `${height ? `${height}p` : 'native'} at ${this.stream.options.fps} fps, ${this.stream.options.bitrateMbps} Mbps`,
      )
    }
    this.cfg.stream.codec = this.stream.options.codec
    this.cfg.stream.fps = this.stream.options.fps
    this.cfg.stream.bitrateMbps = this.stream.options.bitrateMbps
    this.cfg.stream.monitor = this.stream.options.monitor
    this.cfg.stream.height = this.stream.options.height
    this.cfg.stream.audio = this.stream.options.audio
    saveConfig(this.cfg)
  }

  /** The on/off switch for remote access. Off stops the stream and closes every viewer. */
  private async setAccess(enabled: boolean, device: Device): Promise<boolean> {
    this.cfg.access.enabled = enabled
    saveConfig(this.cfg)
    this.auth.audit({ event: enabled ? 'access.on' : 'access.off', deviceId: device.id, deviceName: device.name })
    if (!enabled) {
      for (const ws of [...this.controlClients, ...this.fallbackClients]) {
        try {
          ws.close()
        } catch {
          /* ignore */
        }
      }
      this.controlClients.clear()
      this.fallbackClients.clear()
      for (const peer of this.peers) await peer.close()
      this.peers.clear()
      await this.stream.stop()
    }
    this.log.info(`remote access ${enabled ? 'on' : 'off'} (${device.name})`)
    return this.cfg.access.enabled
  }

  private async power(action: string, delaySeconds = 5): Promise<{ ok: boolean }> {
    const { execFile } = await import('node:child_process')
    const run = (file: string, args: string[]) =>
      new Promise<void>((resolve) => execFile(file, args, { windowsHide: true, timeout: 8000 }, () => resolve()))
    const delay = String(clamp(Math.round(delaySeconds), 0, 7200))
    if (action === 'lock') await run('rundll32.exe', ['user32.dll,LockWorkStation'])
    else if (action === 'sleep') await run('rundll32.exe', ['powrprof.dll,SetSuspendState', '0,1,0'])
    else if (action === 'hibernate') await run('shutdown.exe', ['/h'])
    else if (action === 'logoff') await run('shutdown.exe', ['/l'])
    else if (action === 'cancel') await run('shutdown.exe', ['/a'])
    else if (action === 'screenoff') await this.helper.call('monitorOff')
    else if (action === 'restart') await run('shutdown.exe', ['/r', '/t', delay])
    else if (action === 'shutdown') await run('shutdown.exe', ['/s', '/t', delay])
    else throw new Error('unknown power action')
    this.auth.audit({ event: 'power.' + action })
    return { ok: true }
  }

  // ---- websockets ----

  /**
   * Block one phone now, not at its next request: its sockets close with code 4003 so the phone can
   * say "Blocked by the PC", every peer connection closes, and the encoder stops.
   */
  private cutDevice(deviceId: string): void {
    for (const [socket, id] of this.clientDevice) {
      if (id !== deviceId) continue
      try {
        socket.close(4003, 'blocked')
      } catch {
        /* already gone */
      }
      this.clientDevice.delete(socket)
    }
    for (const peer of this.peers) void peer.close()
    this.peers.clear()
    void this.stream.stop()
    this.auth.audit({ event: 'device.blocked', deviceId })
  }

  private attachControl(ws: WebSocket, device: Device, req: IncomingMessage): void {
    this.controlClients.add(ws)
    this.clientDevice.set(ws, device.id)
    this.auth.touch(device, req.socket.remoteAddress ?? '')
    ws.send(JSON.stringify({ t: 'hello', host: this.cfg.hostName, stream: this.stream.stats(), device: device.name }))

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>
      try {
        msg = JSON.parse(raw.toString())
      } catch {
        return
      }
      void this.onControlMessage(ws, msg)
    })
    ws.on('close', () => {
      this.controlClients.delete(ws)
      this.clientDevice.delete(ws)
      if (this.controlClients.size === 0 && this.fallbackClients.size === 0) {
        // No viewer left: close the peer and free the encoder after a short grace period.
        setTimeout(async () => {
          if (this.controlClients.size > 0 || this.fallbackClients.size > 0) return
          for (const peer of this.peers) await peer.close()
          this.peers.clear()
        }, 15_000)
      }
    })
  }

  private async onControlMessage(ws: WebSocket, msg: Record<string, unknown>): Promise<void> {
    const t = String(msg.t ?? '')
    try {
      switch (t) {
        case 'move': {
          const x = Number(msg.x)
          const y = Number(msg.y)
          if (Number.isFinite(x) && Number.isFinite(y)) await this.helper.call('move', { x: clamp(x, 0, 1), y: clamp(y, 0, 1) })
          break
        }
        case 'moveRel':
          await this.helper.call('moveRel', { dx: Number(msg.dx) || 0, dy: Number(msg.dy) || 0 })
          break
        case 'button':
          await this.helper.call('button', { button: String(msg.button ?? 'left'), action: String(msg.action ?? 'click') })
          break
        case 'wheel':
          await this.helper.call('wheel', { delta: clamp(Number(msg.delta) || 0, -2400, 2400) })
          break
        case 'hwheel':
          await this.helper.call('hwheel', { delta: clamp(Number(msg.delta) || 0, -2400, 2400) })
          break
        case 'key': {
          const vk = Number(msg.vk) || VK[String(msg.key ?? '')] || 0
          if (vk > 0) await this.helper.call('key', { vk, down: Boolean(msg.down), extended: Boolean(msg.extended) })
          break
        }
        case 'combo': {
          const keys = Array.isArray(msg.keys) ? (msg.keys as unknown[]).map((k) => VK[String(k)] ?? Number(k)) : []
          const valid = keys.filter((k) => Number.isFinite(k) && k > 0)
          for (const vk of valid) await this.helper.call('key', { vk, down: true })
          for (const vk of [...valid].reverse()) await this.helper.call('key', { vk, down: false })
          break
        }
        case 'text':
          await this.helper.call('text', { text: String(msg.text ?? '') })
          break
        case 'clipboard.get': {
          const result = await this.helper.call('clipboard.get')
          ws.send(JSON.stringify({ t: 'clipboard', text: result.text ?? '' }))
          break
        }
        case 'clipboard.set':
          await this.helper.call('clipboard.set', { text: String(msg.text ?? '') })
          ws.send(JSON.stringify({ t: 'clipboard.ok' }))
          break
        case 'stats': {
          const rtt = Number(msg.rtt)
          const dropped = Number(msg.dropped)
          if (Number.isFinite(rtt)) this.rttSamples.push(rtt)
          if (Number.isFinite(dropped)) this.dropSamples.push(dropped)
          if (this.rttSamples.length > 10) this.rttSamples.shift()
          if (this.dropSamples.length > 10) this.dropSamples.shift()
          ws.send(JSON.stringify({ t: 'stats', stream: this.stream.stats(), clients: this.controlClients.size }))
          await this.adaptBitrate()
          break
        }
        case 'keyframe':
          this.stream.requestKeyframe()
          break
        case 'ping':
          ws.send(JSON.stringify({ t: 'pong', ts: msg.ts }))
          break
        default:
          break
      }
    } catch (err) {
      ws.send(JSON.stringify({ t: 'error', message: (err as Error).message }))
    }
  }

  /** Coarse but honest adaptive bitrate: step down on loss, step up when clean. */
  private async adaptBitrate(): Promise<void> {
    if (now() - this.bitrateChosenAt < 5 * 60_000) return
    if (now() - this.lastBitrateChange < 6000) return
    if (this.dropSamples.length < 4) return
    const avgDrop = this.dropSamples.reduce((a, b) => a + b, 0) / this.dropSamples.length
    const avgRtt = this.rttSamples.length ? this.rttSamples.reduce((a, b) => a + b, 0) / this.rttSamples.length : 0
    const current = this.stream.options.bitrateMbps
    let next = current
    if (avgDrop > 3) next = Math.max(4, Math.round(current * 0.7))
    else if (avgDrop < 0.5 && avgRtt < 80 && current < 80) next = Math.min(80, Math.round(current * 1.2))
    if (next !== current) {
      this.lastBitrateChange = now()
      this.dropSamples = []
      this.log.info(`adaptive bitrate ${current} -> ${next} Mbps (drop ${avgDrop.toFixed(1)}%, rtt ${avgRtt.toFixed(0)}ms)`)
      await this.stream.setBitrate(next)
    }
  }

  private attachTerminal(ws: WebSocket, _device: Device): void {
    this.clientDevice.set(ws, _device.id)
    ws.on('close', () => this.clientDevice.delete(ws))
    ws.on('message', async (raw) => {
      let msg: Record<string, unknown>
      try {
        msg = JSON.parse(raw.toString())
      } catch {
        return
      }
      if (msg.t === 'run') {
        try {
          const result = await this.terminal.run(String(msg.command ?? ''), (msg.shell as 'powershell') ?? 'powershell')
          ws.send(JSON.stringify({ t: 'result', ...result }))
        } catch (err) {
          ws.send(JSON.stringify({ t: 'result', exitCode: -1, output: (err as Error).message, cancelled: false, durationMs: 0 }))
        }
      } else if (msg.t === 'cancel') {
        this.terminal.cancel()
      } else if (msg.t === 'elevated') {
        if (msg.confirm !== true) {
          ws.send(JSON.stringify({ t: 'error', message: 'confirmation required' }))
          return
        }
        try {
          const result = await this.terminal.runElevated(String(msg.command ?? ''))
          ws.send(JSON.stringify({ t: 'elevated', ...result }))
        } catch (err) {
          ws.send(JSON.stringify({ t: 'error', message: (err as Error).message }))
        }
      }
    })
  }

  /** WebSocket transport for browsers that cannot do WebRTC: H.264 Annex B + WebCodecs. */
  private async attachFallback(ws: WebSocket, _device: Device, url: URL): Promise<void> {
    const codec = (url.searchParams.get('codec') ?? 'h264') as Codec
    const fps = Number(url.searchParams.get('fps') ?? 60)
    const bitrate = Number(url.searchParams.get('bitrate') ?? 24)
    if (codec !== 'h264') {
      ws.send(JSON.stringify({ t: 'error', message: 'compatibility mode supports H.264 only' }))
      ws.close()
      return
    }
    this.fallbackClients.add(ws)
    this.clientDevice.set(ws, _device.id)
    await this.startPipeline({ codec: 'h264', fps, bitrateMbps: bitrate })
    const params = await this.stream.waitForParamSets(3000)
    ws.send(
      JSON.stringify({
        t: 'config',
        codec: 'h264',
        codecString: `avc1.${params?.profileLevelId ?? '42e01f'}`,
        width: this.stream.options.monitorWidth,
        height: this.stream.options.monitorHeight,
        fps: this.stream.options.fps,
      }),
    )
    ws.on('close', () => {
      this.fallbackClients.delete(ws)
      this.clientDevice.delete(ws)
    })
  }
}
