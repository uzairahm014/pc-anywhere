// End-to-end tests against a real host process on this Windows machine.
// Run: npm test   (needs ffmpeg with NVENC and the compiled native helper)
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import https from 'node:https'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const hostRoot = path.resolve(here, '..')
const HTTP_PORT = 18788
const HTTPS_PORT = 18789
const BASE = `http://127.0.0.1:${HTTP_PORT}`
let child
let dataDir
let token = ''
let pairingCode = ''
const logs = []

function request(method, pathName, { body, token: tok, base = BASE, insecure = false } = {}) {
  const url = new URL(pathName, base)
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body))
  const lib = url.protocol === 'https:' ? https : http
  return new Promise((resolve, reject) => {
    const req = lib.request(
      {
        method,
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        headers: {
          ...(payload ? { 'content-type': 'application/json', 'content-length': payload.length } : {}),
          ...(tok ? { authorization: `Bearer ${tok}` } : {}),
        },
        rejectUnauthorized: !insecure,
      },
      (res) => {
        const chunks = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8')
          let json
          try {
            json = JSON.parse(text)
          } catch {
            json = null
          }
          resolve({ status: res.statusCode, json, text })
        })
      },
    )
    req.on('error', reject)
    if (payload) req.write(payload)
    req.end()
  })
}

async function waitForHost(timeoutMs = 30_000) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await request('GET', '/health')
      if (res.status === 200 && res.json?.ok) return
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 300))
  }
  throw new Error('host did not start:\n' + logs.join('').slice(-3000))
}

