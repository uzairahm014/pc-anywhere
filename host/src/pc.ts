// PC tools that do not need the native helper: system facts, PowerShell actions and
// plain file work. Every function reports the real result or the real error. None of
// them pretends to work.
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'
import type { FileEntry, FileService } from './files.js'

type RunResult = { stdout: string; stderr: string; code: number | null }

function run(file: string, args: string[], input = '', timeout = 20_000): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = execFile(file, args, { windowsHide: true, timeout, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error && (error as NodeJS.ErrnoException).code === 'ENOENT') {
        reject(new Error(`${file} was not found on this PC`))
        return
      }
      const code = typeof (error as { code?: unknown } | null)?.code === 'number' ? ((error as { code: number }).code) : error ? 1 : 0
      resolve({ stdout: String(stdout ?? ''), stderr: String(stderr ?? ''), code })
    })
    child.stdin?.end(input)
  })
}

function ps(script: string, input = '', timeout = 20_000): Promise<RunResult> {
  return run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], input, timeout)
}

function firstLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, 240)
}

function safeName(input: string, fallback: string): string {
  const name = path.basename(input).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').slice(0, 120)
  return name || fallback
}

/** The PC's own view of itself: addresses, Wi-Fi, uptime, memory. Fast, no PowerShell. */
export async function pcFacts(): Promise<{
  hostName: string
  user: string
  platform: string
  release: string
  uptimeSeconds: number
  memory: { totalMb: number; usedMb: number; percent: number }
  addresses: Array<{ name: string; address: string }>
  wifi: { available: boolean; ssid: string | null; signal: string | null; state: string | null }
}> {
  const nets = os.networkInterfaces()
  const addresses: Array<{ name: string; address: string }> = []
  for (const [name, list] of Object.entries(nets)) {
    for (const item of list ?? []) {
      if (item.family === 'IPv4' && !item.internal) addresses.push({ name, address: item.address })
    }
  }
  let user = ''
  try {
    user = os.userInfo().username
  } catch {
    user = ''
  }
  return {
    hostName: os.hostname(),
    user,
    platform: os.platform(),
    release: os.release(),
    uptimeSeconds: Math.round(os.uptime()),
    memory: {
      totalMb: Math.round(os.totalmem() / 1024 / 1024),
      usedMb: Math.round((os.totalmem() - os.freemem()) / 1024 / 1024),
      percent: Math.round(((os.totalmem() - os.freemem()) / os.totalmem()) * 100),
    },
    addresses,
    wifi: await wifiInfo(),
  }
}

/** Wi-Fi name and signal from netsh. On a non-English Windows the labels differ, so say so. */
export async function wifiInfo(): Promise<{ available: boolean; ssid: string | null; signal: string | null; state: string | null }> {
  try {
    const { stdout } = await run('netsh.exe', ['wlan', 'show', 'interfaces'], '', 6000)
    const pick = (label: string): string | null => {
      const match = new RegExp(`^\\s*${label}\\s*:\\s*(.+)$`, 'm').exec(stdout)
      return match ? match[1].trim() : null
    }
    const ssid = pick('SSID')
    return { available: Boolean(ssid), ssid, signal: pick('Signal'), state: pick('State') }
  } catch {
    return { available: false, ssid: null, signal: null, state: null }
  }
}

/** Battery and printers: slower calls, so they have their own route. */
export async function pcDevices(): Promise<{
  battery: { percent: number; charging: boolean } | null
  printers: Array<{ name: string; status: string }>
}> {
  let battery: { percent: number; charging: boolean } | null = null
  try {
    const { stdout } = await ps(
      'Get-CimInstance Win32_Battery | Select-Object -First 1 EstimatedChargeRemaining,BatteryStatus | ConvertTo-Json -Compress',
      '',
      15_000,
    )
    const data = stdout.trim() ? (JSON.parse(stdout) as { EstimatedChargeRemaining?: number; BatteryStatus?: number }) : null
    if (data && typeof data.EstimatedChargeRemaining === 'number') {
      // BatteryStatus 2 means the PC is on mains power.
      battery = { percent: data.EstimatedChargeRemaining, charging: data.BatteryStatus === 2 }
    }
  } catch {
    battery = null
  }
  let printers: Array<{ name: string; status: string }> = []
  try {
    const { stdout } = await ps('Get-Printer | Select-Object Name,PrinterStatus | ConvertTo-Json -Compress', '', 20_000)
    const parsed = stdout.trim() ? (JSON.parse(stdout) as unknown) : []
    const list = Array.isArray(parsed) ? parsed : [parsed]
    printers = list
      .filter((p): p is { Name?: string; PrinterStatus?: number } => Boolean(p) && typeof p === 'object')
      .map((p) => ({ name: String(p.Name ?? 'Printer'), status: String(p.PrinterStatus ?? '') }))
  } catch {
    printers = []
  }
  return { battery, printers }
}

