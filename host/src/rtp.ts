import dgram from 'node:dgram'
import type { Log } from './logger.js'

export type RtpPacket = {
  payloadType: number
  sequenceNumber: number
  timestamp: number
  ssrc: number
  marker: boolean
  payload: Buffer
}

export function parseRtp(buf: Buffer): RtpPacket | null {
  if (buf.length < 12) return null
  const version = buf[0] >> 6
  if (version !== 2) return null
  const csrcCount = buf[0] & 0x0f
  const hasExtension = (buf[0] & 0x10) !== 0
  const marker = (buf[1] & 0x80) !== 0
  const payloadType = buf[1] & 0x7f
  const sequenceNumber = buf.readUInt16BE(2)
  const timestamp = buf.readUInt32BE(4)
  const ssrc = buf.readUInt32BE(8)
  let offset = 12 + csrcCount * 4
  if (hasExtension) {
    if (buf.length < offset + 4) return null
    const extensionLength = buf.readUInt16BE(offset + 2)
    offset += 4 + extensionLength * 4
  }
  if (offset > buf.length) return null
  return { payloadType, sequenceNumber, timestamp, ssrc, marker, payload: buf.subarray(offset) }
}

/** Rewrite ssrc and payload type so werift's sender and the browser agree on the stream. */
export function rewriteRtp(packet: Buffer, ssrc: number, payloadType: number): Buffer {
  const out = Buffer.from(packet)
  if (out.length < 12) return out
  out[1] = (out[1] & 0x80) | (payloadType & 0x7f)
  out.writeUInt32BE(ssrc >>> 0, 8)
  return out
}

export function findFreeUdpPort(start = 41000, end = 41100): Promise<number> {
  return new Promise((resolve, reject) => {
    let port = start
    const attempt = () => {
      if (port > end) {
        reject(new Error('no free UDP port'))
        return
      }
      const sock = dgram.createSocket('udp4')
      sock.once('error', () => {
        sock.close()
        port += 1
        attempt()
      })
      sock.once('listening', () => {
        const chosen = (sock.address() as { port: number }).port
        sock.close(() => resolve(chosen))
      })
      sock.bind(port, '127.0.0.1')
    }
    attempt()
  })
}

export type ParamSets = { sps: Buffer; pps: Buffer; profileLevelId: string }

/** Read the coded picture size straight from the SPS. No guessing. */
export function dimensionsFromSps(sps: Buffer): { width: number; height: number } | null {
  try {
    const rbsp: number[] = []
    for (let i = 0; i < sps.length; i++) {
      if (i >= 3 && sps[i] === 0x03 && sps[i - 1] === 0x00 && sps[i - 2] === 0x00) continue
      rbsp.push(sps[i])
    }
    let bit = 0
    const readBit = () => {
      const byte = rbsp[Math.floor(bit / 8)]
      const value = (byte >> (7 - (bit % 8))) & 1
      bit += 1
      return value
    }
    const readBits = (count: number) => {
      let value = 0
      for (let i = 0; i < count; i++) value = (value << 1) | readBit()
      return value
    }
    const readUe = () => {
      let zeros = 0
      while (readBit() === 0 && zeros < 32) zeros += 1
      if (zeros === 0) return 0
      return (1 << zeros) - 1 + readBits(zeros)
    }

    readBits(8) // NAL header
    const profile = readBits(8)
    readBits(8) // constraint flags
    readBits(8) // level
    readUe() // sps id
    const highProfiles = [100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135]
    if (highProfiles.includes(profile)) {
      const chroma = readUe()
      if (chroma === 3) readBit()
      readUe() // bit_depth_luma_minus8
      readUe() // bit_depth_chroma_minus8
      readBit() // qpprime
      if (readBit() === 1) {
        // Scaling lists: skip 8 or 12 lists of 16 signed values.
        const count = chroma !== 3 ? 8 : 12
        for (let i = 0; i < count; i++) {
          if (readBit() === 0) continue
          let lastScale = 8
          let nextScale = 8
          const size = i < 6 ? 16 : 64
          for (let j = 0; j < size; j++) {
            if (nextScale !== 0) {
              const delta = readUe()
              nextScale = (lastScale + delta + 256) % 256
            }
            lastScale = nextScale === 0 ? lastScale : nextScale
          }
        }
      }
    }
    readUe() // log2_max_frame_num_minus4
    const pocType = readUe()
    if (pocType === 0) readUe()
    else if (pocType === 1) {
      readBit()
      readUe()
      readUe()
      const count = readUe()
      for (let i = 0; i < count; i++) readUe()
    }
    readUe() // max_num_ref_frames
    readBit() // gaps_in_frame_num_allowed
    const widthMbs = readUe() + 1
    const heightMapUnits = readUe() + 1
    const frameMbsOnly = readBit()
    if (frameMbsOnly === 0) readBit() // mb_adaptive_frame_field_flag
    readBit() // direct_8x8_inference
    // optional cropping is skipped: the coded size is what the decoder outputs
    return {
      width: widthMbs * 16,
      height: (frameMbsOnly === 1 ? 1 : 2) * heightMapUnits * 16,
    }
  } catch {
    return null
  }
}

export function profileLevelIdFromSps(sps: Buffer): string {
  if (sps.length < 4) return '42e01f'
  return Buffer.from([sps[1], sps[2], sps[3]]).toString('hex')
}

