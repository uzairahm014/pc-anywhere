# Limits, stated plainly

Every line here is a real constraint of Windows, iOS, browsers or the GPU. None of them is a
feature that was skipped quietly.

## Platform

- **Windows host only.** Desktop Duplication (`ddagrab`) and NVENC are Windows/NVIDIA APIs. A macOS
  or Linux host would need a different capture stack; this project does not ship a `.dmg` or `.deb`
  because such a build could not capture a desktop the way this one does. Macs and Linux machines
  work as clients.
- **No ARM host build.** The packaged binary targets `win32-x64`.

## Installation and mobile OS rules

- **iOS cannot install a web app programmatically.** Add to Home Screen is a user action in Safari.
- **The `.ipa` is unsigned.** GitHub Actions builds it on a macOS runner, but signing needs an
  Apple Developer certificate that this project does not have. iOS refuses an unsigned app, so
  you must sign it with your own Apple ID (Sideloadly, AltStore: seven days per sign) or your own
  certificate. The Home Screen app (`manifest.webmanifest` plus `apple-mobile-web-app-*` tags)
  needs no signing and never expires.
- **A browser cannot wake a PC that is switched off.** Wake-on-LAN is a UDP packet to the network
  card, and Safari cannot send one. Use the remote access switch instead: the PC keeps running
  and can be opened again from the phone.
- **The PC cannot install software on the iPhone.** Tailscale, and any other iOS app, must come from
  the App Store after you tap Install.
- **A USB cable cannot pair the iPhone to the PC.** Safari has no access to the USB interface. USB
  is useful only for internet tethering, which is a valid way to reach the PC when Wi-Fi blocks
  peer traffic.
- **UAC is never bypassed.** Elevated actions show the Windows prompt on the PC.

## Streaming

- **HDR is not supported.** 8-bit SDR only.
- **One display at a time.** The encoder captures one output; switch displays in Settings.
- **One viewer at a time.** A second viewer replaces the first.
- **Adaptive bitrate restarts the encoder.** NVENC cannot reconfigure mid-stream, so a step change
  costs roughly 300–600 ms and happens at most every 6 seconds.
- **Audio needs an active render stream to exist.** WASAPI loopback reports silence as no data; the
  host fills those gaps with zeros so timing stays correct.
- **Codec support in WebRTC is H.264.** Safari does not decode HEVC or AV1 inside
  `RTCPeerConnection`. The host can produce HEVC and AV1 (`hevc_nvenc`, `av1_nvenc` are detected),
  and Settings exposes the choice, but browsers only accept H.264 over WebRTC. The WebCodecs
  compatibility transport currently sends H.264 as well.
- **No HDR metadata, no 10-bit, no 4:4:4.**

## Input and controllers

- **A virtual Xbox controller needs ViGEmBus**, a kernel-mode driver. This build does not install
  kernel drivers. Bluetooth controllers appear through the browser Gamepad API and are mapped to
  keyboard and mouse input, which works in most games but is not the same as a real pad.
- **iOS shows a gamepad to Safari only after a button press**, and only on iOS 16.4 or newer.

## Consoles

- **PS5 and Xbox have no browser-accessible remote protocol.** Console support is passthrough: the
  official PC app runs on the host and PC ANYWHERE streams that window. PS5 must be on or in Rest
  Mode with Remote Play enabled once; Xbox needs Remote features enabled once.
- **Nintendo Switch has no official remote play at all.** A USB capture card plus OBS on the PC is
  the only legitimate path, and the app says so instead of offering a fake button.

## Terminal

- **No PTY.** The terminal runs a persistent PowerShell process reading commands from stdin. Full
  screen interactive programs (`vim`, `top`, `nano`) do not draw correctly. Commands, scripts,
  builds and streamed output work.
- **Commands time out after 10 minutes** and can be stopped at any time.

## Files and applications

- **Files are limited to drive roots that exist** (`C:\`, `D:\`, …). Network share paths must be
  mapped to a drive first.
- **Uploads are one file per request.** Large uploads show progress and can be abandoned by leaving
  the screen, but a resume protocol is not implemented.
- **Application list comes from the registry and Start menu.** Packaged (MSIX) apps appear only when
  they have an uninstall entry.
- **Uninstall runs the vendor's uninstaller.** Some uninstallers need interaction on the PC; the
  window is visible in the stream.

## Networking

- **Relays are sometimes necessary.** When both peers are behind symmetric NAT, a direct WebRTC
  path fails. Tailscale then relays through its free DERP network. A TURN server would do the same
  for plain WebRTC; configure `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL` and the hosted
  `/api/ice` will hand them out. Neither relay is paid for by this project.
- **Sleep stops everything.** Wake-on-LAN from the phone is not implemented. The installer disables
  sleep while the PC is plugged in.
- **The PC's power plan matters.** Aggressive power settings can park the GPU and stall the encoder.
