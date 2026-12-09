import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import selfsigned from 'selfsigned'
import { certDir } from './config.js'
import type { Log } from './logger.js'
import { tailscaleBinary } from './network.js'

export type TlsMaterial = { key: string; cert: string; source: string; trusted: boolean }

function readIfExists(file: string | null): string | null {
  if (!file) return null
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return null
  }
}

/** Self-signed certificate for a stable local identity. Phones must trust it once. */
export function selfSigned(host: string, ips: string[]): TlsMaterial {
  const dir = certDir()
  const certFile = path.join(dir, 'self-signed.crt')
  const keyFile = path.join(dir, 'self-signed.key')
  const existingCert = readIfExists(certFile)
  const existingKey = readIfExists(keyFile)
  if (existingCert && existingKey) {
    return { key: existingKey, cert: existingCert, source: 'self-signed', trusted: false }
  }
  const altNames = [
    { type: 2, value: host },
    { type: 2, value: `${host}.local` },
    { type: 2, value: 'localhost' },
    ...ips.map((ip) => ({ type: 7, ip })),
    { type: 7, ip: '127.0.0.1' },
  ]
  const pems = selfsigned.generate(
    [{ name: 'commonName', value: host }],
    {
      days: 3650,
      keySize: 2048,
      algorithm: 'sha256',
      extensions: [
        { name: 'basicConstraints', cA: false },
        { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
        { name: 'extKeyUsage', serverAuth: true },
        { name: 'subjectAltName', altNames },
      ],
    },
  )
  fs.writeFileSync(certFile, pems.cert, { mode: 0o600 })
  fs.writeFileSync(keyFile, pems.private, { mode: 0o600 })
  return { key: pems.private, cert: pems.cert, source: 'self-signed', trusted: false }
}

/**
 * Tailscale can issue a real Let's Encrypt certificate for <host>.<tailnet>.ts.net.
 * It requires HTTPS certificates to be enabled for the tailnet once, in the admin console.
 */
export async function tailscaleCert(dnsName: string, log: Log): Promise<TlsMaterial | null> {
  const bin = tailscaleBinary()
  if (!bin || !dnsName) return null
  const dir = certDir()
  const certFile = path.join(dir, 'tailscale.crt')
  const keyFile = path.join(dir, 'tailscale.key')
  const cleanName = dnsName.replace(/\.$/, '')
  const args = ['cert', '--cert-file', certFile, '--key-file', keyFile, cleanName]
  const ok = await new Promise<boolean>((resolve) => {
    execFile(bin, args, { windowsHide: true, timeout: 90_000 }, (err, _stdout, stderr) => {
      if (err) {
        log.warn(`tailscale cert failed: ${String(stderr || err.message).slice(0, 300)}`)
        resolve(false)
      } else resolve(true)
    })
  })
  if (!ok) return null
  const cert = readIfExists(certFile)
  const key = readIfExists(keyFile)
  if (!cert || !key) return null
  log.info(`tailscale certificate ready for ${cleanName}`)
  return { key, cert, source: 'tailscale', trusted: true }
}

export function fromFiles(certFile: string | null, keyFile: string | null): TlsMaterial | null {
  const cert = readIfExists(certFile)
  const key = readIfExists(keyFile)
  if (!cert || !key) return null
  return { key, cert, source: 'files', trusted: true }
}