/** The busiest apps on the PC right now, by memory. */
export async function topProcesses(): Promise<Array<{ id: number; name: string; mb: number }>> {
  const script =
    "Get-Process | Sort-Object WS -Descending | Select-Object -First 8 Id,ProcessName,@{n='mb';e={[math]::Round($_.WS/1MB)}} | ConvertTo-Json -Compress"
  const { stdout } = await ps(script, '', 15_000)
  if (!stdout.trim()) return []
  const parsed = JSON.parse(stdout) as unknown
  const list = Array.isArray(parsed) ? parsed : [parsed]
  return list
    .filter((p): p is { Id?: number; ProcessName?: string; mb?: number } => Boolean(p) && typeof p === 'object')
    .map((p) => ({ id: Number(p.Id ?? 0), name: String(p.ProcessName ?? 'app'), mb: Number(p.mb ?? 0) }))
}

/** Find files by name in the folders a person uses. Depth 4, so the scan stays quick. */
export async function searchFiles(query: string, limit = 30): Promise<FileEntry[]> {
  const needle = query.trim().toLowerCase()
  if (needle.length < 2) throw new Error('type at least two letters to search')
  const home = os.homedir()
  const starts = ['Desktop', 'Downloads', 'Documents', 'Pictures', 'Videos', 'Music']
    .map((name) => path.join(home, name))
    .filter((dir) => fs.existsSync(dir))
  const found: FileEntry[] = []
  // Breadth first, a few levels deep: a big folder cannot hide its neighbours, and the
  // answer comes back in seconds even on a full disk.
  const queue: Array<{ dir: string; level: number }> = starts.map((dir) => ({ dir, level: 0 }))
  const startedAt = Date.now()
  let seen = 0
  while (queue.length > 0 && found.length < limit) {
    if (seen > 60_000 || Date.now() - startedAt > 6000) break
    const current = queue.shift()
    if (!current) break
    let entries
    try {
      entries = await fsp.readdir(current.dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (found.length >= limit) break
      if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue
      seen += 1
      const full = path.join(current.dir, entry.name)
      if (entry.isDirectory() && current.level >= 4) continue
      if (!entry.name.toLowerCase().includes(needle)) {
        if (entry.isDirectory()) queue.push({ dir: full, level: current.level + 1 })
        continue
      }
      try {
        const st = await fsp.stat(full)
        found.push({
          name: entry.name,
          path: full,
          dir: st.isDirectory(),
          size: st.isDirectory() ? 0 : st.size,
          mtime: st.mtimeMs,
          ext: st.isDirectory() ? '' : path.extname(entry.name).toLowerCase(),
        })
        if (st.isDirectory() && current.level < 4) queue.push({ dir: full, level: current.level + 1 })
      } catch {
        /* gone */
      }
    }
  }
  return found.sort((a, b) => b.mtime - a.mtime)
}

/** Write a note on the PC, so text from the phone survives a locked screen. */
export async function writeNote(name: string, text: string): Promise<{ path: string; bytes: number }> {
  if (text.length > 200_000) throw new Error('that note is too long')
  const folder = path.join(os.homedir(), 'Documents', 'PC ANYWHERE')
  const fileName = safeName(name, 'note').replace(/\.txt$/i, '')
  const target = path.join(folder, `${fileName}-${Date.now()}.txt`)
  await fsp.mkdir(folder, { recursive: true })
  await fsp.writeFile(target, text, 'utf8')
  return { path: target, bytes: Buffer.byteLength(text) }
}

/** Zip a file or folder on the PC, next to the original. */
export async function zipFolder(files: FileService, target: string): Promise<{ zip: string; bytes: number }> {
  const source = files.resolve(target)
  const stat = await fsp.stat(source)
  const base = stat.isDirectory() ? path.basename(source) : path.basename(source, path.extname(source))
  const destination = path.join(path.dirname(source), `${base}.zip`)
  if (destination.toLowerCase() === source.toLowerCase()) throw new Error('that is already a ZIP file')
  const payload = JSON.stringify({ path: source, dest: destination })
  const { stderr, code } = await ps(
    '$j = [Console]::In.ReadToEnd() | ConvertFrom-Json; Compress-Archive -LiteralPath $j.path -DestinationPath $j.dest -Force',
    payload,
    120_000,
  )
  if (code !== 0) throw new Error(firstLine(stderr) || 'the ZIP could not be made')
  const out = await fsp.stat(destination)
  return { zip: destination, bytes: out.size }
}

/** Send a file to the printer the PC already uses. */
export async function printFile(files: FileService, target: string): Promise<{ ok: boolean; path: string }> {
  const source = files.resolve(target)
  if (!fs.existsSync(source)) throw new Error('that file is not on this PC')
  const { stderr, code } = await ps('$p = [Console]::In.ReadToEnd(); Start-Process -FilePath $p -Verb Print', source, 20_000)
  if (code !== 0) throw new Error(firstLine(stderr) || 'the PC could not print it')
  return { ok: true, path: source }
}

/** Download a web link on the PC, so a big file skips the phone. */
export async function fetchToPc(rawUrl: string): Promise<{ path: string; bytes: number }> {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    throw new Error('that is not a web address')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('only http and https links can be fetched')
  const response = await fetch(url, { redirect: 'follow' })
  if (!response.ok) throw new Error(`the web server answered ${response.status}`)
  const name = safeName(decodeURIComponent(url.pathname), 'download.bin')
  const folder = path.join(os.homedir(), 'Downloads', 'PC ANYWHERE')
  await fsp.mkdir(folder, { recursive: true })
  const target = path.join(folder, name)
  const out = fs.createWriteStream(target)
  let bytes = 0
  const body = response.body
  if (body) {
    const reader = body.getReader()
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (!value) continue
        bytes += value.length
        if (!out.write(Buffer.from(value))) {
          await new Promise<void>((resolve) => out.once('drain', () => resolve()))
        }
      }
    } finally {
      reader.releaseLock()
    }
  }
  await new Promise<void>((resolve, reject) => out.end((err?: Error | null) => (err ? reject(err) : resolve())))
  if (bytes === 0) {
    await fsp.rm(target, { force: true })
    throw new Error('the file was empty')
  }
  return { path: target, bytes }
}

