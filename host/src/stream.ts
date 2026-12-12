import { spawn, type ChildProcess } from 'node:child_process'
import type { Log } from './logger.js'
import { Helper } from './helper.js'
import { dimensionsFromSps, findFreeUdpPort, H264Depacketizer, RtpListener, type ParamSets, type RtpPacket } from './rtp.js'
import { clamp } from './util.js'

export type Codec = 'h264' | 'hevc' | 'av1'

export type StreamOptions = {
  codec: Codec
  fps: number
  bitrateMbps: number
  monitor: number
  monitorWidth: number
  monitorHeight: number
  fit: boolean
  aspect?: { w: number; h: number }
  /** Target picture height: 720, 1080, or 0 for the screen's own size. */
  height: number
  audio: boolean
}

export type StreamStats = {
  running: boolean
  codec: Codec
  fps: number
  bitrateMbps: number
  width: number
  height: number
  videoPackets: number
  videoBytes: number
  audioPackets: number
  audioBytes: number
  paramSets: boolean
  uptimeMs: number
  lastError: string | null
  encoder: string
}

export const DEFAULT_OPTIONS: StreamOptions = {
  codec: 'h264',
  fps: 60,
  bitrateMbps: 24,
  monitor: 0,
  monitorWidth: 2560,
  monitorHeight: 1440,
  fit: false,
  height: 0,
  audio: true,
}

function encoderFor(codec: Codec): string {
  if (codec === 'hevc') return 'hevc_nvenc'
  if (codec === 'av1') return 'av1_nvenc'
  return 'h264_nvenc'
}

/**
 * Owns the capture + encode pipeline.
 * Video: Desktop Duplication (ddagrab) -> NVENC -> RTP on loopback.
 * Audio: WASAPI loopback PCM -> Opus -> RTP on loopback.
 * Nothing leaves the machine as plain media; WebRTC wraps it in SRTP.
 */
export class StreamPipeline {
  private video: ChildProcess | null = null
  private audioEncoder: ChildProcess | null = null
  private audioCapture: ChildProcess | null = null
  private audioTimer: NodeJS.Timeout | null = null
  private audioQueue: Buffer[] = []
  private audioQueuedBytes = 0
  private startedAt = 0
  private stopping = false
  private restarts = 0
  private encodedSize: { width: number; height: number } | null = null

  videoListener: RtpListener | null = null
  audioListener: RtpListener | null = null
  options: StreamOptions = { ...DEFAULT_OPTIONS }
  lastError: string | null = null
  private stderrTail: string[] = []
  private depacketizer = new H264Depacketizer()
  private paramWaiters: Array<(p: ParamSets) => void> = []

  onVideoPacket: ((p: RtpPacket) => void) | null = null
  onAudioPacket: ((p: RtpPacket) => void) | null = null
  /** Complete H.264 access units (Annex B) for the WebCodecs fallback transport. */
  onAccessUnit: ((buf: Buffer) => void) | null = null
  onFatal: ((message: string) => void) | null = null

  /** `--tone` replaces the room sound with a quiet 440 Hz tone, for a sound check. */
  tone = false

  constructor(
    private readonly ffmpeg: string,
    private readonly helper: Helper,
    private readonly log: Log,
  ) {}

  get running(): boolean {
    return Boolean(this.video && !this.stopping)
  }

  get paramSets(): ParamSets | null {
    return this.videoListener?.paramSets ?? null
  }

