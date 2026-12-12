import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, type Session, type StreamStats } from './api'

export type RemoteMode = 'webrtc' | 'compat'

export type RemoteStatus = 'idle' | 'connecting' | 'live' | 'reconnecting' | 'offline' | 'blocked' | 'error'

export type RemoteStatsView = {
  rtt: number
  fps: number
  dropped: number
  bitrate: number
  width: number
  height: number
  mode: RemoteMode | null
  host: StreamStats | null
}

export type RemoteOptions = {
  fps: number
  bitrate: number
  codec: 'h264' | 'hevc' | 'av1'
  monitor: number
  fit: boolean
  audio: boolean
}

const VK: Record<string, number> = {
  Win: 0x5b, Ctrl: 0x11, Alt: 0x12, Shift: 0x10, Tab: 0x09, Esc: 0x1b, Enter: 0x0d,
  Backspace: 0x08, Delete: 0x2e, Space: 0x20, Up: 0x26, Down: 0x28, Left: 0x25, Right: 0x27,
  Home: 0x24, End: 0x23, PageUp: 0x21, PageDown: 0x22, F1: 0x70, F2: 0x71, F3: 0x72, F4: 0x73,
  F5: 0x74, F6: 0x75, F7: 0x76, F8: 0x77, F9: 0x78, F10: 0x79, F11: 0x7a, F12: 0x7b,
  PrintScreen: 0x2c,
}

// Letters and digits, so shortcuts such as Ctrl+V and Alt+F4 work.
for (let i = 0; i < 26; i++) VK[String.fromCharCode(65 + i)] = 0x41 + i
for (let i = 0; i < 10; i++) VK[String(i)] = 0x30 + i

function wsUrl(base: string, path: string): string {
  return base.replace(/^http/, 'ws') + path
}

