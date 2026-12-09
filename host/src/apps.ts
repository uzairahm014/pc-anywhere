import { execFile, spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import type { Helper } from './helper.js'
import type { Log } from './logger.js'
import { id } from './util.js'

export type InstalledApp = {
  name: string
  version: string
  publisher: string
  location: string
  uninstall: string
  source: 'registry' | 'start-menu'
  wingetId?: string
}

export type RunningApp = {
  pid: number
  name: string
  title: string
  memoryMb: number
}

export type Job = {
  id: string
  kind: 'install' | 'uninstall' | 'search'
  target: string
  status: 'running' | 'done' | 'failed' | 'cancelled'
  output: string[]
  startedAt: number
  finishedAt: number | null
  exitCode: number | null
}

function ps(script: string, timeout = 20_000): Promise<string> {
  const encoded = Buffer.from(script, 'utf16le').toString('base64')
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true, timeout, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout) => resolve(err ? '' : String(stdout)),
    )
  })
}

const UNINSTALL_SCRIPT = `
$paths = @(
 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
 'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
 'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
)
$apps = @()
foreach ($p in $paths) {
  Get-ItemProperty $p -ErrorAction SilentlyContinue | ForEach-Object {
    if ($_.DisplayName -and -not $_.SystemComponent) {
      $apps += [pscustomobject]@{
        name = [string]$_.DisplayName
        version = [string]$_.DisplayVersion
        publisher = [string]$_.Publisher
        location = [string]$_.InstallLocation
        uninstall = [string]$_.UninstallString
        icon = [string]$_.DisplayIcon
      }
    }
  }
}
$apps | Sort-Object name -Unique | ConvertTo-Json -Compress -Depth 3
`

const START_MENU_SCRIPT = `
$dirs = @(
 "$env:ProgramData\\Microsoft\\Windows\\Start Menu\\Programs",
 "$env:APPDATA\\Microsoft\\Windows\\Start Menu\\Programs"
)
$out = @()
foreach ($d in $dirs) {
  if (Test-Path $d) {
    Get-ChildItem -Path $d -Recurse -Include *.lnk,*.url -ErrorAction SilentlyContinue | ForEach-Object {
      $out += [pscustomobject]@{ name = $_.BaseName; path = $_.FullName }
    }
  }
}
$out | ConvertTo-Json -Compress -Depth 3
`

const RUNNING_SCRIPT = `
Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -ne '' } |
  Select-Object -First 120 @{n='pid';e={$_.Id}}, @{n='name';e={$_.ProcessName}}, @{n='title';e={$_.MainWindowTitle}}, @{n='memoryMb';e={[math]::Round($_.WorkingSet64/1MB)}} |
  ConvertTo-Json -Compress -Depth 3
`

export class AppService {
  private cache: { at: number; apps: InstalledApp[] } | null = null
  private readonly jobs = new Map<string, Job>()

  constructor(
    private readonly helper: Helper,
    private readonly log: Log,
  ) {}

