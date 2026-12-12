// End-to-end tests against a real host process on this Windows machine.
// Run: npm test   (needs ffmpeg with NVENC and the compiled native helper)
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { X509Certificate } from 'node:crypto'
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
          resolve({ status: res.statusCode, json, text, headers: res.headers })
        })
      },
    )
    req.on('error', reject)
    if (payload) req.write(payload)
    req.end()
  })
}

function sendRaw(method, pathName, { body, token: tok, contentType = 'application/octet-stream', headers = {} } = {}) {
  const url = new URL(pathName, BASE)
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        method,
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        headers: {
          'content-type': contentType,
          'content-length': body.length,
          ...headers,
          ...(tok ? { authorization: `Bearer ${tok}` } : {}),
        },
      },
      (res) => {
        const chunks = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () => {
          const buffer = Buffer.concat(chunks)
          const text = buffer.toString('utf8')
          let json = null
          try {
            json = JSON.parse(text)
          } catch {
            json = null
          }
          resolve({ status: res.statusCode, json, text, buffer })
        })
      },
    )
    req.on('error', reject)
    req.end(body)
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
      // The suite sends more than 60 calls a minute on purpose. Each limit is proved below on
      // its own host, with its real value.
      PCA_API_LIMIT: '10000',
      PCA_STREAM_LIMIT: '100',
      PCA_PAIR_LIMIT: '100',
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
  assert.match(pairingCode, /^[0-9]{6}$/)

  const wrong = await request('POST', '/api/pair/claim', {
    body: { code: '000000', deviceName: 'Test iPhone', platform: 'ios' },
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

test('screen picture is a real JPEG of this desktop', async () => {
  const res = await request('GET', '/api/screen?monitor=0', { token })
  assert.equal(res.status, 200, res.text)
  assert.match(res.json.image, /^data:image\/jpeg;base64,/)
  assert.equal(res.json.width, 1600, 'the picture is scaled to 1600 px wide for a phone')
  assert.ok(res.json.height > 200, `expected a picture with height, got ${res.json.height}`)
  assert.ok(res.json.bytes > 5000, `expected a real picture, got ${res.json.bytes} bytes`)
  assert.ok(res.json.at > 0)
  const jpeg = Buffer.from(res.json.image.split(',')[1], 'base64')
  assert.equal(jpeg.length, res.json.bytes, 'the declared size must match the bytes sent')
  assert.equal(jpeg[0], 0xff)
  assert.equal(jpeg[1], 0xd8, 'the picture must start like a JPEG')
  assert.equal(jpeg[jpeg.length - 2], 0xff)
  assert.equal(jpeg[jpeg.length - 1], 0xd9, 'the picture must end like a JPEG')
})

test('clipboard sends text to the PC, reads it back and puts the old text back', async () => {
  const original = await request('GET', '/api/clipboard', { token })
  assert.equal(original.status, 200, original.text)
  assert.equal(typeof original.json.text, 'string')

  const text = `pca clipboard round trip ${Date.now()}`
  const sent = await request('POST', '/api/clipboard', { token, body: { text } })
  assert.equal(sent.status, 200, sent.text)
  assert.equal(sent.json.length, text.length)

  const read = await request('GET', '/api/clipboard', { token })
  assert.equal(read.json.text, text, 'the PC clipboard must hold the text we sent')

  const tooLong = await request('POST', '/api/clipboard', { token, body: { text: 'x'.repeat(200_001) } })
  assert.equal(tooLong.status, 400, 'a huge clipboard write must be refused')

  // Leave the PC clipboard as it was found.
  const restore = await request('POST', '/api/clipboard', { token, body: { text: original.json.text } })
  assert.equal(restore.status, 200, restore.text)
})

test('a file upload from the phone keeps every byte', async () => {
  const dir = path.join(dataDir, 'upload-test')
  await request('POST', '/api/fs/mkdir', { token, body: { path: dir } })
  const payload = Buffer.from('pca upload keeps these bytes\n' + 'z'.repeat(4096))
  const up = await sendRaw('POST', `/api/fs/upload?path=${encodeURIComponent(dir)}`, {
    token,
    body: payload,
    contentType: 'application/octet-stream',
    headers: { 'x-filename': 'phone.txt' },
  })
  assert.equal(up.status, 200, up.text)
  assert.equal(up.json.bytes, payload.length, 'the host must count the real bytes')

  const back = await request('GET', `/api/fs/download?path=${encodeURIComponent(path.join(dir, 'phone.txt'))}`, { token })
  assert.equal(back.status, 200, back.text)
  assert.equal(back.text.length, payload.length, 'the saved file must have the same length')
  assert.equal(back.text, payload.toString('utf8'))
})

test('a photo sent from the phone lands in Downloads\\PC ANYWHERE', async () => {
  const name = `pca-send-${Date.now()}.jpg`
  const payload = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2048, 7), Buffer.from([0xff, 0xd9])])
  const res = await sendRaw('POST', `/api/send?name=${encodeURIComponent(name)}`, { token, body: payload })
  assert.equal(res.status, 200, res.text)
  assert.equal(res.json.bytes, payload.length)
  assert.ok(res.json.folder.endsWith(path.join('Downloads', 'PC ANYWHERE')), res.json.folder)
  assert.equal(path.basename(res.json.path), name)

  const back = await sendRaw('GET', `/api/fs/download?path=${encodeURIComponent(res.json.path)}`, { token, body: Buffer.alloc(0) })
  assert.equal(back.status, 200)
  assert.deepEqual(back.buffer, payload, 'the file on the PC must be byte for byte the phone file')

  const removed = await request('POST', '/api/fs/delete', { token, body: { paths: [res.json.path], confirm: true } })
  assert.equal(removed.status, 200, removed.text)
})

