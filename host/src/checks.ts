import { execFile } from 'node:child_process'
import net from 'node:net'
import type { Config } from './config.js'
import { lanAddresses } from './network.js'

export type CheckStatus = 'pass' | 'fail'

export type SetupCheck = {
  id: 'host' | 'listen' | 'port' | 'firewall' | 'lan'
  label: string
  status: CheckStatus
  detail: string
  /** What to do when the check fails. `command` is safe to copy into a Command Prompt. */
  fix?: { label: string; command: string; needsAdmin: boolean }
}

export type SetupReport = { checks: SetupCheck[]; passed: number; total: number; checkedAt: number }

export function firewallCommand(cfg: Config): string {
  return `netsh advfirewall firewall add rule name="PC ANYWHERE" dir=in action=allow protocol=TCP localport=${cfg.httpPort},${cfg.httpsPort}`
}

function run(file: string, args: string[]): Promise<{ ok: boolean; out: string }> {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout: 15_000 }, (error, stdout, stderr) => {
      resolve({ ok: !error, out: `${String(stdout ?? '')}${String(stderr ?? '')}`.replace(/\r/g, '').trim() })
    })
  })
}

/**
 * The address Windows really listens on, read from netstat. A program can ask for 0.0.0.0 and still
 * end up on 127.0.0.1, so the socket is the only honest answer.
 */
export async function listeningAddress(port: number): Promise<{ address: string; raw: string } | null> {
  const result = await run('netstat', ['-ano', '-p', 'TCP'])
  if (!result.ok) return null
  for (const line of result.out.split('\n')) {
    const match = /^\s*TCP\s+(\S+):(\d+)\s+\S+\s+LISTENING/i.exec(line)
    if (match && Number(match[2]) === port) return { address: match[1], raw: line.trim() }
  }
  return null
}

/** Can this PC open a TCP connection to that address and port? */
function tcpOpen(host: string, port: number, timeoutMs = 2000): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port })
    const done = (open: boolean) => {
      socket.removeAllListeners()
      socket.destroy()
      resolve(open)
    }
    socket.setTimeout(timeoutMs)
    socket.once('connect', () => done(true))
    socket.once('timeout', () => done(false))
    socket.once('error', () => done(false))
  })
}

async function health(host: string, port: number, timeoutMs = 2500): Promise<{ ok: boolean; detail: string }> {
  try {
    const res = await fetch(`http://${host}:${port}/health`, { signal: AbortSignal.timeout(timeoutMs) })
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean; version?: string; uptime?: number }
    if (res.ok && body.ok) {
      return { ok: true, detail: `version ${body.version ?? '?'}, up ${body.uptime ?? 0} s` }
    }
    return { ok: false, detail: `it answered ${res.status}, not the host's health reply` }
  } catch (err) {
    const reason = (err as Error).name === 'TimeoutError' ? 'no answer within 2.5 s' : (err as Error).message
    return { ok: false, detail: reason }
  }
}

