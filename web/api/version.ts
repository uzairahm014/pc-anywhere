/* Latest host release metadata. Update this file when a new host build is published. */
const RELEASE = {
  version: '1.0.0',
  released: '2026-12-09',
  host: {
    platform: 'windows-x64',
    minimum: 'Windows 11 22H2',
  },
  downloads: [
    { label: 'Windows installer', file: 'PC-Anywhere-1.0.0-Setup.exe', url: '/downloads/PC-Anywhere-1.0.0-Setup.exe' },
    { label: 'Windows portable', file: 'PC-Anywhere-1.0.0-windows-x64.zip', url: '/downloads/PC-Anywhere-1.0.0-windows-x64.zip' },
  ],
  notes: [
    'Desktop Duplication capture with NVENC H.264/HEVC/AV1 encoders detected automatically.',
    'WebRTC media with H.264 and an Opus audio track from WASAPI loopback.',
    'WebCodecs compatibility transport for browsers that block WebRTC.',
    'Pairing codes are six digits, expire after 5 minutes and work once.',
  ],
}

export default function handler(req: { method?: string }, res: any): void {
  res.setHeader('cache-control', 'no-store')
  res.setHeader('access-control-allow-origin', '*')
  if (req.method === 'OPTIONS') {
    res.status(204).end()
    return
  }
  res.status(200).json(RELEASE)
}
