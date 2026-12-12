PC ANYWHERE 1.0.0 — Windows host
================================

What this installs
------------------
* PCAnywhere.exe         the host: capture, NVENC encode, WebRTC, files, apps, terminal
* PCAnywhere.Helper.exe  native helper: SendInput, clipboard, monitors, WASAPI audio
* A Start menu entry "PC ANYWHERE" that starts the host and the tray icon
* A Start menu entry "Uninstall PC ANYWHERE"
* An entry in Windows > Settings > Apps

It installs for you only, in %LOCALAPPDATA%\Programs\PCAnywhere. Windows asks for no
administrator. The firewall rules need one, so the setup adds them only when it has it;
the first-run card in the panel says what is still missing.

Start with Windows is OFF. Tick it in the setup window, or turn it on later in the panel.
The setup window also has "Start PC ANYWHERE now", ticked, which starts the host with the
tray icon and opens the panel.

A silent install is: PCAnywhere-Setup-1.0.0.exe /Q
It installs with no window and starts nothing. Start it yourself with
"%LOCALAPPDATA%\Programs\PCAnywhere\PCAnywhere.exe" --minimised

Requirements
------------
* Windows 11 (Windows 10 2004 or newer also works)
* An NVIDIA GPU with a current driver for NVENC. Without NVENC the host reports the
  failure instead of pretending to stream.
* ffmpeg with NVENC. The setup installs it with winget when it is missing.
* Tailscale (free) for access from outside your home network.

First run
---------
1. The setup opens http://127.0.0.1:8788/ — that is the PC panel.
2. The panel shows a QR code and a six-digit pairing code that lives for 5 minutes.
3. Scan the QR code with the iPhone Camera app, or open the pairing page and
   type the address and the code.
4. In Safari: Share > Add to Home Screen.

Files
-----
Config and logs: %LOCALAPPDATA%\PCAnywhere\
  config.json   settings and hashed device tokens
  audit.jsonl   connection and action log
  connection-log.jsonl  the connection log shown in the panel
  logs\host.log host log
  tls\          self-signed certificate

Uninstall
---------
Start menu > PC ANYWHERE > Uninstall PC ANYWHERE, or Settings > Apps.
Add -PurgeData to also delete your pairings:
  powershell -File uninstall.ps1 -PurgeData

Security
--------
The host listens on the network only for paired devices. Every request needs a
device token that the phone received during pairing. Video goes over WebRTC with
SRTP. The terminal and file APIs use the same token. Administrator actions always
show a real Windows UAC prompt.