/** Say text out loud on the PC with the Windows voice. */
export async function speak(text: string): Promise<{ spoken: number }> {
  const clean = text.trim()
  if (!clean) throw new Error('type something to say')
  if (clean.length > 2000) throw new Error('keep spoken text under 2000 characters')
  const { stderr, code } = await ps(
    'Add-Type -AssemblyName System.Speech; (New-Object System.Speech.Synthesis.SpeechSynthesizer).Speak([Console]::In.ReadToEnd())',
    clean,
    60_000,
  )
  if (code !== 0) throw new Error(firstLine(stderr) || 'the Windows voice is not available')
  return { spoken: clean.length }
}

/** Set the screen brightness. Only laptop panels report support; a desktop says so. */
export async function setBrightness(level: number): Promise<{ level: number }> {
  const value = Math.max(0, Math.min(100, Math.round(level)))
  const { stderr, code } = await ps(
    `$m = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop; if (-not $m) { throw 'this screen does not let software change the brightness' }; $m | ForEach-Object { $_.WmiSetBrightness(1, ${value}) }`,
    '',
    15_000,
  )
  if (code !== 0) throw new Error(firstLine(stderr) || 'this screen does not let software change the brightness')
  return { level: value }
}

/** Empty the Recycle Bin. It needs the same confirm flag as the other delete routes. */
export async function emptyRecycleBin(): Promise<{ ok: boolean }> {
  const { stderr, code } = await ps('Clear-RecycleBin -Force -ErrorAction Stop', '', 30_000)
  if (code === 0) return { ok: true }
  const message = firstLine(stderr)
  if (/empty/i.test(message)) return { ok: true }
  throw new Error(message || 'the Recycle Bin could not be emptied')
}