  waitForParamSets(timeoutMs = 2500): Promise<ParamSets | null> {
    if (this.videoListener?.paramSets) return Promise.resolve(this.videoListener.paramSets)
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(this.videoListener?.paramSets ?? null), timeoutMs)
      this.paramWaiters.push((p) => {
        clearTimeout(timer)
        resolve(p)
      })
    })
  }

  async start(options: Partial<StreamOptions>): Promise<void> {
    const opts: StreamOptions = {
      ...DEFAULT_OPTIONS,
      ...this.options,
      ...options,
      fps: clamp(options.fps ?? this.options.fps, 15, 240),
      bitrateMbps: clamp(options.bitrateMbps ?? this.options.bitrateMbps, 2, 120),
    }
    await this.stop()
    this.stopping = false
    this.options = opts
    this.stderrTail = []
    this.lastError = null
    this.depacketizer = new H264Depacketizer()
    this.encodedSize = null

    const videoPort = await findFreeUdpPort()
    this.videoListener = new RtpListener(videoPort, this.log)
    this.videoListener.onPacket = (packet) => {
      this.onVideoPacket?.(packet)
      if (this.onAccessUnit) {
        const au = this.depacketizer.push(packet)
        if (au) this.onAccessUnit(au)
      }
      if (this.videoListener?.paramSets) {
        if (!this.encodedSize) {
          const dims = dimensionsFromSps(this.videoListener.paramSets.sps)
          if (dims) {
            this.encodedSize = dims
            this.log.info(`encoder output ${dims.width}x${dims.height}`)
          }
        }
        const waiters = this.paramWaiters
        this.paramWaiters = []
        for (const w of waiters) w(this.videoListener.paramSets)
      }
    }
    await this.videoListener.start()

    if (opts.audio) {
      const audioPort = await findFreeUdpPort(videoPort + 1)
      this.audioListener = new RtpListener(audioPort, this.log)
      this.audioListener.onPacket = (p) => this.onAudioPacket?.(p)
      await this.audioListener.start()
      this.startAudio(audioPort, opts)
    }

    this.spawnVideo(opts, videoPort)
    this.startedAt = Date.now()
    this.log.info('stream started', {
      codec: opts.codec,
      fps: opts.fps,
      bitrate: opts.bitrateMbps,
      size: `${opts.monitorWidth}x${opts.monitorHeight}`,
      height: opts.height || 'native',
      audio: opts.audio,
    })
  }

  private videoInput(opts: StreamOptions): string[] {
    return [
      '-f',
      'lavfi',
      '-i',
      `ddagrab=output_idx=${opts.monitor}:draw_mouse=1:framerate=${opts.fps}`,
    ]
  }

  private videoFilter(opts: StreamOptions): string[] {
    // A chosen height wins over the fit-to-phone box: 720p and 1080p are fixed sizes that the
    // phone can ask for while the stream runs.
    if (opts.height > 0) {
      const height = Math.min(opts.monitorHeight, Math.max(360, Math.round(opts.height)))
      // Both sizes are worked out here, so 1080p is 1080 lines and no encoder padding adds a few.
      const aspect = opts.monitorWidth / opts.monitorHeight
      let width = Math.round(height * aspect)
      width -= width % 2
      const evenHeight = height - (height % 2)
      return ['-vf', `hwdownload,format=bgra,scale=${width}:${evenHeight},format=nv12`]
    }
    if (!opts.fit || !opts.aspect) return []
    const aspect = opts.aspect.w / opts.aspect.h
    let width = opts.monitorWidth
    let height = Math.round(width / aspect)
    if (height > opts.monitorHeight) {
      height = opts.monitorHeight
      width = Math.round(height * aspect)
    }
    // Keep both dimensions even: NVENC rejects odd sizes.
    width -= width % 2
    height -= height % 2
    return [
      '-vf',
      `hwdownload,format=bgra,scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,format=nv12`,
    ]
  }

  private encoderArgs(opts: StreamOptions): string[] {
    const encoder = encoderFor(opts.codec)
    const bitrate = `${Math.round(opts.bitrateMbps)}M`
    const gop = Math.max(30, Math.round(opts.fps * 2))
    const common = ['-c:v', encoder, '-preset', 'p1', '-tune', 'ull', '-rc', 'cbr', '-b:v', bitrate, '-maxrate', bitrate, '-bufsize', bitrate, '-g', String(gop), '-bf', '0', '-delay', '0']
    if (opts.codec === 'h264') return [...common, '-profile:v', 'high', '-level:v', '5.2']
    if (opts.codec === 'hevc') return [...common, '-profile:v', 'main']
    return common
  }

  private spawnVideo(opts: StreamOptions, port: number): void {
    const args = [
      '-hide_banner',
      '-loglevel',
      'warning',
      '-nostdin',
      ...this.videoInput(opts),
      ...this.videoFilter(opts),
      ...this.encoderArgs(opts),
      '-f',
      'rtp',
      `rtp://127.0.0.1:${port}?pkt_size=1200`,
    ]
    this.log.debug('ffmpeg video: ' + args.join(' '))
    const proc = spawn(this.ffmpeg, args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
    this.video = proc
    proc.stderr?.setEncoding('utf8')
    proc.stderr?.on('data', (chunk: string) => {
      this.stderrTail.push(chunk)
      if (this.stderrTail.length > 20) this.stderrTail.shift()
      this.log.debug('ffmpeg: ' + chunk.trim().slice(0, 300))
    })
    proc.on('exit', (code) => {
      if (this.stopping) return
      const detail = this.stderrTail.join('').trim().slice(-600)
      this.lastError = detail || `encoder stopped with code ${code}`
      this.log.error(`video encoder stopped (code ${code}): ${detail.slice(0, 300)}`)
      if (this.options.codec !== 'h264' && this.restarts < 2) {
        this.restarts += 1
        this.log.warn('falling back to H.264 after encoder failure')
        void this.start({ codec: 'h264' })
        return
      }
      if (this.restarts < 2) {
        this.restarts += 1
        setTimeout(() => {
          if (!this.stopping) void this.start(this.options)
        }, 1000)
      } else {
        this.onFatal?.(this.lastError)
      }
    })
  }

  private startAudio(port: number, opts: StreamOptions): void {
    // The same Opus encoder and the same RTP path carry the tone, so a test hears what a room
    // sound would go through. Only the source differs.
    // `-re` makes lavfi produce the tone at real time; without it the tone floods the RTP path.
    const source = this.tone
      ? ['-re', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000', '-af', 'volume=0.35', '-ac', '2']
      : ['-f', 's16le', '-ar', '48000', '-ac', '2', '-i', 'pipe:0']
    const ffmpeg = spawn(
      this.ffmpeg,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        ...source,
        '-c:a',
        'libopus',
        '-b:a',
        '160k',
        '-application',
        'lowdelay',
        '-frame_duration',
        '20',
        '-fflags',
        '+genpts',
        '-f',
        'rtp',
        `rtp://127.0.0.1:${port}?pkt_size=1200`,
      ],
      { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] },
    )
    this.audioEncoder = ffmpeg
    ffmpeg.stderr?.setEncoding('utf8')
    ffmpeg.stderr?.on('data', (c: string) => this.log.debug('ffmpeg audio: ' + c.trim().slice(0, 200)))

    const capture = this.tone ? null : this.helper.audioCapture(48000, 2)
    this.audioCapture = capture
    capture?.stdout?.on('data', (chunk: Buffer) => {
      this.audioQueue.push(chunk)
      this.audioQueuedBytes += chunk.length
      // Drop backlog instead of letting audio drift behind video.
      while (this.audioQueuedBytes > 48000 * 2 * 2 * 1.5 && this.audioQueue.length > 1) {
        const dropped = this.audioQueue.shift() as Buffer
        this.audioQueuedBytes -= dropped.length
      }
    })
    capture?.stderr?.setEncoding('utf8')
    capture?.stderr?.on('data', (c: string) => {
      const text = c.trim()
      if (text) this.log.debug('audio capture: ' + text.slice(0, 200))
    })
    capture?.on('exit', () => {
      if (!this.stopping) this.log.warn('audio capture stopped; continuing without system audio')
    })

    // The tone comes from ffmpeg itself, so no capture process and no write loop are needed.
    if (this.tone) return

    const bytesPerTick = 48000 * 2 * 2 * 0.02 // 20 ms of 48 kHz stereo s16
    this.audioTimer = setInterval(() => {
      if (!ffmpeg.stdin || ffmpeg.stdin.destroyed) return
      let needed = bytesPerTick
      const parts: Buffer[] = []
      while (needed > 0 && this.audioQueue.length > 0) {
        const head = this.audioQueue[0]
        if (head.length <= needed) {
          parts.push(head)
          needed -= head.length
          this.audioQueue.shift()
        } else {
          parts.push(head.subarray(0, needed))
          this.audioQueue[0] = head.subarray(needed)
          needed = 0
        }
      }
      this.audioQueuedBytes = Math.max(0, this.audioQueuedBytes - (bytesPerTick - needed))
      // Silence keeps the audio RTP timeline continuous when the PC is quiet.
      if (needed > 0) parts.push(Buffer.alloc(needed))
      try {
        ffmpeg.stdin.write(Buffer.concat(parts))
      } catch {
        /* encoder closed */
      }
    }, 20)
  }

  async setBitrate(mbps: number): Promise<void> {
    const clamped = clamp(Math.round(mbps), 2, 120)
    if (clamped === this.options.bitrateMbps) return
    this.log.info(`adaptive bitrate -> ${clamped} Mbps`)
    await this.start({ bitrateMbps: clamped, codec: this.options.codec })
  }

  async setCodec(codec: Codec): Promise<void> {
    if (codec === this.options.codec) return
    await this.start({ codec })
  }

  /** NVENC cannot be poked mid-stream, so a restart is the honest keyframe request. */
  requestKeyframe(): void {
    if (!this.running) return
    const now = Date.now()
    if (now - (this as unknown as { lastKeyframeAt?: number }).lastKeyframeAt! < 900) return
    ;(this as unknown as { lastKeyframeAt?: number }).lastKeyframeAt = now
    void this.start({ ...this.options })
  }

  stats(): StreamStats {
    return {
      running: this.running,
      codec: this.options.codec,
      fps: this.options.fps,
      bitrateMbps: this.options.bitrateMbps,
      width: this.encodedSize?.width ?? this.options.monitorWidth,
      height: this.encodedSize?.height ?? this.options.monitorHeight,
      videoPackets: this.videoListener?.packets ?? 0,
      videoBytes: this.videoListener?.bytes ?? 0,
      audioPackets: this.audioListener?.packets ?? 0,
      audioBytes: this.audioListener?.bytes ?? 0,
      paramSets: Boolean(this.paramSets),
      uptimeMs: this.startedAt ? Date.now() - this.startedAt : 0,
      lastError: this.lastError,
      encoder: encoderFor(this.options.codec),
    }
  }

  async stop(): Promise<void> {
    this.stopping = true
    if (this.audioTimer) {
      clearInterval(this.audioTimer)
      this.audioTimer = null
    }
    for (const proc of [this.audioEncoder, this.audioCapture, this.video]) {
      if (!proc) continue
      try {
        proc.kill()
      } catch {
        /* already gone */
      }
    }
    this.audioEncoder = null
    this.audioCapture = null
    this.video = null
    this.audioQueue = []
    this.audioQueuedBytes = 0
    this.videoListener?.stop()
    this.audioListener?.stop()
    this.videoListener = null
    this.audioListener = null
    this.restarts = 0
    this.startedAt = 0
    await new Promise((r) => setTimeout(r, 60))
  }
}
