PC ANYWHERE 1.0.0 — Windows host
================================

What this installs
------------------
* PCAnywhere.exe         the host: capture, NVENC encode, WebRTC, files, apps, terminal
* PCAnywhere.Helper.exe  native helper: SendInput, clipboard, monitors, WASAPI audio
* A firewall rule for TCP 8788/8789 and UDP 42000-42100
* A start-at-login entry (HKCU Run key)
* Desktop and Start menu shortcuts

Requirements
------------
* Windows 11 (Windows 10 2004 or newer also works)
* An NVIDIA GPU with a current driver for NVENC. Without NVENC the host reports
  the failure instead of pretending to stream.
* ffmpeg with NVENC. The setup installs it with winget when it is missing.
* Tailscale (free) for access from outside your home network.

First run
---------
1. The installer opens http://127.0.0.1:8788/ — that is the PC panel.
2. The panel shows a QR code and a six-digit pairing code that lives for 5 minutes.
3. Scan the QR code with the iPhone Camera app, or open the pairing page and
   type the address and the code.
4. In Safari: Share > Add to Home Screen.

Files
-----
Config and logs: %LOCALAPPDATA%\PCAnywhere\
  config.json   settings and hashed device tokens
  audit.jsonl   connection and action log
  logs\host.log host log
  tls\          self-signed certificate

Uninstall
---------
Run uninstall.ps1 from this folder (or Settings > Apps on Windows).
Add -PurgeData to also delete your pairings.

Security
--------
The host listens on the network only for paired devices. Every request needs a
device token that the phone received during pairing. Video goes over WebRTC with
SRTP. The terminal and file APIs use the same token. Administrator actions always
show a real Windows UAC prompt.
