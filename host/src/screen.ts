import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export type ScreenShot = {
  image: string
  width: number
  height: number
  bytes: number
  at: number
}

export type MonitorBox = { x: number; y: number; width: number; height: number }

/** Read the picture size from the JPEG header, so no extra tool is needed. */
function jpegSize(buffer: Buffer): { width: number; height: number } {
  let i = 2
  while (i + 9 < buffer.length) {
    if (buffer[i] !== 0xff) {
      i += 1
      continue
    }
    const marker = buffer[i + 1]
    const length = buffer.readUInt16BE(i + 2)
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: buffer.readUInt16BE(i + 5), width: buffer.readUInt16BE(i + 7) }
    }
    i += 2 + length
  }
  return { width: 0, height: 0 }
}

function shoot(ffmpeg: string, out: string, box: MonitorBox | null): Promise<void> {
  const args = ['-hide_banner', '-loglevel', 'error', '-f', 'gdigrab', '-framerate', '1']
  if (box) args.push('-offset_x', String(box.x), '-offset_y', String(box.y), '-video_size', `${box.width}x${box.height}`)
  // 1600 px wide keeps the picture small enough for a phone on mobile data.
  args.push('-i', 'desktop', '-frames:v', '1', '-vf', 'scale=1600:-2', '-q:v', '4', '-y', out)
  return new Promise((resolve, reject) => {
    execFile(ffmpeg, args, { windowsHide: true, timeout: 20_000 }, (error, _stdout, stderr) => {
      if (error) reject(new Error((stderr || error.message).replace(/\s+/g, ' ').trim().slice(0, 300)))
      else resolve()
    })
  })
}

/**
 * One JPEG of the chosen display, as a data URL the phone can show.
 * ffmpeg already ships with the host, and gdigrab reads the real desktop.
 * A locked PC gives a black picture: Windows hides the desktop, and no app may bypass that.
 */
export async function captureScreen(ffmpeg: string, monitor?: MonitorBox | null): Promise<ScreenShot> {
  if (!ffmpeg) throw new Error('ffmpeg was not found on this PC, so the screen cannot be captured')
  const dir = await mkdtemp(join(tmpdir(), 'pca-shot-'))
  const out = join(dir, 'screen.jpg')
  try {
    const box = monitor && monitor.width > 0 && monitor.height > 0 ? monitor : null
    try {
      await shoot(ffmpeg, out, box)
    } catch (err) {
      // A single-monitor crop can fail on some multi-monitor layouts: fall back to the whole desktop.
      if (!box) throw err
      await shoot(ffmpeg, out, null)
    }
    const jpeg = await readFile(out)
    if (jpeg.length === 0) throw new Error('the capture was empty')
    const size = jpegSize(jpeg)
    return {
      image: `data:image/jpeg;base64,${jpeg.toString('base64')}`,
      width: size.width,
      height: size.height,
      bytes: jpeg.length,
      at: Date.now(),
    }
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined)
  }
}
