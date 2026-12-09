import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const KNOWN_FFMPEG = [
  'C:\\Program Files\\PCAnywhere\\ffmpeg.exe',
  'C:\\ffmpeg\\bin\\ffmpeg.exe',
  'C:\\Program Files\\ffmpeg\\bin\\ffmpeg.exe',
]

function globWingetFfmpeg(): string[] {
  const base = path.join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WinGet', 'Packages')
  const found: string[] = []
  try {
    for (const dir of fs.readdirSync(base)) {
      if (!dir.toLowerCase().includes('ffmpeg')) continue
      const root = path.join(base, dir)
      const stack = [root]
      while (stack.length) {
        const current = stack.pop() as string
        let entries: fs.Dirent[]
        try {
          entries = fs.readdirSync(current, { withFileTypes: true })
        } catch {
          continue
        }
        for (const entry of entries) {
          const full = path.join(current, entry.name)
          if (entry.isDirectory()) stack.push(full)
          else if (entry.name.toLowerCase() === 'ffmpeg.exe') found.push(full)
        }
      }
    }
  } catch {
    /* no winget packages */
  }
  return found
}

function onPath(name: string): string | null {
  const dirs = (process.env.PATH ?? '').split(';').filter(Boolean)
  for (const dir of dirs) {
    const candidate = path.join(dir, name)
    if (fs.existsSync(candidate)) return candidate
  }
  return null
}

/** Prefer a shared build (needed by the NVENC runtime DLLs), then any working ffmpeg. */
export function findFfmpeg(configured: string | null): string | null {
  if (configured && fs.existsSync(configured)) return configured
  const candidates = [...globWingetFfmpeg(), ...KNOWN_FFMPEG]
  const pathHit = onPath('ffmpeg.exe')
  if (pathHit) candidates.push(pathHit)
  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue
    try {
      const out = execFileSync(candidate, ['-hide_banner', '-encoders'], { timeout: 8000, encoding: 'utf8' })
      if (out.includes('h264_nvenc') || out.includes('libx264') || out.includes('h264')) return candidate
    } catch {
      continue
    }
  }
  return null
}

export function ffmpegSupportsNvenc(ffmpeg: string): boolean {
  try {
    const out = execFileSync(ffmpeg, ['-hide_banner', '-encoders'], { timeout: 8000, encoding: 'utf8' })
    return out.includes('h264_nvenc')
  } catch {
    return false
  }
}
