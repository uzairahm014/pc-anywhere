# Testing

## Automated end-to-end tests (host)

`cd host && npm test` starts a real host process on this machine with a temporary data folder and
runs `test/e2e.test.mjs`. It needs ffmpeg with NVENC, the compiled helper, and a Windows desktop.

Last run on this machine (Windows 11 26300, Ryzen 9 9950X3D, RTX 5070 Ti, driver 621.47):

| Test | What it proves | Result |
| --- | --- | --- |
| health and info are public and honest | `/health` and `/api/info` answer, URLs are listed | PASS |
| HTTPS serves the same API with a certificate | TLS server works with the generated certificate | PASS |
| pairing rejects a wrong code and accepts the right one once | one-time code, single use, wrong code rejected | PASS |
| authenticated endpoints require the device token | bad token → 401, good token → 200, real CPU and monitor data | PASS |
| file manager creates, lists, renames and deletes for real | real filesystem changes, delete needs confirmation | PASS |
| terminal runs a real PowerShell command | real PowerShell output, exit code 0 | PASS |
| installed application list comes from the real registry | hundreds of installed apps listed | PASS |
| console targets report real availability instead of fake buttons | detected launchers, honest flags | PASS |
| NVENC pipeline produces RTP packets and parameter sets | `h264_nvenc` running, SPS/PPS captured, packets flowing | PASS |
| WebRTC answer connects and delivers media to a browser-like peer | full offer/answer, DTLS connected, media received | PASS |
| screen picture is a real JPEG of this desktop | `/api/screen` returns 1600 px wide JPEG bytes that start and end like a JPEG, size matches the bytes sent | PASS |
| clipboard sends text to the PC, reads it back and puts the old text back | round trip through the real PC clipboard, a 200,001 character write is refused with 400 | PASS |
| a file upload from the phone keeps every byte | raw body reaches the folder, byte for byte, so the JSON reader does not eat uploads | PASS |
| a photo sent from the phone lands in Downloads\PC ANYWHERE | `/api/send` writes the exact bytes and the folder name is right | PASS |
| opening on the PC refuses anything that is not a web link or a real file | empty target, `javascript:`, `file:` and a missing file all answer 400 | PASS |
| media and volume keys reach the PC, and a made-up key is refused | the helper sends real key presses, an unknown key answers 400 | PASS |
| recent files finds a file that was just sent to the PC | newest first, the limit holds, the new file is listed with its size | PASS |
| two screen taps share one capture instead of starting a second ffmpeg | three requests at the same moment all answer with the same picture, so the host runs one capture | PASS |
| a tap for another display never gets the first display picture | each display has its own capture slot, so a second display starts its own capture; on a one-display PC a higher number falls back to that display and still shares one capture | PASS |
| PC tools report the real machine and refuse bad input | real host name, addresses and processes; unknown key, empty text, click without a point, empty Recycle Bin without confirm and an unknown power action all answer 400 | PASS |
| a note from the phone lands on the PC and the search finds it | the file is written in Documents, search returns it, a one-letter search is refused | PASS |
| the PC makes a real ZIP of a folder | `Compress-Archive` writes a ZIP, its size matches the file on disk | PASS |
| remote access switches off and on again from a paired device | data, screen, clipboard, send, open, media, recent, PC facts, key and power routes answer 423 while it is off, the switch keeps answering, and on restores access | PASS |
| the install fingerprint is stable, opaque and 24 hex characters | same input gives the same hash, the hash does not contain the input | PASS |
| a reinstall keeps the same fingerprint on this PC | two different config ids give one fingerprint, so the counter moves once | PASS |

Twenty-five of twenty-five passed (`node --test test/*.test.mjs`: twenty-three end-to-end tests against
a live host, two fingerprint tests). The media test presses mute twice, so the PC volume ends where it
started. The WebRTC test asserts more than 10 media packets arrive over an
established peer connection; the run reported thousands. The screen test decodes the returned data
URL and checks the JPEG start and end markers. The clipboard test saves the old PC clipboard text
and writes it back when it is done. `/api/open` is tested for its refusals only: the passing path
would open a browser window on the PC of whoever runs the suite. The key and click routes are tested
for their refusals only: a passing press would act on the window that has focus on the PC of whoever
runs the suite.