/** H.264 RTP depacketiser: FU-A, STAP-A and single NAL units to Annex B frames. */
export class H264Depacketizer {
  private buffer: Buffer[] = []
  private parameterSets: Buffer[] = []

  push(packet: RtpPacket): Buffer | null {
    const frame = this.decode(packet.payload)
    if (!frame) return null
    this.buffer.push(frame)
    if (!packet.marker) return null
    const parts = this.buffer
    this.buffer = []
    if (parts.length === 0) return null
    const accessUnit = Buffer.concat(parts)
    // Parameter sets must lead an IDR or a decoder that joins late cannot start.
    if (this.isIdr(accessUnit) && this.parameterSets.length > 0) {
      return Buffer.concat([...this.parameterSets.map((p) => Buffer.concat([Buffer.from([0, 0, 0, 1]), p])), accessUnit])
    }
    return accessUnit
  }

  private decode(payload: Buffer): Buffer | null {
    if (payload.length === 0) return null
    const nalType = payload[0] & 0x1f
    if (nalType === 24) {
      const out: Buffer[] = []
      let p = 1
      while (p + 2 <= payload.length) {
        const len = payload.readUInt16BE(p)
        p += 2
        if (len <= 0 || p + len > payload.length) break
        const nal = payload.subarray(p, p + len)
        this.remember(nal)
        out.push(Buffer.concat([Buffer.from([0, 0, 0, 1]), nal]))
        p += len
      }
      return out.length ? Buffer.concat(out) : null
    }
    if (nalType === 28) {
      if (payload.length < 3) return null
      const fuHeader = payload[1]
      const start = (fuHeader & 0x80) !== 0
      const end = (fuHeader & 0x40) !== 0
      const reconstructed = Buffer.concat([Buffer.from([(payload[0] & 0xe0) | (fuHeader & 0x1f)]), payload.subarray(2)])
      if (start) this.fragments = [reconstructed]
      else this.fragments.push(reconstructed)
      if (!end) return null
      const nal = Buffer.concat(this.fragments)
      this.fragments = []
      this.remember(nal)
      return Buffer.concat([Buffer.from([0, 0, 0, 1]), nal])
    }
    this.remember(payload)
    return Buffer.concat([Buffer.from([0, 0, 0, 1]), payload])
  }

  private fragments: Buffer[] = []

  private remember(nal: Buffer): void {
    const type = nal[0] & 0x1f
    if (type === 7) {
      this.sps = nal
      this.parameterSets = [this.sps, ...(this.pps ? [this.pps] : [])]
    } else if (type === 8) {
      this.pps = nal
      this.parameterSets = [...(this.sps ? [this.sps] : []), this.pps]
    }
  }

  sps: Buffer | null = null
  pps: Buffer | null = null

  private isIdr(au: Buffer): boolean {
    let p = 0
    while (p + 4 < au.length) {
      if (au[p] === 0 && au[p + 1] === 0 && au[p + 2] === 0 && au[p + 3] === 1) {
        const type = au[p + 4] & 0x1f
        if (type === 5) return true
        p += 4
      } else p += 1
    }
    return false
  }
}

export class RtpListener {
  private socket: dgram.Socket | null = null
  paramSets: ParamSets | null = null
  packets = 0
  bytes = 0
  onPacket: ((p: RtpPacket) => void) | null = null

  constructor(
    readonly port: number,
    private readonly log: Log,
  ) {}

  start(): Promise<void> {
    return new Promise((resolve, reject) => {
      const sock = dgram.createSocket({ type: 'udp4', recvBufferSize: 8 * 1024 * 1024 })
      this.socket = sock
      sock.once('error', (err) => {
        this.log.error(`rtp socket error: ${err.message}`)
        reject(err)
      })
      sock.on('message', (msg) => this.handle(msg))
      sock.bind(this.port, '127.0.0.1', () => resolve())
    })
  }

  private handle(msg: Buffer): void {
    const packet = parseRtp(msg)
    if (!packet) return
    this.packets += 1
    this.bytes += msg.length
    if (!this.paramSets) this.extractParamSets(packet.payload)
    this.onPacket?.(packet)
  }

  private extractParamSets(payload: Buffer): void {
    if (payload.length === 0) return
    const type = payload[0] & 0x1f
    if (type === 24) {
      let p = 1
      let sps: Buffer | null = null
      let pps: Buffer | null = null
      while (p + 2 <= payload.length) {
        const len = payload.readUInt16BE(p)
        p += 2
        if (len <= 0 || p + len > payload.length) break
        const nal = payload.subarray(p, p + len)
        const nt = nal[0] & 0x1f
        if (nt === 7) sps = nal
        if (nt === 8) pps = nal
        p += len
      }
      if (sps && pps) {
        this.paramSets = { sps, pps, profileLevelId: profileLevelIdFromSps(sps) }
      }
    } else if (type === 7) {
      this.paramSets = { sps: payload, pps: Buffer.alloc(0), profileLevelId: profileLevelIdFromSps(payload) }
    } else if (type === 8 && this.paramSets && this.paramSets.pps.length === 0) {
      this.paramSets = { ...this.paramSets, pps: payload }
    }
  }

  stop(): void {
    this.socket?.close()
    this.socket = null
  }
}
