# Launch kit

Ready-to-use text for the channels that send real users. Nothing here is posted automatically: each
item needs a person with an account on that site. Post from your own account and answer the replies,
because a post with no answers dies.

Site: <https://pcanywhere.vercel.app> · Source: <https://github.com/uzairahm014/pc-anywhere>

---

## 1. The one-line pitch

> PC ANYWHERE streams your own Windows 11 desktop and games to your phone, free, self-hosted, with
> NVIDIA hardware encoding and no subscription.

Short forms:

- **10 words**: Your Windows PC on your phone. Free, self-hosted, no subscription.
- **25 words**: PC ANYWHERE is an open-source Windows host and browser client. It streams the real
  desktop with NVENC over WebRTC. Pair once, add to Home Screen, play.
- **Why it is different**: no account, no relay server, no per-minute billing. The video goes from
  your PC to your phone and nowhere else.

## 2. What to say, and what not to say

Say:

- It is free and the source is public.
- It runs on Windows 11 with an NVIDIA GPU (NVENC). AMD and Intel GPUs fall back to software
  encoding, which is slower.
- The phone client is a website. No App Store app, no TestFlight, no account.
- Remote access off your network uses Tailscale, which is free for personal use.
- The Windows build is unsigned, so SmartScreen shows "Unknown publisher" once.

Do not say:

- "Works on any PC" — the host is Windows 11 only.
- "Zero setup" — the user installs the host, pairs once and installs Tailscale for mobile data.
- "Better than Parsec/Moonlight" — say what it does, let people compare.
- "No latency" — say the measured numbers and link `docs/TESTING.md`.

## 3. Hacker News (Show HN)

Best day: Tuesday to Thursday, 13:00–16:00 UTC. Title must start with "Show HN:".

**Title**

```
Show HN: PC Anywhere – self-hosted Windows desktop and game streaming to a browser
```

**First comment** (post it yourself right after submitting)

```
Author here. I wanted my Windows PC on my iPhone without a subscription, an account, or a
third-party relay in the video path, so I built one.

How it works:
- The host is a Node.js app packaged as a single .exe. It captures the desktop with Desktop
  Duplication (ffmpeg ddagrab), encodes with NVENC H.264, and sends it over WebRTC (werift) with
  SRTP. A WebSocket + WebCodecs path is the fallback when WebRTC is blocked.
- Input goes through a small C# helper that calls SendInput. Audio is WASAPI loopback into Opus.
- The client is a React PWA. Pairing is a one-time six-digit code that lives for 5 minutes; the phone keeps a device token
  that the PC can revoke. Nothing is exposed without a token.
- Off-network access uses Tailscale, so there is no port forward and no public IP.

Measured on an RTX 5070 Ti at 2560x1440: 59 fps capture, WebRTC delivering 3840x2160 to a browser
peer in the end-to-end test. The test suite runs on this PC: 25 tests, including a real
NVENC pipeline, a real WebRTC answer, the install-count dedupe, the remote access switch, a single
screen capture at a time and the PC tools.

Honest limits: Windows 11 host only (no macOS or Linux host), no HDR, no PTY terminal, unsigned
binary, and iOS still needs a manual "Add to Home Screen".

Code: https://github.com/uzairahm014/pc-anywhere
Downloads: https://pcanywhere.vercel.app/download
```

## 4. Reddit

Read each subreddit's self-promotion rules first. Many require a normal comment history, and some
ban launch posts from new accounts. Post one subreddit per day, not all at once.

**r/selfhosted** — title

```
I built a self-hosted remote desktop for Windows that streams to a browser, no account and no relay
```

Body

```
I wanted remote access to my own PC without a subscription or a vendor account in the middle, so I
wrote one. It is free and the source is public.

- Windows 11 host, single .exe, starts at login
- Desktop Duplication capture, NVENC H.264, WebRTC with SRTP
- Browser client: iPhone, iPad, Mac, Android. Add to Home Screen, no App Store
- Files, apps, PowerShell terminal, clipboard, audio
- One-time pairing code, per-device tokens, revocable, activity log
- Off-network access over Tailscale, so no port forwarding

Limits I will not hide: Windows host only, unsigned binary, no HDR, no PTY, and iOS needs a manual
Add to Home Screen.

https://pcanywhere.vercel.app
```