test('opening on the PC refuses anything that is not a web link or a real file', async () => {
  const empty = await request('POST', '/api/open', { token, body: { target: '   ' } })
  assert.equal(empty.status, 400, 'an empty target must be refused')

  const script = await request('POST', '/api/open', { token, body: { target: 'javascript:alert(1)' } })
  assert.equal(script.status, 400, 'a script link must be refused')

  const protocol = await request('POST', '/api/open', { token, body: { target: 'file:///C:/Windows' } })
  assert.equal(protocol.status, 400, 'a file link must be refused')

  const missing = await request('POST', '/api/open', { token, body: { target: path.join(dataDir, 'not-here.txt') } })
  assert.equal(missing.status, 400, 'a file that is not on the PC must be refused')
})

test('media and volume keys reach the PC, and a made-up key is refused', async () => {
  const unknown = await request('POST', '/api/media', { token, body: { key: 'explode' } })
  assert.equal(unknown.status, 400, 'only the real keys are accepted')

  // Mute twice: the PC volume state ends where it started.
  const first = await request('POST', '/api/media', { token, body: { key: 'mute' } })
  assert.equal(first.status, 200, first.text)
  assert.equal(first.json.key, 'mute')
  const second = await request('POST', '/api/media', { token, body: { key: 'mute' } })
  assert.equal(second.status, 200, second.text)
})

test('recent files finds a file that was just sent to the PC', async () => {
  const name = `pca-recent-${Date.now()}.txt`
  const payload = Buffer.from('newest file on this PC')
  const sent = await sendRaw('POST', `/api/send?name=${encodeURIComponent(name)}`, { token, body: payload })
  assert.equal(sent.status, 200, sent.text)

  const res = await request('GET', '/api/fs/recent?limit=50', { token })
  assert.equal(res.status, 200, res.text)
  const entries = res.json.entries
  assert.ok(Array.isArray(entries) && entries.length > 0, 'recent must list real files')
  assert.ok(entries.length <= 50, 'the limit must be respected')
  for (let i = 1; i < entries.length; i++) {
    assert.ok(entries[i - 1].mtime >= entries[i].mtime, 'the list must be newest first')
  }
  const found = entries.find((e) => e.path === sent.json.path)
  assert.ok(found, 'the file we just sent must be in the list')
  assert.equal(found.size, payload.length)

  await request('POST', '/api/fs/delete', { token, body: { paths: [sent.json.path], confirm: true } })
})

test('two screen taps share one capture instead of starting a second ffmpeg', async () => {
  const [a, b, c] = await Promise.all([
    request('GET', '/api/screen', { token }),
    request('GET', '/api/screen', { token }),
    request('GET', '/api/screen', { token }),
  ])
  assert.equal(a.status, 200, a.text)
  assert.equal(b.status, 200, b.text)
  assert.equal(c.status, 200, c.text)
  assert.equal(a.json.at, b.json.at, 'a second tap while a capture runs must get that same picture')
  assert.equal(b.json.at, c.json.at, 'a third tap while a capture runs must get that same picture')
  assert.ok(a.json.bytes > 5000)
})