before(async () => {
  dataDir = mkdtempSync(path.join(os.tmpdir(), 'pca-test-'))
  child = spawn(process.execPath, ['dist/index.js', '--headless'], {
    cwd: hostRoot,
    env: {
      ...process.env,
      PCA_DATA_DIR: dataDir,
      PCA_TELEMETRY: 'off',
      PCA_HTTP_PORT: String(HTTP_PORT),
      PCA_HTTPS_PORT: String(HTTPS_PORT),
      PCA_LOG_LEVEL: 'info',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stdout.on('data', (d) => logs.push(d.toString()))
  child.stderr.on('data', (d) => logs.push(d.toString()))
  await waitForHost()
})

after(async () => {
  try {
    await request('POST', '/api/stream/stop', { token })
  } catch {
    /* host may already be gone */
  }
  if (child?.pid) {
    // Windows: kill the host and any ffmpeg it started.
    spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true })
  }
  await new Promise((r) => setTimeout(r, 800))
  if (dataDir) rmSync(dataDir, { recursive: true, force: true })
})

test('health and info are public and honest', async () => {
  const health = await request('GET', '/health')
  assert.equal(health.status, 200)
  assert.equal(health.json.ok, true)

  const info = await request('GET', '/api/info')
  assert.equal(info.status, 200)
  assert.equal(info.json.product, 'PC ANYWHERE')
  assert.equal(info.json.online, true)
  assert.ok(Array.isArray(info.json.urls) && info.json.urls.length > 0)
})

test('HTTPS serves the same API with a certificate', async () => {
  const res = await request('GET', '/api/info', { base: `https://127.0.0.1:${HTTPS_PORT}`, insecure: true })
  assert.equal(res.status, 200)
  assert.equal(res.json.product, 'PC ANYWHERE')
})

test('pairing rejects a wrong code and accepts the right one once', async () => {
  const qr = await request('GET', '/api/pair/qr')
  assert.equal(qr.status, 200)
  pairingCode = qr.json.code
  assert.match(pairingCode, /^[A-Z0-9]{4}-[A-Z0-9]{4}$/)

  const wrong = await request('POST', '/api/pair/claim', {
    body: { code: 'ZZZZ-ZZZZ', deviceName: 'Test iPhone', platform: 'ios' },
  })
  assert.equal(wrong.status, 401)

  const good = await request('POST', '/api/pair/claim', {
    body: { code: pairingCode, deviceName: 'Test iPhone', platform: 'ios' },
  })
  assert.equal(good.status, 200)
  assert.match(good.json.token, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/)
  token = good.json.token

  const reuse = await request('POST', '/api/pair/claim', {
    body: { code: pairingCode, deviceName: 'Second iPhone', platform: 'ios' },
  })
  assert.equal(reuse.status, 401, 'a pairing code must be single use')
})

test('authenticated endpoints require the device token', async () => {
  const unauth = await request('GET', '/api/system')
  // Loopback is treated as the PC panel, so test from a token-shaped bad value instead.
  const bad = await request('GET', '/api/system', { token: 'deadbeef.not-a-secret' })
  assert.ok(unauth.status === 200 ? bad.status === 401 : unauth.status === 401)
  const ok = await request('GET', '/api/system', { token })
  assert.equal(ok.status, 200)
  assert.ok(ok.json.host.cpu.model.length > 0)
  assert.ok(Array.isArray(ok.json.monitors))
  assert.ok(ok.json.monitors.length >= 1, 'at least one monitor must be visible')
})

test('file manager creates, lists, renames and deletes for real', async () => {
  const base = path.join(dataDir, 'files-test')
  const mk = await request('POST', '/api/fs/mkdir', { token, body: { path: base } })
  assert.equal(mk.status, 200)

  const listing = await request('GET', `/api/fs/list?path=${encodeURIComponent(base)}`, { token })
  assert.equal(listing.status, 200)
  assert.ok(Array.isArray(listing.json.entries))

  const renamed = await request('POST', '/api/fs/rename', {
    token,
    body: { from: base, to: path.join(dataDir, 'files-renamed') },
  })
  assert.equal(renamed.status, 200)

  const noConfirm = await request('POST', '/api/fs/delete', {
    token,
    body: { paths: [path.join(dataDir, 'files-renamed')] },
  })
  assert.equal(noConfirm.status, 400, 'delete must need explicit confirmation')

  const removed = await request('POST', '/api/fs/delete', {
    token,
    body: { paths: [path.join(dataDir, 'files-renamed')], confirm: true },
  })
  assert.equal(removed.status, 200)
  assert.equal(removed.json.removed.length, 1)
})

test('terminal runs a real PowerShell command', async () => {
  const res = await request('POST', '/api/term/run', {
    token,
    body: { command: 'Write-Output "pca-terminal-ok"; $env:COMPUTERNAME', shell: 'powershell' },
  })
  assert.equal(res.status, 200)
  assert.equal(res.json.exitCode, 0)
  assert.match(res.json.output, /pca-terminal-ok/)
})

test('installed application list comes from the real registry', async () => {
  const res = await request('GET', '/api/apps', { token })
  assert.equal(res.status, 200)
  assert.ok(res.json.apps.length > 20, `expected many installed apps, got ${res.json.apps.length}`)
  assert.ok(res.json.apps.every((a) => typeof a.name === 'string' && a.name.length > 0))
})

test('console targets report real availability instead of fake buttons', async () => {
  const res = await request('GET', '/api/consoles', { token })
  assert.equal(res.status, 200)
  const ids = res.json.targets.map((t) => t.id)
  for (const id of ['ps5', 'xbox', 'nintendo', 'steam']) assert.ok(ids.includes(id))
  const xbox = res.json.targets.find((t) => t.id === 'xbox')
  assert.equal(xbox.available, true)
})

test('NVENC pipeline produces RTP packets and parameter sets', async () => {
  const start = await request('POST', '/api/stream/start', { token, body: { fps: 60, bitrate: 20 } })
  assert.equal(start.status, 200)
  await new Promise((r) => setTimeout(r, 3500))
  const settings = await request('GET', '/api/stream/settings', { token })
  assert.equal(settings.status, 200)
  const stats = settings.json.stats
  assert.equal(stats.running, true, 'encoder must be running')
  assert.equal(stats.encoder, 'h264_nvenc', 'must use the NVIDIA encoder')
  assert.ok(stats.videoPackets > 20, `expected video packets, got ${stats.videoPackets}`)
  assert.equal(stats.paramSets, true, 'SPS/PPS must be captured for the browser')
})

test('WebRTC answer connects and delivers media to a browser-like peer', async () => {
  const { RTCPeerConnection, MediaStreamTrack, RTCRtpCodecParameters } = await import('werift')
  // Offer H.264 the way Safari does, so the host has a codec it can encode.
  const pc = new RTCPeerConnection({
    iceUseIpv6: false,
    codecs: {
      video: [
        new RTCRtpCodecParameters({
          mimeType: 'video/H264',
          clockRate: 90000,
          payloadType: 102,
          parameters: 'packetization-mode=1;profile-level-id=42e01f;level-asymmetry-allowed=1',
          rtcpFeedback: [{ type: 'nack' }, { type: 'nack', parameter: 'pli' }, { type: 'goog-remb' }],
        }),
      ],
      audio: [new RTCRtpCodecParameters({ mimeType: 'audio/opus', clockRate: 48000, channels: 2, payloadType: 111 })],
    },
  })
  const track = new MediaStreamTrack({ kind: 'video' })
  let packets = 0
  const transceiver = pc.addTransceiver(track, { direction: 'recvonly' })

  const offer = await pc.createOffer()
  await pc.setLocalDescription(offer)
  if (pc.iceGatheringState !== 'complete') {
    await new Promise((resolve) => {
      const timeout = setTimeout(resolve, 4000)
      pc.iceGatheringStateChange.subscribe((state) => {
        if (state === 'complete') {
          clearTimeout(timeout)
          resolve()
        }
      })
    })
  }

  const answer = await request('POST', '/api/stream/offer', {
    token,
    body: { sdp: pc.localDescription.sdp, fps: 60, bitrate: 20 },
  })
  assert.equal(answer.status, 200, answer.text)
  assert.ok(answer.json.sdp.includes('a=fmtp:'), 'answer must carry H.264 parameters')

  await pc.setRemoteDescription({ type: 'answer', sdp: answer.json.sdp })
  // werift attaches the inbound RTP stream to the receiver track during SRD,
  // so subscribe after the answer is applied.
  transceiver.receiver.track.onReceiveRtp.subscribe(() => {
    packets += 1
  })
  await new Promise((resolve) => {
    const timeout = setTimeout(resolve, 9000)
    pc.connectionStateChange.subscribe((state) => {
      if (state === 'connected') {
        clearTimeout(timeout)
        setTimeout(resolve, 2500)
      }
    })
  })
  await pc.close()
  assert.ok(packets > 10, `expected media packets over WebRTC, got ${packets}`)
})

test('remote access switches off and on again from a paired device', async () => {
  const off = await request('POST', '/api/access', { token, body: { enabled: false } })
  assert.equal(off.status, 200, off.text)
  assert.equal(off.json.enabled, false)

  const blocked = await request('GET', '/api/system', { token })
  assert.equal(blocked.status, 423, 'a data route must refuse while access is off')

  const streamBlocked = await request('POST', '/api/stream/offer', { token, body: { sdp: 'v=0' } })
  assert.equal(streamBlocked.status, 423, 'a stream request must refuse while access is off')

  const state = await request('GET', '/api/access', { token })
  assert.equal(state.json.enabled, false, 'the switch itself answers while access is off')

  const back = await request('POST', '/api/access', { token, body: { enabled: true } })
  assert.equal(back.json.enabled, true)

  const works = await request('GET', '/api/system', { token })
  assert.equal(works.status, 200, works.text)
})
