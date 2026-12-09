import QRCode from 'qrcode'

/** QR image as a data URL. The phone camera app opens the link directly. */
export async function qrDataUrl(text: string): Promise<string> {
  return QRCode.toDataURL(text, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 420,
    color: { dark: '#0b0f14', light: '#ffffff' },
  })
}

/** Terminal QR for the console window, for people who do not open the panel. */
export async function qrTerminal(text: string): Promise<string> {
  return QRCode.toString(text, { type: 'terminal', small: true, errorCorrectionLevel: 'M' })
}

export function pairLink(viewerUrl: string, hostUrl: string, code: string): string {
  const base = viewerUrl.replace(/\/$/, '')
  const params = new URLSearchParams({ h: hostUrl, c: code })
  return `${base}/pair?${params.toString()}`
}
