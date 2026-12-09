import os from 'node:os'
import fs from 'node:fs'
import { execFile } from 'node:child_process'
import { statfsSync } from 'node:fs'
import type { Helper } from './helper.js'
import { formatBytes } from './util.js'

export type GpuInfo = {
  name: string
  driver: string
  utilization: number | null
  memoryUsedMb: number | null
  memoryTotalMb: number | null
  encoderSessions: number | null
}

export type MonitorInfo = {
  index: number
  x: number
  y: number
  width: number
  height: number
  primary: boolean
  name: string
}

export type SystemSnapshot = {
  host: {
    name: string
    platform: string
    release: string
    uptimeSeconds: number
    cpu: { model: string; cores: number; usagePercent: number }
    memory: { totalMb: number; usedMb: number; percent: number }
    disks: Array<{ drive: string; totalGb: number; freeGb: number }>
  }
  gpu: GpuInfo | null
  monitors: MonitorInfo[]
  encoders: string[]
  capturedAt: number
}

let lastCpu = cpuTimes()
let lastCpuAt = Date.now()

function cpuTimes(): { idle: number; total: number } {
  let idle = 0
  let total = 0
  for (const cpu of os.cpus()) {
    for (const t of Object.values(cpu.times)) total += t
    idle += cpu.times.idle
  }
  return { idle, total }
}

export function cpuUsage(): number {
  const current = cpuTimes()
  const deltaIdle = current.idle - lastCpu.idle
  const deltaTotal = current.total - lastCpu.total
  lastCpu = current
  lastCpuAt = Date.now()
  if (deltaTotal <= 0) return 0
  return Math.max(0, Math.min(100, Math.round((1 - deltaIdle / deltaTotal) * 100)))
}

function execText(file: string, args: string[], timeout = 4000): Promise<string> {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout, maxBuffer: 1024 * 1024 }, (err, stdout) => {
      resolve(err ? '' : String(stdout))
    })
  })
}

let gpuCache: { at: number; value: GpuInfo | null } = { at: 0, value: null }

export async function gpuInfo(): Promise<GpuInfo | null> {
  // nvidia-smi costs about a second; the phone polls every few seconds.
  if (Date.now() - gpuCache.at < 5000) return gpuCache.value
  const out = await execText('C:\\Windows\\System32\\nvidia-smi.exe', [
    '--query-gpu=name,driver_version,utilization.gpu,memory.used,memory.total,encoder.stats.sessionCount',
    '--format=csv,noheader,nounits',
  ])
  const line = out.trim().split('\n')[0]
  if (!line) return null
  const parts = line.split(',').map((p) => p.trim())
  const num = (v: string | undefined) => {
    const n = Number(v)
    return Number.isFinite(n) ? n : null
  }
  const value: GpuInfo = {
    name: parts[0] ?? 'NVIDIA GPU',
    driver: parts[1] ?? '',
    utilization: num(parts[2]),
    memoryUsedMb: num(parts[3]),
    memoryTotalMb: num(parts[4]),
    encoderSessions: num(parts[5]),
  }
  gpuCache = { at: Date.now(), value }
  return value
}

export function availableEncoders(): string[] {
  const found: string[] = []
  if (process.platform === 'win32') found.push('h264_nvenc', 'hevc_nvenc', 'av1_nvenc')
  return found
}

export function disks(): Array<{ drive: string; totalGb: number; freeGb: number }> {
  const out: Array<{ drive: string; totalGb: number; freeGb: number }> = []
  for (let c = 65; c <= 90; c++) {
    const drive = `${String.fromCharCode(c)}:\\`
    try {
      if (!fs.existsSync(drive)) continue
      const s = statfsSync(drive)
      const total = s.blocks * s.bsize
      const free = s.bavail * s.bsize
      out.push({
        drive,
        totalGb: Math.round(total / 1024 ** 3),
        freeGb: Math.round(free / 1024 ** 3),
      })
    } catch {
      /* skip drives that are not ready */
    }
  }
  return out
}

export async function snapshot(helper: Helper): Promise<SystemSnapshot> {
  const totalMem = os.totalmem()
  const freeMem = os.freemem()
  const usedMem = totalMem - freeMem
  const [gpu, monitors] = await Promise.all([gpuInfo(), helper.monitors()])
  return {
    host: {
      name: os.hostname(),
      platform: `${os.type()} ${os.release()}`,
      release: process.version,
      uptimeSeconds: Math.round(os.uptime()),
      cpu: {
        model: os.cpus()[0]?.model?.trim() ?? 'Unknown CPU',
        cores: os.cpus().length,
        usagePercent: cpuUsage(),
      },
      memory: {
        totalMb: Math.round(totalMem / 1024 / 1024),
        usedMb: Math.round(usedMem / 1024 / 1024),
        percent: Math.round((usedMem / totalMem) * 100),
      },
      disks: disks(),
    },
    gpu,
    monitors,
    encoders: availableEncoders(),
    capturedAt: Date.now(),
  }
}

export function describeLoad(s: SystemSnapshot): string {
  return `CPU ${s.host.cpu.usagePercent}% · RAM ${formatBytes(s.host.memory.usedMb * 1024 * 1024)}`
}

export const lastCpuSampleAt = () => lastCpuAt
