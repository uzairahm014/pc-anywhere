import { RTCPeerConnection, RTCRtpCodecParameters, type RTCRtpSender } from 'werift'
import type { Log } from './logger.js'
import type { ParamSets } from './rtp.js'

export type AnswerResult = {
  sdp: string
  videoPayloadType: number
  audioPayloadType: number | null
}

function findPayloadType(sdp: string, encoding: string, clockRate: number): number | null {
  const re = new RegExp(`a=rtpmap:(\\d+) ${encoding}/${clockRate}`, 'i')
  const match = sdp.match(re)
  return match ? Number(match[1]) : null
}

/**
 * WebRTC answerer built on werift. The browser is always the offerer, so this
 * class only produces answers. Media comes from ffmpeg over loopback RTP and is
 * re-sent as SRTP, which keeps the stream encrypted and browser-native.
 */
export class WebRtcPeer {
  pc: RTCPeerConnection | null = null
  private videoSender: RTCRtpSender | null = null
  private audioSender: RTCRtpSender | null = null
  videoPayloadType = 96
  audioPayloadType: number | null = null
  /** Packets of the phone microphone. They arrive as a second audio track. */
  micPackets = 0
  micBytes = 0
  onMicPacket: ((bytes: number) => void) | null = null
  private connected = false

  constructor(
    private readonly log: Log,
    private readonly iceServers: Array<{ urls: string; username?: string; credential?: string }>,
  ) {}

  get isConnected(): boolean {
    return this.connected
  }

  get videoSsrc(): number {
    return this.videoSender?.ssrc ?? 0
  }

  async answer(
    offerSdp: string,
    paramSets: ParamSets | null,
    audio: boolean,
  ): Promise<AnswerResult> {
    await this.close()
    const videoPt = findPayloadType(offerSdp, 'H264', 90000)
    if (videoPt === null) {
      throw new Error('The browser does not offer H.264 over WebRTC. Use compatibility mode instead.')
    }
    const opusPt = audio ? findPayloadType(offerSdp, 'opus', 48000) : null

    const fmtpParts = ['packetization-mode=1', 'level-asymmetry-allowed=1']
    if (paramSets) {
      fmtpParts.push(`profile-level-id=${paramSets.profileLevelId}`)
      fmtpParts.push(
        `sprop-parameter-sets=${paramSets.sps.toString('base64')},${paramSets.pps.toString('base64')}`,
      )
    } else {
      fmtpParts.push('profile-level-id=42e01f')
    }

    const codecs: Record<string, RTCRtpCodecParameters[]> = {
      video: [
        new RTCRtpCodecParameters({
          mimeType: 'video/H264',
          clockRate: 90000,
          payloadType: videoPt,
          parameters: fmtpParts.join(';'),
          rtcpFeedback: [
            { type: 'nack' },
            { type: 'nack', parameter: 'pli' },
            { type: 'goog-remb' },
            { type: 'transport-cc' },
          ],
        }),
      ],
    }
    if (opusPt) {
      codecs.audio = [
        new RTCRtpCodecParameters({
          mimeType: 'audio/opus',
          clockRate: 48000,
          channels: 2,
          payloadType: opusPt,
          rtcpFeedback: [{ type: 'transport-cc' }],
        }),
      ]
    }

    const pc = new RTCPeerConnection({
      codecs,
      iceServers: this.iceServers.map((s) => ({
        urls: s.urls,
        username: s.username,
        credential: s.credential,
      })),
      iceUseIpv4: true,
      iceUseIpv6: false,
      icePortRange: [42000, 42100],
    })
    this.pc = pc

    pc.connectionStateChange.subscribe((state) => {
      this.log.info(`webrtc state: ${state}`)
      this.connected = state === 'connected'
      if (state === 'failed' || state === 'closed') this.connected = false
    })

    // The answer must list the same m-lines in the same order as the offer. A browser that sends
    // the phone microphone offers a second audio line that it sends, so it gets a receive line.
    const offeredAudioLines = (offerSdp.match(/^m=audio /gm) ?? []).length
    const videoTransceiver = pc.addTransceiver('video', { direction: 'sendonly' })
    this.videoSender = videoTransceiver.sender
    if (audio && opusPt) {
      const audioTransceiver = pc.addTransceiver('audio', { direction: 'sendonly' })
      this.audioSender = audioTransceiver.sender
    }
    if (offeredAudioLines > (audio && opusPt ? 1 : 0)) {
      pc.addTransceiver('audio', { direction: 'recvonly' })
      pc.onTrack.subscribe((track) => {
        if (track.kind !== 'audio') return
        this.log.info('phone microphone track arrived')
        track.onReceiveRtp.subscribe((packet) => {
          this.micPackets += 1
          this.micBytes += packet.payload.length
          this.onMicPacket?.(packet.payload.length)
        })
      })
    }

    await pc.setRemoteDescription({ type: 'offer', sdp: offerSdp })
    const answer = await pc.createAnswer()
    await pc.setLocalDescription(answer)
    const localSdp = pc.localDescription?.sdp ?? ''
    this.videoPayloadType = videoPt
    this.audioPayloadType = opusPt
    this.log.info(`webrtc answer ready (h264 pt ${videoPt}${opusPt ? `, opus pt ${opusPt}` : ''})`)
    return { sdp: localSdp, videoPayloadType: videoPt, audioPayloadType: opusPt }
  }

  async pushVideo(rtp: Buffer): Promise<void> {
    if (!this.videoSender || !this.connected) return
    try {
      await this.videoSender.sendRtp(rtp)
    } catch (err) {
      this.log.debug(`video send failed: ${String(err)}`)
    }
  }

  async pushAudio(rtp: Buffer): Promise<void> {
    if (!this.audioSender || !this.connected) return
    try {
      await this.audioSender.sendRtp(rtp)
    } catch (err) {
      this.log.debug(`audio send failed: ${String(err)}`)
    }
  }

  async close(): Promise<void> {
    this.connected = false
    this.videoSender = null
    this.audioSender = null
    if (this.pc) {
      try {
        await this.pc.close()
      } catch {
        /* already closed */
      }
      this.pc = null
    }
  }
}