test('a tap for another display never gets the first display picture', async () => {
  const sys = await request('GET', '/api/system', { token })
  assert.equal(sys.status, 200, sys.text)
  if (sys.json.monitors.length > 1) {
    // Two displays: each tap must start its own capture, not join the other display's job.
    const [first, second] = await Promise.all([
      request('GET', '/api/screen?monitor=0', { token }),
      request('GET', '/api/screen?monitor=1', { token }),
    ])
    assert.equal(first.status, 200, first.text)
    assert.equal(second.status, 200, second.text)
    assert.equal(first.json.width, 1600)
    assert.equal(second.json.width, 1600)
    assert.notEqual(first.json.at, second.json.at, 'each display must have its own capture')
    return
  }
  // This PC has one display, so any number must fall back to it. Two taps for that display
  // must still share one capture.
  const [a, b] = await Promise.all([
    request('GET', '/api/screen?monitor=3', { token }),
    request('GET', '/api/screen?monitor=3', { token }),
  ])
  assert.equal(a.status, 200, a.text)
  assert.equal(a.json.width, 1600)
  assert.ok(a.json.bytes > 5000)
  assert.equal(a.json.at, b.json.at, 'two taps for the same display must share one capture')
})

test('PC tools report the real machine and refuse bad input', async () => {
  const facts = await request('GET', '/api/pc', { token })
  assert.equal(facts.status, 200, facts.text)
  assert.ok(facts.json.hostName.length > 0)
  assert.ok(Array.isArray(facts.json.addresses))
  assert.equal(typeof facts.json.uptimeSeconds, 'number')
  assert.ok(facts.json.uptimeSeconds >= 0)

  const procs = await request('GET', '/api/pc/processes', { token })
  assert.equal(procs.status, 200, procs.text)
  assert.ok(Array.isArray(procs.json.processes))
  assert.ok(procs.json.processes.length > 0, 'a running Windows PC has processes')

  const badKey = await request('POST', '/api/pc/key', { token, body: { keys: ['NotAKey'] } })
  assert.equal(badKey.status, 400, 'a made-up key must be refused')

  const noPoint = await request('POST', '/api/pc/click', { token, body: {} })
  assert.equal(noPoint.status, 400, 'a click needs a point on the picture')

  const noText = await request('POST', '/api/pc/type', { token, body: { text: '' } })
  assert.equal(noText.status, 400, 'an empty type must be refused')

  const noMessage = await request('POST', '/api/pc/message', { token, body: { text: '  ' } })
  assert.equal(noMessage.status, 400, 'an empty message must be refused')

  const noConfirm = await request('POST', '/api/pc/recycle', { token, body: {} })
  assert.equal(noConfirm.status, 400, 'emptying the Recycle Bin needs confirmation')

  const badPower = await request('POST', '/api/power', { token, body: { action: 'explode', confirm: true } })
  assert.equal(badPower.status, 400, 'a made-up power action must be refused')

  const noConfirmPower = await request('POST', '/api/power', { token, body: { action: 'lock' } })
  assert.equal(noConfirmPower.status, 400, 'every power action needs confirmation')
})

test('a note from the phone lands on the PC and the search finds it', async () => {
  const text = `pca note ${Date.now()}`
  const note = await request('POST', '/api/pc/note', { token, body: { name: `pca-note-${Date.now()}`, text } })
  assert.equal(note.status, 200, note.text)
  assert.ok(note.json.path.endsWith('.txt'))
  assert.ok(note.json.bytes > 0)

  const found = await request('GET', `/api/pc/search?q=${encodeURIComponent('pca-note')}`, { token })
  assert.equal(found.status, 200, found.text)
  assert.ok(found.json.entries.some((e) => e.path === note.json.path), 'the note must be in the search results')

  const short = await request('GET', '/api/pc/search?q=a', { token })
  assert.equal(short.status, 400, 'a one-letter search must be refused')

  await request('POST', '/api/fs/delete', { token, body: { paths: [note.json.path], confirm: true } })
})