## Browser checks at iPhone width

| Check | How | Result |
| --- | --- | --- |
| New cards fit 430 px | Chromium viewport 430×932 on the dev server, paired to a live host | Every card fits, `scrollWidth` equals `innerWidth`, no sideways scroll |
| Live starts one capture at a time | `fetch` wrapped in the page, Live on, six taps on Take a picture | `max` in flight 1, two captures in total, no ffmpeg left behind |
| Live pauses on a hidden tab | `document.hidden` forced true, then false | Note says paused, no new capture; going visible captures again at once |
| Display picker fits 430 px | Chromium viewport 430×932. This PC has one display, so a second display was fed by a `fetch` stub | The picker sits under the PC screen head, `scrollWidth` equals `innerWidth` (430), the select is 365 px wide |
| The picker reaches the picture, Live and the tap | Display 2 chosen, then Take a picture, Live on, then one tap on the picture | `/api/screen?monitor=1` for the picture, `monitor=1` on every Live tick, and `{"monitor":1}` in the click body. This PC has one display, so the host falls back to it and both pictures show the same screen |
| One display keeps the picker hidden | Real PC with one 2560×1440 display, Chromium 430×932, paired to the live host: Take a picture, Live on for 8 s, one tap on the picture | No `#pca-display` and no select on the page; the picture and all six Live ticks asked for `monitor=0`; the click body held `"monitor":0`; the real mouse moved to 2297,717, the tapped point on the one display |
| 50 one-tap actions send the right request | Chromium 430×932 paired to a logging stub host: Show 50, then every button clicked once, log compared with the action list | 50 buttons render, page width stays 430; 12 `/api/open`, 34 `/api/pc/key` and 4 `/api/media` calls, each with the promised link or key combo; no mismatch |
| A one-tap action reaches Windows | Real host: Show desktop pressed twice, with Take a picture after each | The note said “Win + D sent to the PC”; the first picture showed the bare desktop, the second showed the windows again |
| Eight more actions reach Windows | Real PC, one 2560×1440 display. Each request sent exactly as its button sends it, and the window in front read with `GetForegroundWindow` after it | Run opened the Run box and Escape closed it; Windows search opened Search; Task view opened Task view; PC settings opened Settings and Alt + F4 closed it; Files opened File Explorer and Alt + F4 closed it; the two volume keys returned ok; `https://github.com` opened in Edge, and Ctrl + W closed that tab and its window |
| A bare Print Screen copies nothing | Real PC: Print Screen pressed, then the clipboard read with `Get-Clipboard -Format Image` and the window in front checked | No picture on the clipboard, no window change, no Snipping Tool process. Windows 11 does not copy the screen on that key, so the old button promised something the PC does not do |
| Win + Print Screen saves a screenshot | Real PC: `Win` + `Print Screen` sent, then `Pictures\Screenshots` listed | A new PNG appeared there at once |
| Risky actions need a second tap | `npx tsx` read of `web/src/lib/actions.ts`, then `npm run build` | 50 actions, and exactly three carry a confirm text: `cut`, `closetab` and `lock`. The first tap only shows the question and the button changes to “Tap again: …”, the question clears after 6 s, and the second tap sends the keys. Typecheck and build pass. The two taps were not tried on a phone: no phone was here |
| More actions reach Windows, in a window of my own | Real PC, one 2560×1440 display. A 560×240 WinForms window titled `PCA|<text>` was started. Each key went through `/api/pc/key` only when the window in front was that window and that process, and a picture was taken after the panel keys | Paste typed the clipboard line into the box and Undo took it out; Win + V opened the Clipboard panel; Win + W opened Widgets; Win + Shift + S opened the snipping overlay; Ctrl + Shift + Esc opened Task Manager (title “Task Manager”) and Alt + F4 closed it |
| Virtual gamepad fits the screen | Chromium at 430×932 and at 932×430, paired to the real host, viewer open, pad open. Every key and the stick measured with `getBoundingClientRect` | Every control stayed inside the screen and above the viewer bar. Portrait: face keys 54 px, D-pad 44 px, stick 108 px. Landscape: face keys 47 px, D-pad 39 px, stick 95 px. Hide pad closed the pad |
| Virtual gamepad sends the right keys | Same page: `WebSocket.prototype.send` was recorded and blocked, then A, B, the D-pad up and a push of the stick to the right were pressed | A sent `vk 13` (Enter), B sent `vk 27` (Esc), the D-pad sent `vk 38` (Up), the stick sent `vk 39` (Right), each as a down and an up. The block means nothing reached the PC in this check |
| Virtual gamepad holds a diagonal | Same page at 430×932, keys recorded and blocked again, a mouse held down on the stick and pushed to the top right, then left, then down, then let go | The push to the top right sent `vk 39` (Right) down and `vk 38` (Up) down at the same time. The move to the left released both and sent `vk 37` (Left) down. The move to the bottom left did not lift Left again: it only sent `vk 40` (Down) down, so the two arrows stayed down with no gap. The move to the bottom released Left. Letting go released Down, and the stick went back to the middle. Nothing reached the PC |
| Sound with the host tone (`--tone`) | Chromium at 430×932, host started with `--tone`, phone paired with a 6-digit code, link live | The host sent about 50 audio packets a second (316 → 467 packets in 3 s). The link carried 1 audio track. The line read `Sound playing`, and the level read from the received stream (WebRTC `totalAudioEnergy`) was 0.031 for eight samples in a row. After Mute: the element was muted, the gain went to 0, and the line read `Muted on this phone`. After Unmute the line read `Sound playing` again. Headless Chromium has no speaker, so the sound itself was measured on the wire, not heard |
| Sound bar | Chromium at 430×932, real host paired, the link live at 3840×2160 with audio | The stream carried 1 audio track. The line read `Silent: nothing is playing on the PC` for 5 s because the PC had nothing playing. The mute button set `video.muted` to true and the line changed to `Muted on this phone`. Unmute and the slider at 30 set `video.volume` to 0.3. The `Sound playing` line was not seen, so it is not claimed |
| Screen switch in the viewer | Same page, `/api/system` answered with a second screen added by the test, then chip 2 pressed | The chips read `Screen 1 of 2 | 1 2560×1440 | 2 1920×1080`. The tap sent a `/api/stream/offer` body with `monitor: 1`, and the label became `Screen 2 of 2`. The real PC has one display, so the new stream stayed at `Connecting…` and no picture from screen 2 was claimed |
| Gamepad shortcut keys | Same page, pad open, all seven keys pressed and the class read 60 ms after the click and again after 400 ms | Esc sent `vk 27` down and up, Tab sent `vk 9` down and up, Alt+Tab sent `combo [Alt,Tab]`, Ctrl+C sent `combo [Ctrl,C]`, Ctrl+V sent `combo [Ctrl,V]`, Enter sent `vk 13` down and up, Win sent `combo [Win]`. Each key flashed (`on`) right after the press and the flash was gone 400 ms later |
| Pause when the page is out of sight | Same page, live at 3840×2160; a second tab was opened and brought to the front, and when the first page still reported `visible` the test set `visibilityState` to `hidden` and dispatched the event, then set it back to `visible` | With the hidden event the video paused (`paused: true`, 3840×2160) and the note `Paused while the page is out of sight` showed. On return the video played again from 35 s, one `{t:'keyframe'}` was sent, the socket count stayed at 3, and the pill stayed `Connected`. The browser itself would not hide the page in headless Chromium, so the event was sent by the test |
| Picture quality while live | Chromium at 430×932, real host on 127.0.0.1:8788 started with `--tone`, phone paired, the picture live, the quality panel open | The live line read `1 ms · 54 fps · 17 Mbps` at the start. Each choice reached the host (host log `quality change applied`) and the picture followed within a few seconds: Native 3840×2160 at 54 fps, 720p 1280×720 at 55 fps, 1080p 1920×1080 at 40 then 30 fps, 30 fps 28 fps, 6 Mbps stayed 6 Mbps. After six seconds at rest the line read `1 ms · 29 fps · 6 Mbps` and the video `currentTime` kept moving. The host reports 1920×1088 for 1080p (encoder padding). The automatic bitrate change stays out of the way for five minutes after a manual choice, so the 6 Mbps held |
| Phone microphone to the PC | Chromium with `--use-fake-device-for-media-stream`, a real host, a live picture | The host counted 0 microphone packets before the button, 299 packets and 21968 bytes after 6 seconds of talking (about 50 packets a second), and its log says `phone microphone track arrived`. The chip read `Mic on`, then `Mic muted` after the Mute button, and it disappeared when the button was pressed again. The picture stayed live at 1920×1088 and 31 fps. Playback on the PC was not tested: Windows needs a virtual cable to show it as a microphone |
| The listening line, and the phone link | The real panel on 127.0.0.1:8788, a host started with no switch, `netstat -ano`, the panel's QR picture decoded with jsqr | The check's new line read: `FAIL | The address Windows listens on | netstat shows 127.0.0.1:8788, but the host asked for 0.0.0.0. Windows is keeping this PC to itself. This test machine does that. Check the phone link below on your phone.` The card read `Tailscale · https://homepc.tail6016b5.ts.net:8789`, `Tailscale is up, so this address works on any network, including mobile data.`, code `983426`, and the decoded QR was `https://pcanywhere.vercel.app/pair?h=https%3A%2F%2Fhomepc.tail6016b5.ts.net%3A8789&c=983426`. The whole check then read 3 of 5, with the listening line and the home network line both failing for the same sandbox reason |
| First-run check and the firewall add | The real panel on 127.0.0.1:8788 with the PC ANYWHERE rule in place, a second host on ports 8796/8797, `netsh advfirewall firewall show rule name="PC ANYWHERE"` | Host A gave 3 of 4: host PASS, ports PASS (8788 and 8789 open), firewall PASS (rule on, inbound, 8788,8789), home network FAIL (`http://192.168.1.132:8788/` gave no answer; this machine answers on 127.0.0.1 only). Host B gave 2 of 4 and its firewall line failed with the fix `netsh advfirewall firewall add rule name="PC ANYWHERE" dir=in action=allow protocol=TCP localport=8796,8797`. `POST /api/setup/firewall` without administrator rights returned `The requested operation requires elevation (Run as administrator).` and the same command. The elevated add was not run: the approval prompt timed out twice |
| QR code pairing and the 5-minute redraw | A real host, the panel in Chromium, `jsqr` and `pngjs` on the QR picture, a phone page at 430×932 | The decoder read `http://127.0.0.1:5173/pair?h=http%3A%2F%2F127.0.0.1%3A8788&c=187660`; the code in the link matched the panel's code. Opening the link paired the phone (`HOMEPC`) and the viewer showed `Connected`. The panel made a new code (`962694`) after the first was used, and a second phone paired by typing `962694` into the form. After the code ended the panel showed `710807`, the QR picture changed, the countdown restarted at 4:53, and a claim with the old code answered `401 Wrong pairing code.` |
| Windows installer, one file | `PCAnywhere-Setup-1.0.0.exe` built with csc.exe on this PC, run as `PCAnywhere-Setup-1.0.0.exe /S` (silent), then uninstalled with `uninstall.ps1 -Quiet` | The setup returned 0. `%LOCALAPPDATA%\Programs\PCAnywhere` held `PCAnywhere.exe` (69,591,242 bytes), `PCAnywhere.Helper.exe`, `README.txt` and `uninstall.ps1`. The Start menu folder held `PC ANYWHERE.lnk` → `PCAnywhere.exe --minimised` and `Uninstall PC ANYWHERE.lnk` → `powershell.exe -File …uninstall.ps1 -Quiet`. The Run key was absent, so start with Windows stayed off. The uninstall entry read `PC ANYWHERE` / `1.0.0`. The installed copy answered `/health` with `{"ok":true,"version":"1.0.0","uptime":1}`. The uninstaller returned 0 and its log read `Folder left: False · uninstall entry left: False · Start menu folder left: False`; `/health` then answered nothing and no host process was left |
| Update line | The host started twice: once with `PCA_UPDATE_URL` pointing at a test `latest.json` that said 9.9.9, and once with the real release file. Chromium opened the panel at `/pc` both times | The first panel read `Version 9.9.9 is ready` and its Download button held `http://127.0.0.1:8799/PCAnywhere-Setup-9.9.9.exe`. The second panel read `You have the newest version (1.0.0).` and had no Download button. The real check read `https://github.com/uzairahm014/pc-anywhere/releases/latest/download/latest.json`, and `/api/update` held the file name, size 69,648,384 and the sha256 of the published installer |
| Installer finish page | `PCAnywhere-Setup-1.0.0.exe` started with no flags on this desktop, the window moved on screen and captured with `CopyFromScreen`, then closed with `WM_CLOSE` (the Cancel path) | The window read `PC ANYWHERE 1.0.0 is installed`. The first tick read `Start PC ANYWHERE now (the tray icon shows)` and was ticked; the second read `Start PC ANYWHERE with Windows (not needed for a first look)` and was clear. The buttons were `Cancel` and `Done`. After the close the log read `Cancel: nothing is installed.`, and the folder, the Start menu folder and the uninstall entry were gone. The accessibility API reported the two ticks as panes with no pattern, so the tick state came from the screenshot |
| Connection log | Chromium at 1280×1000, the real host panel at `/pc`, one phone paired with a real code, a file sent from the phone and the same file received on it, a second phone paired through `/api/pair/claim` and blocked from the panel | The `Clear the log` button asked once, then the card read `No events yet.` and the note read `The log is empty.`. The log then held 5 lines: pair, file sent (2640 bytes), file received (2640 bytes), pair of `Old iPhone SE`, block of `Old iPhone SE`, each with the time and the phone name. `Export the log` wrote 5 lines to `pcanywhere\host\dist\pcanywhere-log.txt`, 390 bytes, and the file held the same 5 lines |
| Files from the PC and a clipboard picture | Chromium at 430×932, a real host, a phone paired with a real code, two test files in `Downloads\PC ANYWHERE`, `clipboard-read` and `clipboard-write` granted | The panel listed `pca-large.bin` (400.0 KB) and `pca-small.txt` (1.9 KB), each with its date. A tap on the small file printed `pca-small.txt is on this phone · 1.9 KB of 1.9 KB`, the card reported 1920 bytes received, and the browser's download was 1920 bytes. The clipboard held `image/png`; the button saved it as `phone-image-2026-12-12T14-34-59.png`, 5003 bytes on disk with the PNG header `89504e470d0a1a0a`, in `C:\Users\uzair\Downloads\PC ANYWHERE` |
| Two PCs on one phone | Two hosts on ports 8788 (`HOMEPC`) and 8790 (`UZAIR-LAPTOP`), one Chromium page at 430×932, real pairing codes for both | Both PCs paired from one phone and the list showed both, with the name, the address, `last seen just now` and a remove button. `Use` on the other PC reloaded the page to it: the top bar showed its name, the picture was 3840×2160 with `currentTime` moving, the WebSocket went to `ws://127.0.0.1:8788/ws/control` (and to 8790 before the switch), that PC answered `/api/system` 200 with the phone's token while the other answered 401, and the remove button left one row |
| Start with Windows and `--minimised` | The real panel at 127.0.0.1:8788, `reg query` before and after each step, a host started with `--minimised` | The box was clear and the value absent. A click wrote `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\PCAnywhere` = `wscript.exe "…\pcanowhere-silent.vbs"` and the panel showed that path and command. A second click removed the value and the launcher file, and `reg query` then said the value was not found. A host started with `--minimised` printed no banner, logged `tray icon started` and left a `powershell.exe` tray process alive with `pcanowhere-tray.ps1`. The tray icon itself was not seen, and no sign-out was done |
| Pairing: 6 digits, 5 minutes, three tries, block | Chromium at 430×932 plus the PC panel at 127.0.0.1:8788, fresh pairing codes, direct claims to the host | A new code was six digits and its TTL was 300 s. The phone paired with it and the viewer came up `Connected`. With a live code, wrong code 1 and 2 answered `Wrong pairing code.`, wrong code 3 answered `Too many wrong codes. Wait 60 seconds and try again.`, and a fourth try right after answered `Wait 60 second(s) and try again.` After 61 s the same code accepted a try again (`Wrong pairing code.`). The panel listed the phone with its name, platform and last seen time; its Block closed the phone's link, and the phone showed `Blocked` and `Blocked by the PC`, with `videoWidth` 0, the video paused, no stream attached, and `/api/system` answering 401 |
| Clipboard both ways in the viewer | Chromium at 430×932, real host paired, `WebSocket.prototype.send` patched to record the messages and send nothing, then the clipboard sheet filled and both buttons pressed | **Send to the PC** sent `{t:'clipboard.set',text:'hello from the phone'}` then `{t:'clipboard.get'}`. With the same text injected back as a `clipboard` message, the sheet showed `Sent to the PC clipboard`. **Read from the PC** sent `{t:'clipboard.get'}`; with `text that was on the PC` injected back, the box showed that text, the line read `Copied from the PC to this phone`, and `navigator.clipboard.readText()` returned the same text. The PC clipboard was not changed: the replies were injected, not read from the PC |
| Send a file from the phone with progress and a cap | Chromium at 430×932, real host, an 8 MB file picked from disk with the upload set to 512 KB/s, then a 51 MB file; the address of every `/api/send` request was logged | The bar went from 0% to 100% in 39 steps, and the card showed `Sending pca-check-….bin (8.0 MB) · 19%` on the screen and `· 18%` in the line read a moment earlier. One request went to `/api/send?name=pca-check-….bin` and the green line read `pca-check-….bin is on the PC in C:\Users\uzair\Downloads\PC ANYWHERE`. The files really landed on the PC and were deleted after the check. The 51 MB file was refused with `too-big.bin is 51.0 MB. The cap is 50 MB, so it stayed on this phone.` and no request was made |
| Reconnect by itself | Chromium at 430×932, real host, every `WebSocket` kept in a list, then the control socket closed from the page | The pill went `Connected` → `Reconnecting…` → `Connecting…` → `Connected`. 4 sockets were made in total and no more after the link returned. Before the reconnect the video was 3840×2160 and playing; after it the video was 3840×2160 again and playing from 5 s elapsed |
| Two-finger double tap is a right click | Same page, `hasTouch` on, two fingers 80 px apart put down and lifted twice with the real touch input, then once, then one finger twice | Two-finger double tap sent `{t:'button',button:'right',action:'click'}` and no key. One two-finger tap sent nothing. One finger twice still sent `{t:'button',button:'left',action:'double'}` |
| Tap and drag on the picture with the gamepad open | Chromium at 430×932, real host paired, gamepad open, one tap then one drag on the picture, messages recorded and blocked | The tap sent `button left click` and no key. The drag sent 6 relative mouse moves and no click. Nothing reached the PC |
| Stick lights the arrow keys it holds | Same page, stick pushed to the top right, then the finger lifted | The Up and Right keys of the D-pad were lit (`on`) while the stick held them, and no key was lit after the lift. The two arrow keys were sent as `vk 39` and `vk 38` down, then up |
| Virtual gamepad D-pad corner keys | Same page at 430×932 and 932×430, keys recorded and blocked, then R, F, 1 and 2 pressed; every pad control measured and compared with every other | R sent `vk 82` down and up, F sent `vk 70`, 1 sent `vk 49` and 2 sent `vk 50`. All 20 controls stayed inside both screens and above the viewer bar, with no control on top of another. The corner keys are 44×44 px in portrait and 39×39 px in landscape, the same as the arrows. Nothing reached the PC |
| Stay awake while a desktop is open | Chromium at 430×932 with the real host paired, `navigator.wakeLock.request` wrapped to count each call, then the desktop opened and closed with the Close button | The page asked for a screen lock when the desktop opened and gave it back when the desktop closed. The dev build runs the effect twice, so the count was 2 requests and 2 releases; one lock was held while the desktop was open. Not tried on an iPhone |
| Virtual gamepad triggers and mouse buttons | Same page at 430×932 and 932×430, keys and clicks recorded and blocked, then L2, R2, LMB and RMB pressed | L2 sent `vk 16` (Shift) down and up, R2 sent `vk 17` (Ctrl) down and up, LMB sent `button left click` and RMB sent `button right click`. The same presses worked in landscape. All 16 controls stayed inside both screens and above the viewer bar: portrait keys up to 54 px and shoulder keys 65×28, landscape keys up to 47 px and shoulder keys 57×25. Nothing reached the PC |
| Share a screen with another device | Real host, Desktop tab, “Create a share code” | The host made a real one-time code (`ZNTD-WHPU`) and the page showed the link to the site with the PC's Tailscale address. A second device was not here, so the other side of the share is untested |
| Actions with no visible proof | Same run, on a PC that was in use by hand | Ctrl + A, Ctrl + C, Ctrl + X, Ctrl + Y, Save, Print, Reload, Win + A, Win + N, Next desktop, Previous desktop, Mute and Play or pause showed no change I could see: the focus left my window in the middle of the run, so the keys may have gone elsewhere. None of these is claimed as working |
| The fixed button works from the phone screen | Chromium 430×932 paired to the real host: Show 50, then “Save a screenshot” pressed | The note said “Win + PrtScn sent to the PC”, and a new PNG landed in `Pictures\Screenshots` in the same second |

