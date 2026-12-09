# Console streaming

A browser cannot speak the PS5 Remote Play protocol, the Xbox console protocol or the Nintendo
protocol. Anyone who claims a pure web client does is proxying someone else's service. PC ANYWHERE
takes the honest route: the console's own PC application runs on your PC, and PC ANYWHERE streams
that window with the same low-latency pipeline as the desktop.

## PlayStation 5

1. Install **PS Remote Play** on the PC (the Gaming tab shows a winget command when it is missing).
2. On the PS5, once: **Settings → System → Remote Play → Enable Remote Play**.
3. On the PS5, once: **Settings → System → Power Saving → Features Available in Rest Mode → Stay
   Connected to the Internet**.
4. In PC ANYWHERE → Gaming → PlayStation 5 → **Open**. The Remote Play app starts on the PC.
5. Sign in if asked, pick your console. The stream now shows the console.

The console can be in rest mode *if* step 3 is done. It cannot be fully powered off: no software can
wake a powered-off console over the network, because the network stack is off too.

## Xbox

1. On the console, once: **Settings → Devices & connections → Remote features → Enable remote
   features**. Keep the console in sleep mode, not energy-saving, for instant-on.
2. In PC ANYWHERE → Gaming → Xbox → **Open**. The Xbox app opens on the PC.
3. Play a cloud title, or start console streaming from the app.

Cloud gaming runs in the Xbox app with the account already signed in on the PC, which is why this
path works without any Xbox API integration.

## Nintendo Switch

There is no official remote play. Nintendo sells no streaming service and exposes no protocol. Two
legitimate options:

- **Capture card.** HDMI from the dock into a USB capture device, then OBS on the PC. The Gaming tab
  opens OBS, and the stream shows OBS with near-zero extra latency (one extra frame introduced by
  OBS if you use its "Low Latency" output).
- **Handheld capture** with a compatible device, same idea through OBS.

PC ANYWHERE does not pretend a Switch can be reached any other way.

## Other launchers

Steam, Epic, EA and Ubisoft entries simply launch the real launcher. Games do not need to be
registered anywhere: because the whole desktop is streamed, any game that runs on Windows can be
played.

## Recommended settings for consoles

- 60 fps, 20–40 Mbps on a good connection.
- Game mode on the phone (disable Low Power Mode) so ProMotion stays at 120 Hz where the app is
  receiving 120 fps.
- A Bluetooth controller paired in iOS Settings. Games that accept a real pad through their PC app
  (PS Remote Play maps the DualSense) work best; the browser gamepad mapping is a fallback.