  async installed(force = false): Promise<InstalledApp[]> {
    if (!force && this.cache && Date.now() - this.cache.at < 5 * 60 * 1000) return this.cache.apps
    const [registryOut, menuOut] = await Promise.all([ps(UNINSTALL_SCRIPT), ps(START_MENU_SCRIPT)])
    const apps: InstalledApp[] = []
    const seen = new Set<string>()
    try {
      const list = JSON.parse(registryOut || '[]') as Array<Record<string, string>>
      for (const item of Array.isArray(list) ? list : [list]) {
        const name = (item.name ?? '').trim()
        if (!name) continue
        const key = `${name}|${item.version ?? ''}`
        if (seen.has(key)) continue
        seen.add(key)
        let location = item.location ?? ''
        if (!location && item.icon) location = path.dirname(item.icon.replace(/"/g, '').split(',')[0])
        apps.push({
          name,
          version: item.version ?? '',
          publisher: item.publisher ?? '',
          location,
          uninstall: item.uninstall ?? '',
          source: 'registry',
        })
      }
    } catch (err) {
      this.log.warn('registry app list failed', String(err))
    }
    try {
      const menu = JSON.parse(menuOut || '[]') as Array<Record<string, string>>
      for (const item of Array.isArray(menu) ? menu : [menu]) {
        const name = (item.name ?? '').trim()
        if (!name || seen.has(`menu|${name}`)) continue
        seen.add(`menu|${name}`)
        if (apps.some((a) => a.name.toLowerCase() === name.toLowerCase())) continue
        apps.push({
          name,
          version: '',
          publisher: 'Start menu',
          location: item.path ?? '',
          uninstall: '',
          source: 'start-menu',
        })
      }
    } catch (err) {
      this.log.warn('start menu list failed', String(err))
    }
    apps.sort((a, b) => a.name.localeCompare(b.name))
    this.cache = { at: Date.now(), apps }
    return apps
  }

  async running(): Promise<RunningApp[]> {
    const out = await ps(RUNNING_SCRIPT)
    try {
      const list = JSON.parse(out || '[]') as Array<Record<string, unknown>>
      return (Array.isArray(list) ? list : [list]).map((row) => ({
        pid: Number(row.pid) || 0,
        name: String(row.name ?? ''),
        title: String(row.title ?? ''),
        memoryMb: Number(row.memoryMb) || 0,
      }))
    } catch {
      return []
    }
  }

  /** Launch exactly what Windows would launch: a shortcut, an exe, or a shell: target. */
  async launch(target: string, args = '', elevated = false): Promise<{ pid: number }> {
    const op = elevated ? 'elevated' : 'launch'
    const res = await this.helper.call(op, { path: target, args })
    const pid = Number(res.pid ?? 0)
    this.log.info(`launch ${target} (pid ${pid}${elevated ? ', elevated' : ''})`)
    return { pid }
  }

  async close(pid: number): Promise<void> {
    await new Promise<void>((resolve) => {
      execFile('taskkill', ['/PID', String(pid), '/T'], { windowsHide: true, timeout: 8000 }, () => resolve())
    })
  }

  async closeName(name: string): Promise<void> {
    await new Promise<void>((resolve) => {
      execFile('taskkill', ['/IM', name, '/T'], { windowsHide: true, timeout: 8000 }, () => resolve())
    })
  }

  async wingetSearch(query: string): Promise<string> {
    return new Promise((resolve) => {
      execFile(
        'winget',
        ['search', query, '--accept-source-agreements', '--disable-interactivity'],
        { windowsHide: true, timeout: 30_000, maxBuffer: 4 * 1024 * 1024 },
        (_err, stdout) => resolve(String(stdout ?? '')),
      )
    })
  }

  /** Install or uninstall through winget. Output streams to the job; nothing is silent. */
  install(kind: 'install' | 'uninstall', target: string): Job {
    const job: Job = {
      id: id(8),
      kind,
      target,
      status: 'running',
      output: [],
      startedAt: Date.now(),
      finishedAt: null,
      exitCode: null,
    }
    this.jobs.set(job.id, job)
    const args =
      kind === 'install'
        ? ['install', '--id', target, '--exact', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity']
        : ['uninstall', '--id', target, '--exact', '--accept-source-agreements', '--disable-interactivity']
    const proc: ChildProcess = spawn('winget', args, { windowsHide: true })
    const collect = (chunk: Buffer) => {
      const text = chunk.toString()
      job.output.push(text.replace(/\r/g, ''))
      if (job.output.length > 500) job.output.shift()
    }
    proc.stdout?.on('data', collect)
    proc.stderr?.on('data', collect)
    proc.on('exit', (code) => {
      job.status = code === 0 ? 'done' : 'failed'
      job.exitCode = code
      job.finishedAt = Date.now()
      this.cache = null
      this.log.info(`winget ${kind} ${target} exited ${code}`)
    })
    proc.on('error', (err) => {
      job.status = 'failed'
      job.output.push(`winget error: ${err.message}`)
      job.finishedAt = Date.now()
    })
    this.jobs.set(job.id + ':proc', { ...job, id: job.id }) // keep map shape stable
    ;(job as unknown as { proc?: ChildProcess }).proc = proc
    return job
  }

  job(jobId: string): Job | null {
    return this.jobs.get(jobId) ?? null
  }

  cancelJob(jobId: string): boolean {
    const job = this.jobs.get(jobId)
    if (!job) return false
    const proc = (job as unknown as { proc?: ChildProcess }).proc
    proc?.kill()
    job.status = 'cancelled'
    job.finishedAt = Date.now()
    return true
  }

  async runInstaller(filePath: string, elevated: boolean): Promise<{ pid: number }> {
    if (!fs.existsSync(filePath)) throw new Error('installer not found')
    return this.launch(filePath, '', elevated)
  }

  /** Run the program that the registry lists as this app's uninstaller. */
  async uninstallLocal(uninstallString: string): Promise<{ pid: number }> {
    const command = uninstallString.trim().replace(/^"|"$/g, '')
    if (!command) throw new Error('this app has no uninstall command')
    const quote = command.match(/^("[^"]+"|[^\s]+)(?:\s+(.*))?$/)
    if (!quote) throw new Error('could not read the uninstall command')
    const file = quote[1].replace(/^"/, '').replace(/"$/, '')
    const args = quote[2] ?? ''
    if (!fs.existsSync(file)) throw new Error(`uninstaller not found: ${file}`)
    this.log.info(`uninstall ${file} ${args}`)
    const result = await this.helper.call('launch', { path: file, args })
    return { pid: Number(result.pid ?? 0) }
  }
}