test('the PC makes a real ZIP of a folder', async () => {
  const folder = path.join(dataDir, 'zip-test')
  await request('POST', '/api/fs/mkdir', { token, body: { path: folder } })
  const up = await sendRaw('POST', `/api/fs/upload?path=${encodeURIComponent(folder)}`, {
    token,
    body: Buffer.from('zip me'),
    headers: { 'x-filename': 'inside.txt' },
  })
  assert.equal(up.status, 200, up.text)

  const zipped = await request('POST', '/api/pc/zip', { token, body: { path: folder } })
  assert.equal(zipped.status, 200, zipped.text)
  assert.ok(zipped.json.zip.endsWith('.zip'))
  assert.ok(zipped.json.bytes > 100, `expected a real ZIP, got ${zipped.json.bytes} bytes`)

  const stat = await request('GET', `/api/fs/stat?path=${encodeURIComponent(zipped.json.zip)}`, { token })
  assert.equal(stat.status, 200, stat.text)
  assert.equal(stat.json.size, zipped.json.bytes)
})

test('remote access switches off and on again from a paired device', async () => {
  const off = await request('POST', '/api/access', { token, body: { enabled: false } })
  assert.equal(off.status, 200, off.text)
  assert.equal(off.json.enabled, false)

  const blocked = await request('GET', '/api/system', { token })
  assert.equal(blocked.status, 423, 'a data route must refuse while access is off')

  const streamBlocked = await request('POST', '/api/stream/offer', { token, body: { sdp: 'v=0' } })
  assert.equal(streamBlocked.status, 423, 'a stream request must refuse while access is off')

  const screenBlocked = await request('GET', '/api/screen', { token })
  assert.equal(screenBlocked.status, 423, 'no screen picture while access is off')
  const clipboardBlocked = await request('GET', '/api/clipboard', { token })
  assert.equal(clipboardBlocked.status, 423, 'no clipboard while access is off')
  const openBlocked = await request('POST', '/api/open', { token, body: { target: 'https://example.com' } })
  assert.equal(openBlocked.status, 423, 'nothing opens on the PC while access is off')
  const sendBlocked = await sendRaw('POST', '/api/send?name=x.txt', { token, body: Buffer.from('x') })
  assert.equal(sendBlocked.status, 423, 'no file goes to the PC while access is off')
  const mediaBlocked = await request('POST', '/api/media', { token, body: { key: 'mute' } })
  assert.equal(mediaBlocked.status, 423, 'no key presses on the PC while access is off')
  const recentBlocked = await request('GET', '/api/fs/recent', { token })
  assert.equal(recentBlocked.status, 423, 'no file list while access is off')
  const pcBlocked = await request('GET', '/api/pc', { token })
  assert.equal(pcBlocked.status, 423, 'no PC facts while access is off')
  const keyBlocked = await request('POST', '/api/pc/key', { token, body: { keys: ['Enter'] } })
  assert.equal(keyBlocked.status, 423, 'no key presses while access is off')
  const powerBlocked = await request('POST', '/api/power', { token, body: { action: 'lock', confirm: true } })
  assert.equal(powerBlocked.status, 423, 'no power command while access is off')

  const state = await request('GET', '/api/access', { token })
  assert.equal(state.json.enabled, false, 'the switch itself answers while access is off')

  const back = await request('POST', '/api/access', { token, body: { enabled: true } })
  assert.equal(back.json.enabled, true)

  const works = await request('GET', '/api/system', { token })
  assert.equal(works.status, 200, works.text)
})

// ---- security: the token life, the rate limits, the certificate and the https link ----

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function startExtraHost(env, httpPort, httpsPort) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'pca-sec-'))
  const output = []
  const child = spawn(process.execPath, ['dist/index.js', '--headless'], {
    cwd: hostRoot,
    env: {
      ...process.env,
      PCA_DATA_DIR: dir,
      PCA_TELEMETRY: 'off',
      PCA_HTTP_PORT: String(httpPort),
      PCA_HTTPS_PORT: String(httpsPort),
      PCA_LOG_LEVEL: 'warn',
      ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stdout.on('data', (d) => output.push(d.toString()))
  child.stderr.on('data', (d) => output.push(d.toString()))
  const base = `http://127.0.0.1:${httpPort}`
  const started = Date.now()
  for (;;) {
    try {
      const res = await request('GET', '/health', { base })
      if (res.status === 200 && res.json?.ok) break
    } catch {
      /* not up yet */
    }
    if (Date.now() - started > 30_000) throw new Error('the second host did not start:\n' + output.join('').slice(-2000))
    await sleep(250)
  }
  const stop = async () => {
    spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true })
    await sleep(700)
    rmSync(dir, { recursive: true, force: true })
  }
  return { base, dir, stop }
}

