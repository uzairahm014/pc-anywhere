import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'

/**
 * The install counter must hold one number per PC, not one per start and not one per
 * reinstall. The Windows machine id (HKLM\SOFTWARE\Microsoft\Cryptography\MachineGuid)
 * survives both, so its hash is the key the site counts with.
 *
 * Only the hash leaves the PC. It is salted with a fixed app string, cut to 24 hex
 * characters and cannot be turned back into the machine id.
 */
let cachedGuid: string | null | undefined

export function machineGuid(): string | null {
  if (cachedGuid !== undefined) return cachedGuid
  cachedGuid = null
  if (process.platform !== 'win32') return cachedGuid
  try {
    const out = execFileSync('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 4000,
    })
    const match = out.match(/MachineGuid\s+REG_SZ\s+([0-9a-fA-F-]{36})/)
    if (match) cachedGuid = match[1].toLowerCase()
  } catch {
    // A locked-down PC may refuse the query. The config install id is the fallback.
  }
  return cachedGuid
}

/** Hash any source into the 24-character key the counter stores. */
export function fingerprintSource(source: string): string {
  return crypto.createHash('sha256').update(`pcanywhere-install|${source}`).digest('hex').slice(0, 24)
}

/** Stable id for this PC, from the machine id when it can be read, else the config id. */
export function installFingerprint(installId: string): string {
  return fingerprintSource(machineGuid() ?? installId)
}
