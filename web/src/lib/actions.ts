/**
 * Two hundred one-tap actions for the Connect screen. Every action uses a host route that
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
  key('altf7', 'Alt + F7', ['Alt', 'F7'], 'Windows', 'Alt + F7'),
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
  key('altf9', 'Alt + F9', ['Alt', 'F9'], 'Window', 'Alt + F9'),
  key('plainpaste', 'Paste as plain text', ['Ctrl', 'Shift', 'V'], 'Editing', 'Ctrl + Shift + V'),
  key('replace', 'Replace', ['Ctrl', 'H'], 'Editing', 'Ctrl + H'),
  key('gotoline', 'Go to line', ['Ctrl', 'G'], 'Editing', 'Ctrl + G'),
  key('bookmark', 'Bookmark the page', ['Ctrl', 'D'], 'Editing', 'Ctrl + D'),
  key('saveas', 'Save as', ['Ctrl', 'Shift', 'S'], 'Editing', 'Ctrl + Shift + S'),
  key('selectword', 'Select the word', ['Ctrl', 'Shift', 'ArrowLeft'], 'Editing', 'Ctrl + Shift + Left'),
  key('altf10', 'Alt + F10', ['Alt', 'F10'], 'Window', 'Alt + F10'),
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

  // ---- The third hundred. One tap each, the same three real routes. ----

  // More web, on the big screen.
  link('facebook', 'Facebook', 'https://www.facebook.com', 'posts and friends'),
  link('instagram', 'Instagram', 'https://www.instagram.com', 'photos'),
  link('tiktok', 'TikTok', 'https://www.tiktok.com', 'short videos'),
  link('linkedin', 'LinkedIn', 'https://www.linkedin.com', 'work and jobs'),
  link('gkphotos', 'Google Photos', 'https://photos.google.com', 'your photo library'),
  link('gcalendar', 'Google Calendar', 'https://calendar.google.com', 'the week ahead'),
  link('gkeep', 'Google Keep', 'https://keep.google.com', 'notes'),
  link('gtranslate', 'Google Translate', 'https://translate.google.com', 'words in another language'),
  link('onedrive', 'OneDrive', 'https://onedrive.live.com', 'files in the cloud'),
  link('dropbox', 'Dropbox', 'https://www.dropbox.com', 'files in the cloud'),
  link('teams', 'Microsoft Teams', 'https://teams.microsoft.com', 'work calls'),
  link('slack', 'Slack', 'https://app.slack.com/client', 'work chat'),
  link('zoom', 'Zoom', 'https://zoom.us', 'meetings'),
  link('notion', 'Notion', 'https://www.notion.so', 'notes and pages'),
  link('trello', 'Trello', 'https://trello.com', 'boards and lists'),
  link('stack', 'Stack Overflow', 'https://stackoverflow.com', 'answers for code'),
  link('mdn', 'MDN web docs', 'https://developer.mozilla.org', 'how the web works'),
  link('imdb', 'IMDb', 'https://www.imdb.com', 'films and their ratings'),
  link('ebay', 'eBay', 'https://www.ebay.com', 'buying and selling'),
  link('paypal', 'PayPal', 'https://www.paypal.com', 'payments'),
  link('booking', 'Booking.com', 'https://www.booking.com', 'places to stay'),
  link('airbnb', 'Airbnb', 'https://www.airbnb.com', 'places to stay'),
  link('hulu', 'Hulu', 'https://www.hulu.com', 'films and series'),
  link('maxapp', 'Max', 'https://www.max.com', 'films and series'),
  link('paramount', 'Paramount+', 'https://www.paramountplus.com', 'films and series'),
  link('deezer', 'Deezer', 'https://www.deezer.com', 'music'),
  link('soundcloud', 'SoundCloud', 'https://soundcloud.com', 'music'),
  link('bandcamp', 'Bandcamp', 'https://bandcamp.com', 'music by the artist'),
  link('yahoo', 'Yahoo Mail', 'https://mail.yahoo.com', 'mail'),
  link('proton', 'Proton Mail', 'https://mail.proton.me', 'private mail'),

  // The taskbar: Win + 1 to Win + 9 starts or switches to that slot.
  key('task1', 'Task slot 1', ['Win', '1'], 'Windows', 'Win + 1'),
  key('task2', 'Task slot 2', ['Win', '2'], 'Windows', 'Win + 2'),
  key('task3', 'Task slot 3', ['Win', '3'], 'Windows', 'Win + 3'),
  key('task4', 'Task slot 4', ['Win', '4'], 'Windows', 'Win + 4'),
  key('task5', 'Task slot 5', ['Win', '5'], 'Windows', 'Win + 5'),
  key('task6', 'Task slot 6', ['Win', '6'], 'Windows', 'Win + 6'),
  key('task7', 'Task slot 7', ['Win', '7'], 'Windows', 'Win + 7'),
  key('task8', 'Task slot 8', ['Win', '8'], 'Windows', 'Win + 8'),
  key('task9', 'Task slot 9', ['Win', '9'], 'Windows', 'Win + 9'),

  // Desktops and windows.
  key('newdesk', 'New desktop', ['Ctrl', 'Win', 'D'], 'Windows', 'Ctrl + Win + D'),
  key('closedesk', 'Close this desktop', ['Ctrl', 'Win', 'F4'], 'Windows', 'Ctrl + Win + F4', 'Tap Close this desktop again to close the desktop you are on.'),
  key('minothers', 'Minimise the other windows', ['Win', 'Home'], 'Windows', 'Win + Home'),
  key('movemonl', 'Move window to the left screen', ['Win', 'Shift', 'ArrowLeft'], 'Window', 'Win + Shift + Left'),
  key('movemonr', 'Move window to the right screen', ['Win', 'Shift', 'ArrowRight'], 'Window', 'Win + Shift + Right'),
  key('inputlang', 'Next keyboard language', ['Win', 'Space'], 'Windows', 'Win + Space'),

  // Tabs in the browser that has the focus.
  key('nexttab', 'Next tab', ['Ctrl', 'Tab'], 'Window', 'Ctrl + Tab'),
  key('prevtab', 'Previous tab', ['Ctrl', 'Shift', 'Tab'], 'Window', 'Ctrl + Shift + Tab'),
  key('tab1', 'Tab 1', ['Ctrl', '1'], 'Window', 'Ctrl + 1'),
  key('tab2', 'Tab 2', ['Ctrl', '2'], 'Window', 'Ctrl + 2'),
  key('tab3', 'Tab 3', ['Ctrl', '3'], 'Window', 'Ctrl + 3'),
  key('tab4', 'Tab 4', ['Ctrl', '4'], 'Window', 'Ctrl + 4'),
  key('tab5', 'Tab 5', ['Ctrl', '5'], 'Window', 'Ctrl + 5'),
  key('tab6', 'Tab 6', ['Ctrl', '6'], 'Window', 'Ctrl + 6'),
  key('tab7', 'Tab 7', ['Ctrl', '7'], 'Window', 'Ctrl + 7'),
  key('tab8', 'Tab 8', ['Ctrl', '8'], 'Window', 'Ctrl + 8'),
  key('tab9', 'Last tab', ['Ctrl', '9'], 'Window', 'Ctrl + 9'),
  key('zoomreset', 'Reset the zoom', ['Ctrl', '0'], 'Window', 'Ctrl + 0'),
  key('hardreload', 'Reload and skip the cache', ['Ctrl', 'Shift', 'R'], 'Window', 'Ctrl + Shift + R'),

  // The function keys, for the app in front.
  key('f4', 'F4', ['F4'], 'Window', 'F4'),
  key('f6', 'F6', ['F6'], 'Window', 'F6'),
  key('f7', 'F7', ['F7'], 'Window', 'F7'),
  key('f8', 'F8', ['F8'], 'Window', 'F8'),
  key('f9', 'F9', ['F9'], 'Window', 'F9'),
  key('f10', 'F10', ['F10'], 'Window', 'F10'),
  key('contextmenu', 'Right-click menu', ['Shift', 'F10'], 'Window', 'Shift + F10'),

  // Browser menus and settings.
  key('altd', 'Address bar, second way', ['Alt', 'D'], 'Window', 'Alt + D'),
  key('altmenu', 'Browser menu', ['Alt', 'E'], 'Window', 'Alt + E'),
  key('altfile', 'File menu', ['Alt', 'F'], 'Window', 'Alt + F'),
  key('altview', 'View menu', ['Alt', 'V'], 'Window', 'Alt + V'),
  key('searchbar', 'Search from the address bar', ['Ctrl', 'K'], 'Window', 'Ctrl + K'),
  key('openfile', 'Open a file', ['Ctrl', 'O'], 'Editing', 'Ctrl + O'),
  key('viewsource', 'View the page source', ['Ctrl', 'U'], 'Window', 'Ctrl + U'),
  key('console', 'Browser console', ['Ctrl', 'Shift', 'J'], 'Window', 'Ctrl + Shift + J'),
  key('bookbar', 'Show the bookmarks bar', ['Ctrl', 'Shift', 'B'], 'Window', 'Ctrl + Shift + B'),
  key('bookmgr', 'Bookmark manager', ['Ctrl', 'Shift', 'O'], 'Window', 'Ctrl + Shift + O'),
  key('cleardata', 'Clear the browsing data', ['Ctrl', 'Shift', 'Delete'], 'Window', 'Ctrl + Shift + Delete', 'Tap Clear the browsing data again to open that page on the PC.'),
  key('closetab2', 'Close the browser window', ['Ctrl', 'Shift', 'W'], 'Window', 'Ctrl + Shift + W', 'Tap Close the browser window again to close it on the PC.'),
  key('profile', 'Switch the browser profile', ['Ctrl', 'Shift', 'M'], 'Window', 'Ctrl + Shift + M'),

  // Moving and picking text without a mouse.
  key('delwordleft', 'Delete the word behind', ['Ctrl', 'Backspace'], 'Editing', 'Ctrl + Backspace'),
  key('delwordright', 'Delete the word ahead', ['Ctrl', 'Delete'], 'Editing', 'Ctrl + Delete'),
  key('wordleft', 'Word left', ['Ctrl', 'ArrowLeft'], 'Editing', 'Ctrl + Left'),
  key('wordright', 'Word right', ['Ctrl', 'ArrowRight'], 'Editing', 'Ctrl + Right'),
  key('docstart', 'Go to the start', ['Ctrl', 'Home'], 'Editing', 'Ctrl + Home'),
  key('docend', 'Go to the end', ['Ctrl', 'End'], 'Editing', 'Ctrl + End'),
  key('scrolldown', 'Scroll down a screen', ['Ctrl', 'ArrowDown'], 'Editing', 'Ctrl + Down'),
  key('scrollup', 'Scroll up a screen', ['Ctrl', 'ArrowUp'], 'Editing', 'Ctrl + Up'),
  key('lineleft', 'Select to the line start', ['Shift', 'Home'], 'Editing', 'Shift + Home'),
  key('lineright', 'Select to the line end', ['Shift', 'End'], 'Editing', 'Shift + End'),
  key('pageselup', 'Select the page up', ['Shift', 'PageUp'], 'Editing', 'Shift + Page up'),
  key('pageseldown', 'Select the page down', ['Shift', 'PageDown'], 'Editing', 'Shift + Page down'),
  key('sellineup', 'Select the line up', ['Shift', 'ArrowUp'], 'Editing', 'Shift + Up'),
  key('sellinedown', 'Select the line down', ['Shift', 'ArrowDown'], 'Editing', 'Shift + Down'),
  key('selcharleft', 'Select one letter left', ['Shift', 'ArrowLeft'], 'Editing', 'Shift + Left'),
  key('selcharright', 'Select one letter right', ['Shift', 'ArrowRight'], 'Editing', 'Shift + Right'),
  key('selwordup', 'Select the word above', ['Ctrl', 'Shift', 'ArrowUp'], 'Editing', 'Ctrl + Shift + Up'),
  key('selworddown', 'Select the word below', ['Ctrl', 'Shift', 'ArrowDown'], 'Editing', 'Ctrl + Shift + Down'),
  key('selallstart', 'Select back to the start', ['Ctrl', 'Shift', 'Home'], 'Editing', 'Ctrl + Shift + Home'),
  key('selallend', 'Select on to the end', ['Ctrl', 'Shift', 'End'], 'Editing', 'Ctrl + Shift + End'),
  key('insertkey', 'Insert', ['Insert'], 'Editing', 'Insert'),
  key('altspace', 'Window menu', ['Alt', 'Space'], 'Window', 'Alt + Space'),
]

export const ACTION_GROUPS: ActionGroup[] = ['Web', 'Windows', 'Window', 'Editing', 'Sound']
