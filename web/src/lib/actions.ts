/**
 * One hundred one-tap actions for the Connect screen. Every action uses a host route that
 * already exists: /api/open for links, /api/pc/key for keys, /api/media for sound keys. Nothing
 * here holds its own state, so a failed action shows the real error from the PC.
 */

export type ActionGroup = 'Web' | 'Windows' | 'Window' | 'Editing' | 'Sound'

// A confirm text means the action needs a second tap. It is there for the actions that can
// change or close what is open on the PC, so a brush of the phone screen cannot do it.
type Common = { id: string; label: string; group: ActionGroup; hint: string; done: string; confirm?: string }

export type PcAction = Common &
  (
    | { kind: 'open'; target: string }
    | { kind: 'keys'; keys: string[] }
    | { kind: 'media'; key: 'playpause' | 'next' | 'prev' | 'stop' | 'mute' | 'volup' | 'voldown' }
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

const media = (id: string, label: string, mediaKey: 'playpause' | 'next' | 'prev' | 'stop' | 'mute' | 'volup' | 'voldown', hint: string): PcAction => ({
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

  // ---- The second fifty. Same three real routes, more of what a person does in a day. ----

  // More of the web, opened on the big screen.
  link('discord', 'Discord', 'https://discord.com/app', 'chats in the browser'),
  link('spotify', 'Spotify', 'https://open.spotify.com', 'music on the PC speakers'),
  link('twitch', 'Twitch', 'https://www.twitch.tv', 'live streams'),
  link('prime', 'Prime Video', 'https://www.primevideo.com', 'films and series'),
  link('disney', 'Disney+', 'https://www.disneyplus.com', 'films and series'),
  link('steam', 'Steam store', 'https://store.steampowered.com', 'the games store'),
  link('amazon', 'Amazon', 'https://www.amazon.com', 'shopping'),
  link('wikipedia', 'Wikipedia', 'https://www.wikipedia.org', 'the free encyclopaedia'),
  link('docs', 'Google Docs', 'https://docs.google.com', 'documents in the cloud'),
  link('outlook', 'Outlook', 'https://outlook.com', 'mail and calendar'),

  // More Windows keys. The PC acts at once, as if the keyboard were in your hand.
  key('project', 'Project display', ['Win', 'P'], 'Windows', 'Win + P'),
  key('gamebar', 'Game bar', ['Win', 'G'], 'Windows', 'Win + G'),
  key('closewin', 'Close window', ['Alt', 'F4'], 'Windows', 'Alt + F4', 'Tap Close window again to close the window in front on the PC.'),
  key('help', 'Help', ['F1'], 'Windows', 'F1'),
  key('rename', 'Rename', ['F2'], 'Windows', 'F2'),
  key('findnext', 'Find next', ['F3'], 'Windows', 'F3'),
  key('refresh5', 'Refresh the window', ['F5'], 'Windows', 'F5'),
  key('devtools', 'Developer tools', ['F12'], 'Windows', 'F12'),
  key('newfolder', 'New folder', ['Ctrl', 'Shift', 'N'], 'Windows', 'Ctrl + Shift + N'),
  key('properties', 'File properties', ['Alt', 'Enter'], 'Windows', 'Alt + Enter'),
  key('numlock', 'Num Lock', ['NumLock'], 'Windows', 'Num Lock'),

  // Moving around the browser that has the focus.
  key('back', 'Browser back', ['Alt', 'ArrowLeft'], 'Window', 'Alt + Left'),
  key('forward', 'Browser forward', ['Alt', 'ArrowRight'], 'Window', 'Alt + Right'),
  key('address', 'Address bar', ['Ctrl', 'L'], 'Window', 'Ctrl + L'),
  key('newwindow', 'New window', ['Ctrl', 'N'], 'Window', 'Ctrl + N'),
  key('reopen', 'Reopen closed tab', ['Ctrl', 'Shift', 'T'], 'Window', 'Ctrl + Shift + T'),
  key('private', 'Private window', ['Ctrl', 'Shift', 'N'], 'Window', 'Ctrl + Shift + N'),
  key('downloads', 'Downloads', ['Ctrl', 'J'], 'Window', 'Ctrl + J'),
  key('homepage', 'Browser home', ['Alt', 'Home'], 'Window', 'Alt + Home'),

  // Text, and the single keys a phone keyboard does not have.
  key('bold', 'Bold', ['Ctrl', 'B'], 'Editing', 'Ctrl + B'),
  key('italic', 'Italic', ['Ctrl', 'I'], 'Editing', 'Ctrl + I'),
  key('underline', 'Underline', ['Ctrl', 'U'], 'Editing', 'Ctrl + U'),
  key('plainpaste', 'Paste as plain text', ['Ctrl', 'Shift', 'V'], 'Editing', 'Ctrl + Shift + V'),
  key('replace', 'Replace', ['Ctrl', 'H'], 'Editing', 'Ctrl + H'),
  key('gotoline', 'Go to line', ['Ctrl', 'G'], 'Editing', 'Ctrl + G'),
  key('bookmark', 'Bookmark the page', ['Ctrl', 'D'], 'Editing', 'Ctrl + D'),
  key('saveas', 'Save as', ['Ctrl', 'Shift', 'S'], 'Editing', 'Ctrl + Shift + S'),
  key('selectword', 'Select the word', ['Ctrl', 'Shift', 'ArrowLeft'], 'Editing', 'Ctrl + Shift + Left'),
  key('selectend', 'Select to the end', ['Ctrl', 'Shift', 'End'], 'Editing', 'Ctrl + Shift + End'),
  key('tabkey', 'Tab', ['Tab'], 'Editing', 'Tab'),
  key('enterkey', 'Enter', ['Enter'], 'Editing', 'Enter'),
  key('esckey', 'Escape', ['Escape'], 'Editing', 'Escape'),
  key('spacekey', 'Space', ['Space'], 'Editing', 'Space'),
  key('backspacekey', 'Backspace', ['Backspace'], 'Editing', 'Backspace'),
  key('deletekey', 'Delete key', ['Delete'], 'Editing', 'Delete'),
  key('pageup', 'Page up', ['PageUp'], 'Editing', 'Page up'),
  key('pagedown', 'Page down', ['PageDown'], 'Editing', 'Page down'),
  key('homekey', 'Home', ['Home'], 'Editing', 'Home'),
  key('endkey', 'End', ['End'], 'Editing', 'End'),

  // Stop, so a video on the PC can be stopped from the phone.
  media('stop', 'Stop', 'stop', 'Stop pressed'),
]

export const ACTION_GROUPS: ActionGroup[] = ['Web', 'Windows', 'Window', 'Editing', 'Sound']