test('a token moves its end date on use, and an ended token answers 401 with "pair again"', async () => {
  // A two second life, so the test can watch it end. The real life is 30 days.
  const host = await startExtraHost({ PCA_TOKEN_TTL_MS: '2000' }, 18790, 18791)
  try {
    const qr = await request('GET', '/api/pair/qr', { base: host.base })
    const claim = await request('POST', '/api/pair/claim', {
      base: host.base,
      body: { code: qr.json.code, deviceName: 'Security test phone', platform: 'test' },
    })
    assert.equal(claim.status, 200, claim.text)
    const token = claim.json.token

    // /api/system needs the token, so an ended token cannot slip through as a public request.
    const first = await request('GET', '/api/system', { base: host.base, token })
    assert.equal(first.status, 200)

    // Used once, the end date moved forward, so the same token still works after the first end.
    await sleep(1500)
    const renewed = await request('GET', '/api/system', { base: host.base, token })
    assert.equal(renewed.status, 200, 'a token in use must move its end date forward')

    // No use for longer than the life: it ends, and the phone is told what to do.
    await sleep(2600)
    const expired = await request('GET', '/api/system', { base: host.base, token })
    assert.equal(expired.status, 401, 'an ended token must be refused')
    assert.equal(expired.json.code, 'pair-again')
    assert.match(expired.json.error, /pair again/i)
    console.log('ended token answer:', expired.status, JSON.stringify(expired.json))
  } finally {
    await host.stop()
  }
})

test('eleven pairing tries from one address: the eleventh gets 429 with a wait line', async () => {
  const host = await startExtraHost({}, 18792, 18793)
  try {
    const qr = await request('GET', '/api/pair/qr', { base: host.base })
    assert.equal(qr.status, 200, qr.text)
    const wrong = String((Number(qr.json.code) + 1) % 1000000).padStart(6, '0')
    const statuses = []
    for (let i = 0; i < 10; i += 1) {
      const res = await request('POST', '/api/pair/claim', {
        base: host.base,
        body: { code: wrong, deviceName: 'Probe', platform: 'test' },
      })
      statuses.push(res.status)
    }
    const eleventh = await request('POST', '/api/pair/claim', {
      base: host.base,
      body: { code: wrong, deviceName: 'Probe', platform: 'test' },
    })
    console.log('pairing try statuses:', statuses.join(','), 'then', eleventh.status)
    console.log('429 answer:', JSON.stringify(eleventh.json), 'retry-after:', eleventh.headers?.['retry-after'])
    assert.deepEqual(statuses, new Array(10).fill(401), 'the first ten tries are refused, not limited')
    assert.equal(eleventh.status, 429, 'the eleventh try in a minute must be limited')
    assert.ok(eleventh.json.retryAfter >= 1)
    assert.match(eleventh.json.error, /Wait \d+ second\(s\)/)
    assert.equal(eleventh.headers?.['retry-after'], String(eleventh.json.retryAfter))
  } finally {
    await host.stop()
  }
})

test('sixty requests a minute per phone, then 429 with a wait line', async () => {
  const host = await startExtraHost({}, 18794, 18795)
  try {
    const qr = await request('GET', '/api/pair/qr', { base: host.base })
    const claim = await request('POST', '/api/pair/claim', {
      base: host.base,
      body: { code: qr.json.code, deviceName: 'Limit phone', platform: 'test' },
    })
    assert.equal(claim.status, 200, claim.text)
    const token = claim.json.token
    for (let i = 0; i < 60; i += 1) {
      const res = await request('GET', '/api/system', { base: host.base, token })
      assert.equal(res.status, 200, `request ${i + 1} must pass: ${res.text}`)
    }
    const over = await request('GET', '/api/system', { base: host.base, token })
    console.log('request 61 answer:', over.status, JSON.stringify(over.json))
    assert.equal(over.status, 429)
    assert.match(over.json.error, /Wait \d+ second\(s\)/)
    assert.ok(over.json.retryAfter >= 1)
  } finally {
    await host.stop()
  }
})