**r/cloudygamer** and **r/MoonlightStreaming** — title

```
Free self-hosted alternative for streaming your PC to a phone browser (NVENC + WebRTC)
```

Body: use the r/selfhosted text, and add the measured numbers: 59 fps at 2560x1440, 24 Mbps
default, H.264 baseline for Safari, WebCodecs fallback.

**r/remoteplay** and **r/PS5** — angle: the app shows the PS Remote Play window on the phone, so a
PS5 can be played through it. Say clearly that Sony's app does the streaming and this app only
displays and controls the PC. Switch needs a capture card.

**r/homelab** — angle: no inbound ports, Tailscale only, audit log, token revocation.

## 5. X / Twitter thread

```
1/ Your Windows PC, on your phone, with no subscription and no account.

PC ANYWHERE is a self-hosted host + browser client. NVENC capture, WebRTC transport, free and open
source. https://pcanywhere.vercel.app

2/ The host is one .exe. It captures with Desktop Duplication, encodes with NVENC, and serves a
pairing QR code. Scan it with the iPhone camera.

3/ The client is a website. Add to Home Screen and it opens full screen. No App Store, no
TestFlight, no login.

4/ Off your network it uses Tailscale. No port forward, no public IP, no relay in the video path.

5/ Pairing is a one-time six-digit code that lives for 5 minutes. Three wrong codes stop every try for 60 seconds. Each device gets a token the PC can block. There is an
activity log.

6/ Measured: 59 fps at 2560x1440, 3840x2160 delivered to a browser peer in the end-to-end test.

7/ Limits, stated plainly: Windows 11 host only, unsigned binary, no HDR, no PTY terminal.

Code: https://github.com/uzairahm014/pc-anywhere
```

Attach `web/public/og.png` or `docs/shot-desktop.png` to the first post.

## 6. Product Hunt

- **Tagline**: Your Windows PC on your phone. Free and self-hosted.
- **Topics**: Developer Tools, Productivity, Gaming, Open Source
- **First comment**: use the Hacker News first comment, shortened to 120 words.
- **Gallery**: `docs/shot-live-download.png`, `docs/shot-desktop.png`, `docs/shot-connect-mobile.png`,
  `docs/shot-app-connect.png`.
- Launch at 00:01 PT. Ask for support in the comments, not by mass DM.

## 7. Other places that accept launches

- **GitHub**: the repo description, topics and a v1.0.0 release with the installer attached. Release
  pages are indexed and appear in GitHub search.
- **AlternativeTo**: add PC ANYWHERE as an alternative to Parsec, TeamViewer and Chrome Remote
  Desktop.
- **awesome-selfhosted**: open a pull request under "Remote Access". Follow their entry format.
- **awesome-remote-desktop** style lists: same rule, one line, correct format.
- **Discords**: Tailscale, Moonlight, self-hosted and homelab servers usually have a
  `#showcase` or `#projects` channel. Ask a moderator before posting.
- **YouTube and TikTok**: a 40-second clip of a game running on the phone gets more clicks than any
  text post. Show the pairing QR, then gameplay, then the latency number.

## 8. After the post

- Answer every comment in the first 3 hours. That is what keeps a post on the front page.
- When someone reports a bug, open a GitHub issue and link it in the reply.
- Keep the limits paragraph in every post. It stops the "this is fake" replies and it is true.
- Watch: `https://pcanywhere.vercel.app/api/stats` for the live install and download counts, GitHub
  stars and clones, and the Vercel request log. The site runs no analytics script, so the counter and
  the Vercel dashboard are the only numbers.

## 9. Copy blocks

```
PC ANYWHERE — your Windows PC on your phone. Free, self-hosted, no account.
https://pcanywhere.vercel.app
```

```
Stream your own Windows 11 desktop and games to any browser. NVENC + WebRTC, free and open source.
https://pcanywhere.vercel.app
```
