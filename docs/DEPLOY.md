# Deploy

## Client and API on Vercel

The deployable project is `pcanywhere/web`. It builds the PWA and ships three serverless
functions from `web/api`.

```bash
cd pcanywhere/web
npm install
npm run build          # local check
npx vercel link        # pick a project name, e.g. pc-anywhere
npx vercel deploy --prod
```

If you use the dashboard instead: root directory `pcanywhere/web`, framework **Vite**, build
command `npm run build`, output directory `dist`. `web/vercel.json` already contains the rewrites
for `/pair`, `/download` and `/setup`, plus cache headers for `sw.js` and `/api`.

### Live deployment

| Item | Value |
| --- | --- |
| Vercel project | `pcanywhere` (team `coder2014uzair-3194`) |
| Production URL | <https://pcanywhere.vercel.app> |
| Source | <https://github.com/uzairahm014/pc-anywhere> |
| Root directory | `web` |

The Vercel project is not connected to the GitHub repository, so Vercel does not build on push.
Deploy by hand from `pcanywhere/web` with `npx vercel deploy --prod`. The repository root is
`pcanywhere/`, so a Git connection would need the root directory set to `web` in the dashboard
first.

The host defaults to this URL (`DEFAULT_VIEWER` in `host/src/config.ts`), so the pairing QR code
already points at the live site. Change it with `PCA_VIEWER_URL` if you deploy somewhere else.

### Environment variables

| Name | Purpose | Required |
| --- | --- | --- |
| `TURN_URL` | e.g. `turn:relay.example.com:3478` | no |
| `TURN_USERNAME` | TURN credential username | no |
| `TURN_CREDENTIAL` | TURN credential | no |

Without TURN, `/api/ice` returns STUN only and the client still works whenever a direct path is
possible — which inside Tailscale is always, because Tailscale already carries the traffic.

### Release downloads

Copy the built host into the site so `/download` serves it:

```
pcanywhere/web/public/downloads/
  PC-Anywhere-1.0.0-Setup.exe
  PC-Anywhere-1.0.0-windows-x64.zip
```

Then redeploy. `web/api/version.ts` lists those file names; update it when the version changes.

## Host

The host is not deployed to a server. It runs on your PC:

```bash
cd pcanywhere/host
npm install
npm run build
npm run build:exe                     # -> host/release/PCAnywhere.exe
powershell -ExecutionPolicy Bypass -File ../scripts/build-installer.ps1
```

`build-installer.ps1` uses IExpress, which ships with Windows, so no extra tooling is needed. It
writes `PC-Anywhere-<version>-Setup.exe` and a portable ZIP into `host/release`.

### Code signing (optional)

```powershell
signtool sign /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 /a PC-Anywhere-1.0.0-Setup.exe
```

Without a certificate, SmartScreen shows "Unknown publisher" once. Say so in your instructions
rather than telling people to disable SmartScreen.

## Autostart and power

The installer writes `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\PCAnywhere` with
`--headless`, so the host starts at login as the signed-in user. `--setup` sets
`standby-timeout-ac 0` so the PC stays awake while plugged in. Revert with
`powercfg /change standby-timeout-ac 20`.

## Verifying a deployment

```bash
curl -s https://<your-app>.vercel.app/api/health
curl -s https://<your-pc>.<tailnet>.ts.net:8789/health
```

Both must return `{ "ok": true }`. Then open the PWA, pair, and press Connect now.