test('five picture starts a minute per phone, then 429', async () => {
  const host = await startExtraHost({}, 18796, 18797)
  try {
    const qr = await request('GET', '/api/pair/qr', { base: host.base })
    const claim = await request('POST', '/api/pair/claim', {
      base: host.base,
      body: { code: qr.json.code, deviceName: 'Stream phone', platform: 'test' },
    })
    assert.equal(claim.status, 200, claim.text)
    const token = claim.json.token
    const statuses = []
    for (let i = 0; i < 5; i += 1) {
      const res = await request('POST', '/api/stream/start', { base: host.base, token, body: {} })
      statuses.push(res.status)
    }
    const sixth = await request('POST', '/api/stream/start', { base: host.base, token, body: {} })
    console.log('picture start statuses:', statuses.join(','), 'then', sixth.status)
    assert.ok(statuses.every((status) => status !== 429), 'the first five starts are not limited')
    assert.equal(sixth.status, 429)
    assert.match(sixth.json.error, /Wait \d+ second\(s\)/)
  } finally {
    await host.stop()
  }
})

test('the self-signed certificate has a real subject and dates, and the phone link is https', async () => {
  const certificate = new X509Certificate(readFileSync(path.join(dataDir, 'tls', 'self-signed.crt'), 'utf8'))
  const subject = certificate.subject.replace(/\n/g, ', ')
  console.log('certificate subject:', subject)
  console.log('certificate dates:', certificate.validFrom, 'to', certificate.validTo)
  assert.match(subject, /CN=/)
  assert.equal(certificate.ca, false)
  assert.ok(Date.parse(certificate.validFrom) <= Date.now(), 'the certificate must already be valid')
  assert.ok(Date.parse(certificate.validTo) > Date.now(), 'the certificate must not have ended')

  const link = await request('GET', '/api/pair/link', { token })
  assert.equal(link.status, 200, link.text)
  console.log('phone link address:', link.json.address, 'link:', link.json.link)
  assert.match(link.json.address ?? '', /^https:\/\//, 'the phone link must be https')
  // Tailscale is up on this PC, so its trusted certificate can win over the self-signed one. Both
  // are https, and the phone link says which one it is.
  assert.ok(['self-signed', 'tailscale', 'files'].includes(link.json.kind), `the link must name its TLS kind, got ${link.json.kind}`)
})

test('Block all phones removes every phone and stops the picture', async () => {
  const host = await startExtraHost({}, 18778, 18779)
  try {
    const phones = []
    for (const name of ['First phone', 'Second phone']) {
      const qr = await request('GET', '/api/pair/qr', { base: host.base })
      const claim = await request('POST', '/api/pair/claim', {
        base: host.base,
        body: { code: qr.json.code, deviceName: name, platform: 'test' },
      })
      assert.equal(claim.status, 200, claim.text)
      phones.push(claim.json.token)
    }
    const before = await request('GET', '/api/devices', { base: host.base })
    assert.equal(before.json.devices.filter((d) => d.id !== 'local').length, 2, 'two phones are paired')

    // A real picture, so the block has something to stop.
    const started = await request('POST', '/api/stream/start', { base: host.base, token: phones[0], body: {} })
    assert.equal(started.status, 200, started.text)

    const blocked = await request('POST', '/api/devices/revoke-all', { base: host.base })
    assert.equal(blocked.status, 200, blocked.text)
    assert.equal(blocked.json.revoked, 2)
    console.log('block all answer:', JSON.stringify(blocked.json))

    const after = await request('GET', '/api/devices', { base: host.base })
    assert.equal(after.json.devices.filter((d) => d.id !== 'local').length, 0, 'no phone is left in the list')
    for (const token of phones) {
      const attempt = await request('GET', '/api/system', { base: host.base, token })
      assert.equal(attempt.status, 401, 'a blocked phone must not reach the PC')
    }
    const info = await request('GET', '/api/info', { base: host.base })
    assert.equal(info.json.streamRunning, false, 'the picture must stop with the last phone')
  } finally {
    await host.stop()
  }
})