export function useRemote(session: Session | null, options: RemoteOptions) {
  const optionsRef = useRef(options)
  optionsRef.current = options

  const [status, setStatus] = useState<RemoteStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const [mode, setMode] = useState<RemoteMode | null>(null)
  const [stats, setStats] = useState<RemoteStatsView>({
    rtt: 0, fps: 0, dropped: 0, bitrate: 0, width: 0, height: 0, mode: null, host: null,
  })
  const [clipboard, setClipboard] = useState<string>('')
  // Your voice to the PC. The phone microphone goes back on the same WebRTC link.
  const [micOn, setMicOn] = useState(false)
  const [micMuted, setMicMutedState] = useState(false)
  const [micError, setMicError] = useState<string | null>(null)

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const pcRef = useRef<RTCPeerConnection | null>(null)
  const micSenderRef = useRef<RTCRtpSender | null>(null)
  const micTrackRef = useRef<MediaStreamTrack | null>(null)
  /** The quality the phone asked for last. 0 means the app's own setting. */
  const tuneRef = useRef({ height: 0, fps: 0, bitrate: 0 })
  const controlRef = useRef<WebSocket | null>(null)
  const mediaRef = useRef<WebSocket | null>(null)
  const decoderRef = useRef<VideoDecoder | null>(null)
  const statsTimer = useRef<number | null>(null)
  const lastFrames = useRef({ at: 0, count: 0 })
  const dropRef = useRef({ total: 0 })
  const rttRef = useRef(0)
  const startedRef = useRef(false)
  // A dropped link comes back by itself. The wait doubles from 1 s to a cap of 10 s, and after six
  // tries the viewer says Offline and waits for the user.
  const closedRef = useRef(false)
  const retryRef = useRef({ attempts: 0, timer: 0 })
  const dropLinkRef = useRef<() => void>(() => {})

  const send = useCallback((message: Record<string, unknown>) => {
    const socket = controlRef.current
    if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
  }, [])

  const teardown = useCallback(() => {
    if (statsTimer.current) {
      window.clearInterval(statsTimer.current)
      statsTimer.current = null
    }
    // Clear the refs first, so the close handlers see a stale socket and do not start a reconnect.
    const control = controlRef.current
    controlRef.current = null
    control?.close()
    const media = mediaRef.current
    mediaRef.current = null
    media?.close()
    const decoder = decoderRef.current
    decoderRef.current = null
    try {
      decoder?.close()
    } catch {
      /* the codec was already closed */
    }
    micTrackRef.current?.stop()
    micTrackRef.current = null
    micSenderRef.current = null
    if (pcRef.current) {
      pcRef.current.getSenders().forEach((s) => s.track?.stop())
      pcRef.current.close()
      pcRef.current = null
    }
    if (videoRef.current) videoRef.current.srcObject = null
  }, [])

  const stop = useCallback(async () => {
    startedRef.current = false
    closedRef.current = true
    if (retryRef.current.timer) {
      window.clearTimeout(retryRef.current.timer)
      retryRef.current.timer = 0
    }
    retryRef.current.attempts = 0
    teardown()
    setStatus('idle')
    setMode(null)
    if (session) {
      await api(session, '/api/stream/stop', { method: 'POST' }).catch(() => undefined)
    }
  }, [session, teardown])

  const openControl = useCallback((): Promise<void> => {
    return new Promise((resolve, reject) => {
      if (!session) return reject(new Error('not paired'))
      const socket = new WebSocket(wsUrl(session.base, '/ws/control'), ['pca', session.token])
      controlRef.current = socket
      const fail = setTimeout(() => {
        if (socket.readyState !== WebSocket.OPEN) reject(new Error('control channel timeout'))
      }, 8000)
      socket.onopen = () => {
        clearTimeout(fail)
        resolve()
      }
      socket.onerror = () => {
        clearTimeout(fail)
        reject(new Error('control channel failed'))
      }
      socket.onmessage = (event) => {
        let msg: Record<string, unknown>
        try {
          msg = JSON.parse(String(event.data))
        } catch {
          return
        }
        if (msg.t === 'cluster') return
        if (msg.t === 'clipboard') setClipboard(String(msg.text ?? ''))
        if (msg.t === 'stats' && msg.stream) {
          setStats((prev) => ({ ...prev, host: msg.stream as StreamStats }))
        }
        if (msg.t === 'pong' && typeof msg.ts === 'number') {
          const rtt = Math.round(performance.now() - (msg.ts as number))
          rttRef.current = rtt
          setStats((prev) => ({ ...prev, rtt }))
        }
      }
      socket.onclose = (event) => {
        // 4003 is the host saying this phone was blocked. Nothing to retry, and nothing may keep
        // arriving: the picture is torn down like a normal close.
        if (event.code === 4003) {
          closedRef.current = true
          teardown()
          videoRef.current?.pause()
          setError('Blocked by the PC')
          setStatus('blocked')
          return
        }
        // A socket that a newer start has replaced must not start a reconnect.
        if (controlRef.current !== socket) return
        if (!closedRef.current) dropLinkRef.current()
        else setStatus((prev) => (prev === 'live' ? 'error' : prev))
      }
    })
  }, [session, teardown])

  const startWebRtc = useCallback(async (): Promise<boolean> => {
    if (!session || !videoRef.current) return false
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      bundlePolicy: 'max-bundle',
    })
    pcRef.current = pc
    pc.addTransceiver('video', { direction: 'recvonly' })
    pc.addTransceiver('audio', { direction: 'recvonly' })
    // The phone microphone line. It carries nothing until Talk is pressed, so a paired phone is
    // never listening by itself.
    const micLine = pc.addTransceiver('audio', { direction: 'sendonly' })
    micSenderRef.current = micLine.sender

    const remote = new MediaStream()
    pc.ontrack = (event) => {
      remote.addTrack(event.track)
      if (videoRef.current) {
        videoRef.current.srcObject = remote
        void videoRef.current.play().catch(() => undefined)
      }
      if (event.track.kind === 'video') {
        event.track.onunmute = () => setStatus('live')
      }
    }

    let connected = false
    pc.onconnectionstatechange = () => {
      if (pcRef.current !== pc) return
      if (pc.connectionState === 'connected') {
        connected = true
        retryRef.current.attempts = 0
        setStatus('live')
        setMode('webrtc')
      }
      if (pc.connectionState === 'failed') {
        if (!closedRef.current) dropLinkRef.current()
        else setStatus((prev) => (prev === 'live' ? 'error' : prev))
      }
    }

    const offer = await pc.createOffer()
    await pc.setLocalDescription(offer)
    await new Promise<void>((resolve) => {
      if (pc.iceGatheringState === 'complete') return resolve()
      const timeout = window.setTimeout(resolve, 2500)
      pc.addEventListener('icegatheringstatechange', () => {
        if (pc.iceGatheringState === 'complete') {
          window.clearTimeout(timeout)
          resolve()
        }
      })
    })

    const answer = await api<{ sdp: string }>(session, '/api/stream/offer', {
      method: 'POST',
      body: JSON.stringify({
        sdp: pc.localDescription?.sdp,
        codec: 'h264',
        fps: tuneRef.current.fps || optionsRef.current.fps,
        bitrate: tuneRef.current.bitrate || optionsRef.current.bitrate,
        monitor: optionsRef.current.monitor,
        fit: optionsRef.current.fit,
        height: tuneRef.current.height,
        audio: optionsRef.current.audio,
      }),
    })
    await pc.setRemoteDescription({ type: 'answer', sdp: answer.sdp })

    const deadline = Date.now() + 9000
    while (Date.now() < deadline && !connected) {
      await new Promise((r) => setTimeout(r, 250))
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') break
    }
    if (connected) return true
    pc.close()
    pcRef.current = null
    return false
  }, [session])

  const startCompat = useCallback(async (): Promise<boolean> => {
    if (!session || !canvasRef.current) return false
    const socket = new WebSocket(
      wsUrl(session.base, `/ws/stream?codec=h264&fps=${optionsRef.current.fps}&bitrate=${optionsRef.current.bitrate}`),
      ['pca', session.token],
    )
    mediaRef.current = socket
    socket.binaryType = 'arraybuffer'
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')

    const pending: ArrayBuffer[] = []
    let decoder: VideoDecoder | null = null

    socket.onmessage = (event) => {
      if (typeof event.data === 'string') {
        try {
          const msg = JSON.parse(event.data) as { t: string; codecString?: string; width?: number; height?: number; message?: string }
          if (msg.t === 'config' && typeof VideoDecoder !== 'undefined') {
            canvas.width = msg.width ?? 1920
            canvas.height = msg.height ?? 1080
            decoder = new VideoDecoder({
              output: (frame) => {
                if (ctx) ctx.drawImage(frame, 0, 0, canvas.width, canvas.height)
                frame.close()
              },
              error: () => undefined,
            })
            decoder.configure({ codec: msg.codecString ?? 'avc1.640034', optimizeForLatency: true })
            decoderRef.current = decoder
            for (const chunk of pending.splice(0)) {
              try {
                decoder.decode(new EncodedVideoChunk({ type: 'key', timestamp: performance.now() * 1000, data: chunk }))
              } catch {
                /* wait for the next keyframe */
              }
            }
            retryRef.current.attempts = 0
            setStatus('live')
            setMode('compat')
          }
          if (msg.t === 'error') setError(msg.message ?? 'compatibility mode failed')
        } catch {
          /* ignore */
        }
        return
      }
      const chunk = new Uint8Array(event.data as ArrayBuffer)
      if (!decoder) {
        if (pending.length < 2) pending.push(event.data as ArrayBuffer)
        else pending.shift()
        return
      }
      try {
        decoder.decode(
          new EncodedVideoChunk({
            type: chunk[4] === 0x65 || chunk[4] === 0x67 ? 'key' : 'delta',
            timestamp: performance.now() * 1000,
            data: chunk,
          }),
        )
      } catch {
        /* decoder needs a key frame */
      }
    }
    socket.onerror = () => setError('compatibility stream failed')

    const deadline = Date.now() + 12000
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 250))
      if (socket.readyState === WebSocket.CLOSED) break
      if (decoderRef.current) return true
    }
    return Boolean(decoderRef.current)
  }, [session])

  const start = useCallback(async () => {
    if (!session) return
    if (startedRef.current) return
    startedRef.current = true
    closedRef.current = false
    setStatus('connecting')
    setError(null)
    try {
      await openControl()
    } catch (err) {
      setError((err as Error).message)
      setStatus('error')
      startedRef.current = false
      return
    }

    let live = false
    try {
      live = await startWebRtc()
    } catch (err) {
      setError((err as Error).message)
    }
    if (!live) {
      setError((prev) => prev ?? 'WebRTC was blocked, using compatibility mode')
      live = await startCompat()
    }
    if (!live) {
      setStatus('error')
      startedRef.current = false
      return
    }

    statsTimer.current = window.setInterval(() => {
      const socket = controlRef.current
      const video = videoRef.current
      let droppedDelta = 0

      if (video && 'getVideoPlaybackQuality' in video) {
        const quality = video.getVideoPlaybackQuality()
        const now = performance.now()
        const elapsed = (now - lastFrames.current.at) / 1000
        droppedDelta = Math.max(0, quality.droppedVideoFrames - dropRef.current.total)
        dropRef.current.total = quality.droppedVideoFrames
        if (lastFrames.current.at && elapsed > 0) {
          const fps = Math.round((quality.totalVideoFrames - lastFrames.current.count) / elapsed)
          setStats((prev) => ({
            ...prev,
            fps: Number.isFinite(fps) && fps > 0 ? fps : prev.fps,
            dropped: droppedDelta,
            width: video.videoWidth || prev.width,
            height: video.videoHeight || prev.height,
          }))
        }
        lastFrames.current = { at: now, count: quality.totalVideoFrames }
      }

      if (socket?.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ t: 'ping', ts: performance.now() }))
        socket.send(JSON.stringify({ t: 'stats', rtt: rttRef.current, dropped: droppedDelta }))
      }
    }, 1000)
  }, [openControl, session, startCompat, startWebRtc])

  const reconnect = useCallback(() => {
    if (closedRef.current) return
    const retry = retryRef.current
    if (retry.timer) return
    if (retry.attempts >= 6) {
      setStatus('offline')
      return
    }
    retry.attempts += 1
    const wait = Math.min(10000, 1000 * 2 ** (retry.attempts - 1))
    setStatus('reconnecting')
    retry.timer = window.setTimeout(() => {
      retry.timer = 0
      startedRef.current = false
      teardown()
      // The PC may still encode for the link that died. Clear it first, the way the Back button
      // does, or the new peer connection gets an answer it cannot use.
      void (async () => {
        if (session) await api(session, '/api/stream/stop', { method: 'POST' }).catch(() => undefined)
        await start()
      })()
    }, wait)
  }, [session, start, teardown])
  dropLinkRef.current = reconnect

  useEffect(() => {
    return () => {
      void stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.base])

  /**
   * The level of the sound that really arrives, read from the WebRTC receiver. A headless browser
   * has no speaker, so this is the honest measure of whether the PC is sending sound.
   */
  const energyRef = useRef({ total: 0, at: 0 })
  const audioLevel = useCallback(async (): Promise<number> => {
    const pc = pcRef.current
    if (!pc) return 0
    try {
      const report = await pc.getStats()
      let level = 0
      let energy = 0
      report.forEach((entry) => {
        const stat = entry as { type?: string; kind?: string; audioLevel?: number; totalAudioEnergy?: number }
        if (stat.type === 'inbound-rtp' && stat.kind === 'audio') {
          const value = Number(stat.audioLevel ?? 0)
          if (Number.isFinite(value) && value > level) level = value
          const total = Number(stat.totalAudioEnergy ?? 0)
          if (Number.isFinite(total) && total > energy) energy = total
        }
      })
      // `audioLevel` is the last sample and can read 0 between frames. The energy sum keeps every
      // frame, so its growth over the wait is the honest root-mean-square of what arrived.
      const at = performance.now()
      const previous = energyRef.current
      energyRef.current = { total: energy, at }
      const seconds = previous.at ? (at - previous.at) / 1000 : 0
      const growth = energy - previous.total
      const rms = seconds > 0 && growth > 0 ? Math.sqrt(growth / seconds) : 0
      return Math.max(level, rms)
    } catch {
      return 0
    }
  }, [])

  /** Your voice: the phone microphone goes to the PC on the same WebRTC link. */
  const startMic = useCallback(async (): Promise<boolean> => {
    if (micTrackRef.current) {
      micTrackRef.current.enabled = true
      setMicOn(true)
      return true
    }
    const sender = micSenderRef.current
    if (!sender) {
      setMicError('The link is not ready yet.')
      return false
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      const track = stream.getAudioTracks()[0]
      if (!track) throw new Error('the phone gave no microphone track')
      await sender.replaceTrack(track)
      track.enabled = !micMuted
      micTrackRef.current = track
      setMicError(null)
      setMicOn(true)
      return true
    } catch (err) {
      setMicError(`Microphone refused: ${(err as Error).message}`)
      setMicOn(false)
      return false
    }
  }, [micMuted])

  const stopMic = useCallback(async () => {
    const track = micTrackRef.current
    micTrackRef.current = null
    setMicOn(false)
    await micSenderRef.current?.replaceTrack(null).catch(() => undefined)
    track?.stop()
  }, [])

  const setMicMuted = useCallback(
    (muted: boolean) => {
      setMicMutedState(muted)
      if (micTrackRef.current) micTrackRef.current.enabled = !muted
    },
    [],
  )

  /**
   * A quality change. The host starts the encoder again with the new size, rate and bitrate, and
   * the peer connection stays open, so the picture comes back without a page reload.
   */
  const tune = useCallback(
    async (patch: { height?: number; fps?: number; bitrateMbps?: number }) => {
      if (!session) return null
      if (patch.height !== undefined) tuneRef.current.height = patch.height
      if (patch.fps !== undefined) tuneRef.current.fps = patch.fps
      if (patch.bitrateMbps !== undefined) tuneRef.current.bitrate = patch.bitrateMbps
      const result = await api<{ settings: { height?: number; fps: number; bitrateMbps: number }; stats: StreamStats }>(
        session,
        '/api/stream/tune',
        { method: 'POST', body: JSON.stringify(patch) },
      )
      setStats((prev) => ({ ...prev, host: result.stats }))
      return result.settings
    },
    [session],
  )

  const input = useMemo(
    () => ({
      move: (x: number, y: number) => send({ t: 'move', x, y }),
      moveRel: (dx: number, dy: number) => send({ t: 'moveRel', dx, dy }),
      button: (button: 'left' | 'right' | 'middle', action: 'down' | 'up' | 'click' | 'double') =>
        send({ t: 'button', button, action }),
      wheel: (delta: number) => send({ t: 'wheel', delta }),
      hwheel: (delta: number) => send({ t: 'hwheel', delta }),
      key: (key: string, down: boolean) => send({ t: 'key', vk: VK[key] ?? 0, down }),
      combo: (keys: string[]) => send({ t: 'combo', keys }),
      text: (text: string) => send({ t: 'text', text }),
      clipboardGet: () => send({ t: 'clipboard.get' }),
      clipboardSet: (text: string) => send({ t: 'clipboard.set', text }),
      keyframe: () => send({ t: 'keyframe' }),
    }),
    [send],
  )

  return {
    status,
    error,
    mode,
    stats,
    clipboard,
    videoRef,
    canvasRef,
    start,
    stop,
    input,
    audioLevel,
    micOn,
    micMuted,
    micError,
    startMic,
    stopMic,
    setMicMuted,
    tune,
    connected: status === 'live',
    attempts: retryRef.current.attempts,
  }
}

/** Normalised coordinate mapping for an object-fit: contain video. */
export function normalizePoint(
  event: { clientX: number; clientY: number },
  element: HTMLElement,
  videoWidth: number,
  videoHeight: number,
  zoom = 1,
  pan = { x: 0, y: 0 },
): { x: number; y: number } {
  const rect = element.getBoundingClientRect()
  const cw = rect.width
  const ch = rect.height
  const vw = videoWidth || 16
  const vh = videoHeight || 9
  const scale = Math.min(cw / vw, ch / vh) * zoom
  const dispW = vw * scale
  const dispH = vh * scale
  const offX = (cw - dispW) / 2 + pan.x
  const offY = (ch - dispH) / 2 + pan.y
  const x = (event.clientX - rect.left - offX) / dispW
  const y = (event.clientY - rect.top - offY) / dispH
  return { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) }
}