## Manual checks performed

| Check | How | Result |
| --- | --- | --- |
| Browser playback | Chromium loaded the PWA, paired against the live host, opened the viewer | 932 video frames decoded, 3840×2160, `readyState 4` |
| Icon rendering | Rendered PNG icons inspected | Correct, no misplaced shapes |
| GPU encode load | `ffmpeg -f lavfi -i ddagrab…` with `-c:v h264_nvenc` | 59 fps sustained |
| Audio capture | WASAPI helper output measured with `volumedetect` | mean −25.9 dB, max −9.8 dB on real sound |
| Input helper | `monitors`, `clipboard.get`, `screenLocked`, `session` ops | Correct real values |
| App list | `/api/apps` against the registry | Real installed software returned |

| Packaged host starts | `release/PCAnywhere.exe --headless` on test ports, fresh data folder | `/health` ok, panel 200, helper started |
| Installer payload | `install.ps1 -InstallDir <temp> -SkipSystem -SkipSetup -NoLaunch -Quiet` | Both binaries copied, shortcuts created, installed `PCAnywhere.exe` served `/health` |
| Uninstaller | `uninstall.ps1 -InstallDir <temp>` | Install folder and its shortcuts removed, another product's shortcuts untouched |
| ZIP extraction | `extractZip` on a `Compress-Archive` archive with a nested folder | 2 entries listed, both files byte-correct after extraction |
| Release downloads | `GET /downloads/PC-Anywhere-1.0.0-Setup.exe` from the built site | 200, 28,192,768 bytes, checksum matches `SHA256SUMS.txt` |
| iPhone app | GitHub Actions run `48393207428` on `macos-15` | unsigned `.ipa` produced, 239,190 bytes, arm64 binary, no `_CodeSignature` |
| PWA build | `npm run build` | Typecheck clean, 227 KB JS (71 KB gzip), downloads copied |
| Host build | `npm run build` | Typecheck clean |
| Single-file host | `@yao-pkg/pkg` → `PCAnywhere.exe` | 66 MB executable produced |

## Not tested here

These need hardware or accounts that are not on this machine. They are stated as untested rather
than claimed:

- **iPhone and Safari.** No iPhone was attached. The client targets iOS 16.4+ WebRTC and WebCodecs
  behaviour, and the layout is built for a 430×932 CSS viewport, but the run-time behaviour on the
  device itself is unknown.
- **Tailscale from a phone on mobile data.** Tailscale was running on the PC. A second tailnet
  device and cellular path were not available.
- **`tailscale serve` HTTPS.** Requires HTTPS certificates enabled in a tailnet admin console.
- **Pairing by scanning the QR code with the iOS Camera app.**
- **Bluetooth controller through the Gamepad API.**
- **PS Remote Play and Xbox app streaming.** The launchers are detected; a console was not present.
- **Code signing.** The binaries are unsigned.

## Reproduce

```bash
cd pcanywhere/host
npm run build
node --test test/*.test.mjs
```

For a quick manual smoke test:

```bash
node dist/index.js            # note the pairing code
curl -k https://127.0.0.1:8789/api/info
```

Then open <http://127.0.0.1:8788/> and scan the code.