/** Every check the first-run card shows. No value is assumed: each one is tried for real. */
export async function runChecks(cfg: Config, bindHost = '0.0.0.0'): Promise<SetupReport> {
  const checks: SetupCheck[] = []

  // 1. The host answers on its own loopback address.
  const local = await health('127.0.0.1', cfg.httpPort)
  checks.push({
    id: 'host',
    label: 'The host is running',
    status: local.ok ? 'pass' : 'fail',
    detail: local.ok ? `It answered on http://127.0.0.1:${cfg.httpPort}/ (${local.detail}).` : `No answer on http://127.0.0.1:${cfg.httpPort}/: ${local.detail}.`,
    fix: local.ok ? undefined : { label: 'Start the host', command: 'PCAnywhere.exe', needsAdmin: false },
  })

  // 2. What Windows really listens on. A closed socket, or one on loopback when the host asked for
  // every card, is the reason a phone on the Wi-Fi cannot reach this PC.
  const socket = await listeningAddress(cfg.httpPort)
  const wanted = bindHost === '127.0.0.1' ? '127.0.0.1' : '0.0.0.0'
  const realAddress = socket?.address ?? null
  const onEveryCard = realAddress !== null && realAddress !== '127.0.0.1' && realAddress !== '::1'
  const listenOk = bindHost === '127.0.0.1' ? realAddress === '127.0.0.1' : onEveryCard
  checks.push({
    id: 'listen',
    label: 'The address Windows listens on',
    status: listenOk ? 'pass' : 'fail',
    detail: !socket
      ? `netstat shows no listener on TCP ${cfg.httpPort}.`
      : bindHost === '127.0.0.1'
        ? `netstat shows ${realAddress}:${cfg.httpPort}. This PC only, as set with --local-only.`
        : onEveryCard
          ? `netstat shows ${realAddress}:${cfg.httpPort}. Every network card is open.`
          : `netstat shows ${realAddress}:${cfg.httpPort}, but the host asked for ${wanted}. Windows is keeping this PC to itself. This test machine does that. Check the phone link below on your phone.`,
    fix: listenOk
      ? undefined
      : {
          label: 'Run the host outside this sandbox, or start it on the PC itself',
          command: `netstat -ano | findstr :${cfg.httpPort}`,
          needsAdmin: false,
        },
  })

  // 3. The port accepts a connection on this PC.
  const httpOpen = await tcpOpen('127.0.0.1', cfg.httpPort)
  const httpsOpen = await tcpOpen('127.0.0.1', cfg.httpsPort)
  const portOk = httpOpen && httpsOpen
  checks.push({
    id: 'port',
    label: 'The ports are listening',
    status: portOk ? 'pass' : 'fail',
    detail: portOk
      ? `TCP ${cfg.httpPort} (panel) and TCP ${cfg.httpsPort} (secure) accept a connection.`
      : `TCP ${cfg.httpPort} ${httpOpen ? 'is open' : 'refused a connection'}; TCP ${cfg.httpsPort} ${httpsOpen ? 'is open' : 'refused a connection'}.`,
    fix: portOk ? undefined : { label: 'Free the ports or start the host', command: `netstat -ano | findstr :${cfg.httpPort}`, needsAdmin: false },
  })

  // 4. Windows Firewall has the inbound rule. The name and the ports must both match.
  const rule = await run('netsh', ['advfirewall', 'firewall', 'show', 'rule', `name=PC ANYWHERE`])
  const text = rule.out
  const enabled = /Enabled:\s*Yes/i.test(text)
  const inbound = /Direction:\s*In/i.test(text)
  const ports = /LocalPort:\s*([0-9,\-\s]+)/i.exec(text)?.[1]?.replace(/\s/g, '') ?? ''
  const wantedPorts = `${cfg.httpPort},${cfg.httpsPort}`
  const firewallOk = rule.ok && enabled && inbound && ports.split(',').includes(String(cfg.httpPort)) && ports.split(',').includes(String(cfg.httpsPort))
  checks.push({
    id: 'firewall',
    label: 'Windows Firewall lets the phone in',
    status: firewallOk ? 'pass' : 'fail',
    detail: firewallOk
      ? `The rule "PC ANYWHERE" is on, inbound, and allows TCP ${ports}.`
      : rule.ok
        ? `The rule "PC ANYWHERE" exists but does not allow TCP ${wantedPorts} inbound and on. It reads: ${text.replace(/\n/g, ' ').slice(0, 180)}`
        : `There is no inbound rule named "PC ANYWHERE". Windows Firewall cannot show one, so the phone may be refused.`,
    fix: firewallOk
      ? undefined
      : {
          label: 'Add the rule',
          command: firewallCommand(cfg),
          needsAdmin: true,
        },
  })

  // 5. A second network card address answers, which is the one the phone uses on the home network.
  // A home network address (192.168, 10, 172.16-31) is the one to try first. Tailscale's 100.x
  // address has its own path, and 169.254 means the card has no address yet.
  const lan = lanAddresses().find((address) => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address))
  if (!lan) {
    checks.push({
      id: 'lan',
      label: 'The local network address answers',
      status: 'fail',
      detail: 'This PC has no local network address. Connect it to Wi-Fi or a cable.',
      fix: { label: 'Connect the PC to the network', command: 'ipconfig', needsAdmin: false },
    })
  } else if (bindHost === '127.0.0.1') {
    checks.push({
      id: 'lan',
      label: 'The local network address answers',
      status: 'fail',
      detail: `The host is set to this PC only (--local-only), so http://${lan}:${cfg.httpPort}/ cannot answer. Start it without that switch to let a phone on the same Wi-Fi reach it.`,
      fix: { label: 'Start the host without --local-only', command: 'PCAnywhere.exe', needsAdmin: false },
    })
  } else {
    const remote = await health(lan, cfg.httpPort)
    checks.push({
      id: 'lan',
      label: 'The local network address answers',
      status: remote.ok ? 'pass' : 'fail',
      detail: remote.ok
        ? `http://${lan}:${cfg.httpPort}/ answered from this PC (${remote.detail}). The phone on the same network can use that address.`
        : `http://${lan}:${cfg.httpPort}/ gave no answer: ${remote.detail}. Either another network blocks the port, or the PC is not on the home network. Check from the phone with the same address, and run netstat -ano | findstr ${cfg.httpPort} to see the address the host bound.`,
      fix: remote.ok
        ? undefined
        : { label: 'Allow the port in Windows Firewall, then try from the phone', command: firewallCommand(cfg), needsAdmin: true },
    })
  }

  return { checks, passed: checks.filter((c) => c.status === 'pass').length, total: checks.length, checkedAt: Date.now() }
}

/** Add the inbound rule. Windows asks for administrator rights; without them netsh says so. */
export async function addFirewallRule(cfg: Config): Promise<{ ok: boolean; command: string; output: string; needsAdmin: boolean }> {
  const result = await run('netsh', [
    'advfirewall',
    'firewall',
    'add',
    'rule',
    'name=PC ANYWHERE',
    'dir=in',
    'action=allow',
    'protocol=TCP',
    `localport=${cfg.httpPort},${cfg.httpsPort}`,
  ])
  const output = result.out || (result.ok ? 'The rule was added.' : 'netsh failed with no message.')
  const needsAdmin = !result.ok && /elevat|administrator|access is denied|requires elevation|admin/i.test(output)
  return { ok: result.ok, command: firewallCommand(cfg), output, needsAdmin }
}
