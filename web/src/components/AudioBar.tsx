import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'

/**
 * The sound of the PC, on the phone. The host sends its sound as Opus over the same WebRTC link as
 * the picture, so this bar only changes the phone side: it mutes the element, sets the volume, and
 * reads the level of the sound that really arrives to say whether there is any.
 */
export function AudioBar({
  video,
  ready,
  paused,
  probe,
}: {
  video: React.RefObject<HTMLVideoElement | null>
  ready: boolean
  paused: boolean
  probe?: () => Promise<number>
}) {
  const [muted, setMuted] = useState(false)
  const [volume, setVolume] = useState(100)
  const [level, setLevel] = useState(0)
  const [tracks, setTracks] = useState(0)
  const [note, setNote] = useState<string | null>(null)
  const peak = useRef(0)
  const built = useRef(false)
  const gainRef = useRef<GainNode | null>(null)
  // The level of the sound on the wire, from the WebRTC receiver. A phone with no speaker, or a
  // page where the sound is not rendered, still reports the truth here.
  const wireLevel = useRef(0)

  // One analyser for the life of the bar. A second one on the same element would throw.
  useEffect(() => {
    const element = video.current
    if (!element || !ready || built.current) return
    let ctx: AudioContext | null = null
    let frame = 0
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      ctx = new Ctx()
      const source = ctx.createMediaElementSource(element)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 512
      // The analyser sits before the gain, so the bar still measures the sound while muted, and
      // the gain is what really silences the phone.
      const gain = ctx.createGain()
      gain.gain.value = element.muted ? 0 : element.volume
      source.connect(analyser)
      analyser.connect(gain)
      gain.connect(ctx.destination)
      gainRef.current = gain
      const data = new Uint8Array(analyser.fftSize)
      const tick = () => {
        analyser.getByteTimeDomainData(data)
        let high = 0
        for (const value of data) high = Math.max(high, Math.abs(value - 128) / 128)
        peak.current = high
        frame = requestAnimationFrame(tick)
      }
      tick()
      built.current = true
      setNote(null)
    } catch (err) {
      setNote(`This browser cannot measure the sound: ${(err as Error).message}`)
    }
    // The level redraws 8 times a second, not 60, so the bar does not work the phone hard.
      const timer = window.setInterval(() => setLevel(Math.max(peak.current, wireLevel.current)), 125)
    return () => {
      window.clearInterval(timer)
      cancelAnimationFrame(frame)
      gainRef.current = null
      void ctx?.close().catch(() => undefined)
    }
  }, [ready, video])

  useEffect(() => {
    const element = video.current
    if (!element) return
    const stream = element.srcObject as MediaStream | null
    setTracks(stream ? stream.getAudioTracks().length : 0)
  }, [video, ready])

  useEffect(() => {
    if (!probe) return
    let alive = true
    const timer = window.setInterval(() => {
      void probe().then(
        (value) => {
          if (alive) wireLevel.current = value
        },
        () => undefined,
      )
    }, 250)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [probe])

  const applyMute = (next: boolean) => {
    setMuted(next)
    const element = video.current
    if (element) element.muted = next
    if (gainRef.current) gainRef.current.gain.value = next ? 0 : volume / 100
  }

  const applyVolume = (next: number) => {
    setVolume(next)
    const element = video.current
    if (element) element.volume = next / 100
    if (gainRef.current) gainRef.current.gain.value = muted ? 0 : next / 100
    if (next > 0 && muted) applyMute(false)
  }

  const state = !ready
    ? 'Waiting for the link'
    : paused
      ? 'Paused with the page'
      : tracks === 0
        ? 'No sound track on this link'
        : muted || volume === 0
          ? 'Muted on this phone'
          : level > 0.01
            ? 'Sound playing'
            : 'Silent: nothing is playing on the PC'

  return (
    <div className="audio-bar glass" role="group" aria-label="Sound" data-level={level.toFixed(3)} data-tracks={tracks}>
      <button
        className={`icon-btn ${muted ? 'active' : ''}`}
        onClick={() => applyMute(!muted)}
        aria-label={muted ? 'Unmute' : 'Mute'}
        aria-pressed={muted}
      >
        <Icon name={muted ? 'volume-off' : 'volume'} />
      </button>
      <input
        className="audio-slider"
        type="range"
        min={0}
        max={100}
        step={5}
        value={volume}
        onChange={(event) => applyVolume(Number(event.target.value))}
        aria-label="Volume"
      />
      <span className="audio-state" role="status" aria-live="polite">
        <span className={`dot ${level > 0.01 && !muted && !paused ? 'ok live' : 'warn'}`} />
        {note ?? state}
      </span>
    </div>
  )
}
