/**
 * Fifty one-tap actions for the Connect screen. Every action uses a host route that already
 * exists: /api/open for links, /api/pc/key for keys, /api/media for sound keys. Nothing here
 * holds its own state, so a failed action shows the real error from the PC.
 */

export type ActionGroup = 'Web' | 'Windows' | 'Window' | 'Editing' | 'Sound'

// A confirm text means the action needs a second tap. It is there for the actions that can
// change or close what is open on the PC, so a brush of the phone screen cannot do it.
type Common = { id: string; label: string; group: ActionGroup; hint: string; done: string; confirm?: string }

export type PcAction = Common &
  (
    | { kind: 'open'; target: string }
    | { kind: 'keys'; keys: string[] }
    | { kind: 'media'; key: 'playpause' | 'next' | 'prev' | 'mute' | 'volup' | 'voldown' }
  )

const link = (id: string, label: string, target: string, hint: string): PcAction => ({
  id,
  label,
  group: 'Web',
  hint,
  kind: 'open',
  target,
  done: `Opened ${label} on the PC`,
})

const key = (id: string, label: string, keys: string[], group: ActionGroup, hint: string, confirm?: string): PcAction => ({
  id,
  label,
  group,
  hint,
  kind: 'keys',
  keys,
  confirm,
  done: `${hint} sent to the PC`,
})

const media = (id: string, label: string, mediaKey: 'playpause' | 'next' | 'prev' | 'mute' | 'volup' | 'voldown', hint: string): PcAction => ({
  id,
  label,
  group: 'Sound',
  hint,
  kind: 'media',
  key: mediaKey,
  done: `${hint} on the PC`,
})

export const ACTIONS: PcAction[] = [
  // Web: the big screen shows the page, the phone stays in your hand.
  link('youtube', 'YouTube', 'https://www.youtube.com', 'videos and music'),
  link('gmail', 'Gmail', 'https://mail.google.com', 'mail inbox'),
  link('maps', 'Maps', 'https://maps.google.com', 'map and directions'),
  link('drive', 'Drive', 'https://drive.google.com', 'files in the cloud'),
  link('whatsapp', 'WhatsApp', 'https://web.whatsapp.com', 'messages on the PC'),
  link('netflix', 'Netflix', 'https://www.netflix.com', 'films and series'),
  link('reddit', 'Reddit', 'https://www.reddit.com', 'posts and news'),
  link('github', 'GitHub', 'https://github.com', 'code and issues'),
  link('chatgpt', 'ChatGPT', 'https://chatgpt.com', 'an AI chat on the PC'),
  link('google', 'Google', 'https://www.google.com', 'search'),
  link('weather', 'Weather', 'https://weather.com', 'forecast'),
  link('x', 'X', 'https://x.com', 'posts'),

  // Windows: the keys a keyboard has, on the phone.
  key('desktop', 'Show desktop', ['Win', 'D'], 'Windows', 'Win + D'),
  key('files', 'Files', ['Win', 'E'], 'Windows', 'Win + E'),
  key('run', 'Run a command', ['Win', 'R'], 'Windows', 'Win + R'),
  key('settings', 'PC settings', ['Win', 'I'], 'Windows', 'Win + I'),
  key('tasks', 'Task view', ['Win', 'Tab'], 'Windows', 'Win + Tab'),
  key('switch', 'Switch app', ['Alt', 'Tab'], 'Windows', 'Alt + Tab'),
  key('taskmgr', 'Task Manager', ['Ctrl', 'Shift', 'Escape'], 'Windows', 'Ctrl + Shift + Esc'),
  key('snip', 'Snip the screen', ['Win', 'Shift', 'S'], 'Windows', 'Win + Shift + S'),
  key('cliphist', 'Clipboard history', ['Win', 'V'], 'Windows', 'Win + V'),
  key('quick', 'Quick settings', ['Win', 'A'], 'Windows', 'Win + A'),
  key('notify', 'Notifications', ['Win', 'N'], 'Windows', 'Win + N'),
  key('search', 'Windows search', ['Win', 'S'], 'Windows', 'Win + S'),
  key('widgets', 'Widgets', ['Win', 'W'], 'Windows', 'Win + W'),
  key('lock', 'Lock the PC', ['Win', 'L'], 'Windows', 'Win + L', 'Tap Lock the PC again to lock the screen.'),
  key('snapleft', 'Snap left', ['Win', 'ArrowLeft'], 'Windows', 'Win + Left'),
  key('snapright', 'Snap right', ['Win', 'ArrowRight'], 'Windows', 'Win + Right'),

  // The window in front.
  key('max', 'Maximize', ['Win', 'ArrowUp'], 'Window', 'Win + Up'),
  key('min', 'Minimize', ['Win', 'ArrowDown'], 'Window', 'Win + Down'),
  key('nextdesk', 'Next desktop', ['Ctrl', 'Win', 'ArrowRight'], 'Window', 'Ctrl + Win + Right'),
  key('prevdesk', 'Previous desktop', ['Ctrl', 'Win', 'ArrowLeft'], 'Window', 'Ctrl + Win + Left'),
  key('fullscreen', 'Full screen', ['F11'], 'Window', 'F11'),
  key('reload', 'Reload the page', ['Ctrl', 'R'], 'Window', 'Ctrl + R'),

  // Text and tabs.
  key('copy', 'Copy', ['Ctrl', 'C'], 'Editing', 'Ctrl + C'),
  key('paste', 'Paste', ['Ctrl', 'V'], 'Editing', 'Ctrl + V'),
  key('cut', 'Cut', ['Ctrl', 'X'], 'Editing', 'Ctrl + X', 'Tap Cut again to cut the selected text on the PC.'),
  key('undo', 'Undo', ['Ctrl', 'Z'], 'Editing', 'Ctrl + Z'),
  key('redo', 'Redo', ['Ctrl', 'Y'], 'Editing', 'Ctrl + Y'),
  key('selectall', 'Select all', ['Ctrl', 'A'], 'Editing', 'Ctrl + A'),
  key('save', 'Save', ['Ctrl', 'S'], 'Editing', 'Ctrl + S'),
  key('find', 'Find on the page', ['Ctrl', 'F'], 'Editing', 'Ctrl + F'),
  key('newtab', 'New tab', ['Ctrl', 'T'], 'Editing', 'Ctrl + T'),
  key('closetab', 'Close tab', ['Ctrl', 'W'], 'Editing', 'Ctrl + W', 'Tap Close tab again to close the tab in front on the PC.'),
  key('print', 'Print', ['Ctrl', 'P'], 'Editing', 'Ctrl + P'),
  // Tested on the real PC: a bare Print Screen copies nothing on Windows 11, because the key now
  // opens the Snipping Tool. Win + Print Screen always writes a full screenshot to Pictures, so
  // the button does that instead of promising a copy that never comes.
  key('shot', 'Save a screenshot', ['Win', 'PrintScreen'], 'Windows', 'Win + PrtScn'),

  // Sound: the real mixer of the PC.
  media('volup', 'Volume up', 'volup', 'Volume up'),
  media('voldown', 'Volume down', 'voldown', 'Volume down'),
  media('mute', 'Mute', 'mute', 'Mute pressed'),
  media('playpause', 'Play or pause', 'playpause', 'Play or pause pressed'),
]

export const ACTION_GROUPS: ActionGroup[] = ['Web', 'Windows', 'Window', 'Editing', 'Sound']
