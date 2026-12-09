import fs from 'node:fs'
import path from 'node:path'
import type { AppService } from './apps.js'

export type ConsoleTarget = {
  id: 'ps5' | 'xbox' | 'nintendo' | 'steam' | 'epic' | 'ea' | 'ubisoft' | 'obs'
  label: string
  available: boolean
  path: string | null
  kind: 'console' | 'launcher' | 'capture'
  note: string
  howTo: string
}

const PROGRAM_FILES = [process.env['ProgramFiles'] ?? 'C:\\Program Files', process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)']

function findFile(relative: string[]): string | null {
  for (const base of PROGRAM_FILES) {
    const full = path.join(base, ...relative)
    if (fs.existsSync(full)) return full
  }
  return null
}

/**
 * Console support is passthrough: the console's own PC app runs on this PC and
 * PC ANYWHERE streams that app. No browser can speak the PS5 or Xbox console
 * protocols directly, and this module does not pretend otherwise.
 */
export function consoleTargets(): ConsoleTarget[] {
  const targets: ConsoleTarget[] = []
  const psRemote = findFile(['Sony', 'PS Remote Play', 'RemotePlay.exe'])
  const psApp = findFile(['Sony', 'PS Remote Play', 'PSRemotePlay.exe'])
  const playstation = psRemote ?? psApp
  const xbox = findFile(['WindowsApps']) // the Xbox app is a packaged app, launched by protocol
  const obs = findFile(['obs-studio', 'bin', '64bit', 'obs64.exe'])
  const steam = findFile(['Steam', 'steam.exe'])
  const epic = findFile(['Epic Games', 'Launcher', 'Portal', 'Binaries', 'Win32', 'EpicGamesLauncher.exe'])
  const ea = findFile(['Electronic Arts', 'EA Desktop', 'EA Desktop', 'EADesktop.exe'])
  const ubisoft = findFile(['Ubisoft', 'Ubisoft Game Launcher', 'UbisoftConnect.exe'])

  targets.push(
    {
      id: 'ps5',
      label: 'PlayStation 5',
      available: Boolean(playstation),
      path: playstation,
      kind: 'console',
      note: playstation
        ? 'Remote Play app found. Start it here, then pick your PS5 in the app.'
        : 'Install PlayStation Remote Play on this PC to stream your PS5.',
      howTo: 'The PS5 must be on, or in Rest Mode with "Stay Connected to the Internet" enabled. Turn on "Enable Remote Play" once in PS5 Settings > System > Remote Play.',
    },
    {
      id: 'xbox',
      label: 'Xbox',
      available: true,
      path: 'shell:appsFolder\\Microsoft.GamingApp_8wekyb3d8bbwe!Microsoft.XboxApp',
      kind: 'console',
      note: 'Opens the Xbox app. Cloud titles run in the Xbox app, console streaming works through it too.',
      howTo: 'For console streaming, enable remote features once in Xbox Settings > Devices & connections > Remote features.',
    },
    {
      id: 'nintendo',
      label: 'Nintendo Switch',
      available: Boolean(obs),
      path: obs,
      kind: 'capture',
      note: obs
        ? 'No official remote play exists. OBS is installed: capture the Switch with a capture card, then this stream shows OBS.'
        : 'No official remote play exists for Switch. A USB capture card plus OBS is the only way.',
      howTo: 'Connect the Switch dock output to a capture card, add it as a source in OBS, then open OBS from here.',
    },
    {
      id: 'steam',
      label: 'Steam',
      available: Boolean(steam),
      path: steam,
      kind: 'launcher',
      note: 'Big Picture is good on a phone-sized screen.',
      howTo: 'Launch Steam, then enable Big Picture inside Steam.',
    },
    {
      id: 'epic',
      label: 'Epic Games',
      available: Boolean(epic),
      path: epic,
      kind: 'launcher',
      note: 'Epic Games Launcher.',
      howTo: 'Launch the launcher and start any installed game.',
    },
    {
      id: 'ea',
      label: 'EA app',
      available: Boolean(ea),
      path: ea,
      kind: 'launcher',
      note: 'EA app.',
      howTo: 'Launch the EA app and start any installed game.',
    },
    {
      id: 'ubisoft',
      label: 'Ubisoft Connect',
      available: Boolean(ubisoft),
      path: ubisoft,
      kind: 'launcher',
      note: 'Ubisoft Connect.',
      howTo: 'Launch Ubisoft Connect and start any installed game.',
    },
    {
      id: 'obs',
      label: 'OBS Studio',
      available: Boolean(obs),
      path: obs,
      kind: 'capture',
      note: 'Useful for a capture card or a scene the phone should see.',
      howTo: 'Open OBS and start the scene you want to stream.',
    },
  )
  return targets.filter((t, i, all) => all.findIndex((x) => x.id === t.id) === i)
}

export async function launchConsole(target: ConsoleTarget, apps: AppService): Promise<{ pid: number }> {
  if (!target.available || !target.path) throw new Error(`${target.label} is not available on this PC`)
  if (target.path.startsWith('shell:')) return apps.launch('explorer.exe', target.path)
  return apps.launch(target.path)
}

export function missingInstallHint(id: ConsoleTarget['id']): string {
  switch (id) {
    case 'ps5':
      return 'winget install --id Sony.PSRemotePlay'
    case 'obs':
      return 'winget install --id OBSProject.OBSStudio'
    case 'steam':
      return 'winget install --id Valve.Steam'
    case 'epic':
      return 'winget install --id EpicGames.EpicGamesLauncher'
    default:
      return 'Install the app from its official site, then press refresh.'
  }
}
