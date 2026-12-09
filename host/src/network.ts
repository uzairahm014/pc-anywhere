import os from 'node:os'
import fs from 'node:fs'
import { execFile } from 'node:child_process'
import path from 'node:path'

export type TailscaleState = {
  installed: boolean
  running: boolean
  dnsName: string | null
  ips: string[]
  hostName: string | null
  online: boolean
}

const TS_PATHS = [
  'C:\\Program Files\\Tailscale\\tailscale.exe',
  'C:\\Program Files (x86)\\Tailscale\\tailscale.exe',
]

export function tailscaleBinary(): string | null {
  for (const p of TS_PATHS) if (fs.existsSync(p)) return p
  const fromPath = process.env.PATH?.split(';').map((d) => path.join(d, 'tailscale.exe')).find((p) => fs.existsSync(p))
  return fromPath ?? null
}

function run(bin: string, args: string[], timeout = 15_000): Promise<{ ok: boolean; out: string; err: string }> {
  return new Promise((resolve) => {
    execFile(bin, args, { windowsHide: true, timeout, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ ok: !err, out: String(stdout ?? ''), err: String(stderr ?? err?.message ?? '') })
    })
  })
}

export async function tailscaleStatus(): Promise<TailscaleState> {
  const bin = tailscaleBinary()
  if (!bin) return { installed: false, running: false, dnsName: null, ips: [], hostName: null, online: false }
  const res = await run(bin, ['status', '--json'])
  if (!res.ok) return { installed: true, running: false, dnsName: null, ips: [], hostName: null, online: false }
  try {
    const data = JSON.parse(res.out) as {
      BackendState?: string
      TailscaleIPs?: string[]
      Self?: { DNSName?: string; HostName?: string; Online?: boolean }
    }
    const dns = data.Self?.DNSName ? data.Self.DNSName.replace(/\.$/, '') : null
    return {
      installed: true,
      running: data.BackendState === 'Running',
      dnsName: dns,
      ips: (data.TailscaleIPs ?? []).filter((ip) => !ip.includes(':')),
      hostName: data.Self?.HostName ?? null,
      online: Boolean(data.Self?.Online),
    }
  } catch {
    return { installed: true, running: false, dnsName: null, ips: [], hostName: null, online: false }
  }
}

export type Address = { url: string; kind: 'lan' | 'tailscale' | 'loopback' | 'tunnel'; trusted: boolean }

export function lanAddresses(): string[] {
  const out: string[] = []
  const ifaces = os.networkInterfaces()
  for (const name of Object.keys(ifaces)) {
    for (const addr of ifaces[name] ?? []) {
      if (addr.family === 'IPv4' && !addr.internal) out.push(addr.address)
    }
  }
  return out.sort((a, b) => (a.startsWith('169.254') ? 1 : b.startsWith('169.254') ? -1 : 0))
}

/** Ordered list of ways a phone can reach this host, best first. */
export function reachableAddresses(opts: {
  httpsPort: number
  tailscale: TailscaleState
  tunnelUrl: string | null
  tailscaleServe?: boolean
}): Address[] {
  const list: Address[] = []
  const seen = new Set<string>()
  const add = (url: string, kind: Address['kind'], trusted: boolean) => {
    if (seen.has(url)) return
    seen.add(url)
    list.push({ url, kind, trusted })
  }
  if (opts.tunnelUrl) add(opts.tunnelUrl, 'tunnel', true)
  if (opts.tailscale.dnsName) {
    // Tailscale Serve publishes a real certificate on port 443 for this name.
    add(opts.tailscaleServe ? `https://${opts.tailscale.dnsName}` : `https://${opts.tailscale.dnsName}:${opts.httpsPort}`, 'tailscale', Boolean(opts.tailscaleServe))
  }
  for (const ip of opts.tailscale.ips) add(`https://${ip}:${opts.httpsPort}`, 'tailscale', false)
  for (const ip of lanAddresses()) add(`https://${ip}:${opts.httpsPort}`, 'lan', false)
  return list
}

export async function tailscaleLoginUrl(): Promise<string | null> {
  const bin = tailscaleBinary()
  if (!bin) return null
  const res = await run(bin, ['status', '--json'])
  try {
    const data = JSON.parse(res.out) as { AuthURL?: string }
    return data.AuthURL || null
  } catch {
    return null
  }
}

/** `tailscale serve` gives a real certificate on https://<name>.ts.net:443. */
export async function tailscaleServeEnabled(): Promise<boolean> {
  const bin = tailscaleBinary()
  if (!bin) return false
  const res = await run(bin, ['serve', 'status'])
  return res.ok && /443/.test(res.out) && !/no serve config/i.test(res.out)
}

export async function enableTailscaleServe(httpPort: number): Promise<{ ok: boolean; detail: string }> {
  const bin = tailscaleBinary()
  if (!bin) return { ok: false, detail: 'Tailscale is not installed' }
  const res = await run(bin, ['serve', '--bg', '--https=443', `http://127.0.0.1:${httpPort}`], 45_000)
  return { ok: res.ok, detail: (res.out || res.err).trim().slice(0, 400) }
}

export function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const net = require('node:net') as typeof import('node:net')
    const srv = net.createServer()
    srv.once('error', () => resolve(false))
    srv.once('listening', () => srv.close(() => resolve(true)))
    srv.listen(port, '0.0.0.0')
  })
}
