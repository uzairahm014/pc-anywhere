import { useEffect, useState } from 'react'
import { Icon, Logo } from '../components/Icon'
import { api, saveSession, loadSession } from '../lib/api'

export function PairPage() {
  const params = new URLSearchParams(window.location.search)
  const hostParam = params.get('h') ?? ''
  const codeParam = params.get('c') ?? ''

  const [base, setBase] = useState(hostParam)
  const [code, setCode] = useState(codeParam)
  const [name, setName] = useState(defaultName())
  const [state, setState] = useState<'idle' | 'pairing' | 'done' | 'error'>(codeParam && hostParam ? 'pairing' : 'idle')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (loadSession() && !codeParam) {
      window.location.replace('/')
    }
  }, [codeParam])

  useEffect(() => {
    if (hostParam && codeParam) void claim(hostParam, codeParam)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function claim(hostUrl: string, pairCode: string) {
    setState('pairing')
    setError(null)
    try {
      const normalized = /^https?:\/\//i.test(hostUrl) ? hostUrl.replace(/\/+$/, '') : `https://${hostUrl.replace(/\/+$/, '')}`
      const result = await api<{ token: string; hostName: string; deviceId: string }>(null, '/api/pair/claim', {
        base: normalized,
        method: 'POST',
        body: JSON.stringify({ code: pairCode.trim(), deviceName: name, platform: 'ios' }),
      })
      saveSession({ base: normalized, token: result.token, hostName: result.hostName, deviceId: result.deviceId })
      setState('done')
      window.setTimeout(() => window.location.replace('/'), 700)
    } catch (err) {
      setState('error')
      setError((err as Error).message)
    }
  }

  return (
    <div className="landing">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Logo size={44} />
        <div>
          <div style={{ fontWeight: 750, letterSpacing: -0.4, fontSize: 17 }}>PC ANYWHERE</div>
          <div className="tiny muted">Secure pairing</div>
        </div>
      </div>

      <h1>
        Pair this <span className="grad">iPhone</span>
      </h1>
      <p className="lede">
        One code, one use, five minutes. After pairing, this phone keeps a device token that the PC can block at
        any time.
      </p>

      <div className="hero-band">
        {state === 'pairing' && (
          <div className="center">
            <div className="spinner" />
            <div style={{ fontWeight: 600 }}>Pairing with your PC…</div>
            <div className="tiny muted" style={{ marginTop: 6 }}>
              If this hangs, the PC is unreachable from this network. Turn on Tailscale on the phone.
            </div>
          </div>
        )}

        {state === 'done' && (
          <div className="center">
            <div style={{ fontSize: 40 }}>✓</div>
            <div style={{ fontWeight: 650, marginTop: 8 }}>Paired. Opening PC ANYWHERE…</div>
          </div>
        )}

        {(state === 'idle' || state === 'error') && (
          <>
            {state === 'error' && <div className="notice warn-notice" style={{ marginBottom: 14 }}>{error}</div>}
            <div className="field">
              <label>PC address</label>
              <input
                className="input"
                placeholder="https://homepc.tailnet.ts.net"
                value={base}
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                onChange={(e) => setBase(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Pairing code from the PC</label>
              <input
                className="input code-input"
                placeholder="123456"
                value={code}
                inputMode="numeric"
                maxLength={6}
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
            </div>
            <div className="field">
              <label>Device name</label>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <button className="btn primary block" onClick={() => void claim(base, code)} disabled={!base || !code}>
              <Icon name="bolt" /> Pair
            </button>
          </>
        )}
      </div>

      <div className="hero-band">
        <div style={{ fontWeight: 650, marginBottom: 8 }}>After pairing</div>
        <ol className="steps">
          <li>In Safari, tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>.</li>
          <li>Open PC ANYWHERE from the Home Screen — it runs full screen.</li>
          <li>Tap <strong>Connect now</strong> and your desktop appears.</li>
        </ol>
        <div className="notice" style={{ marginTop: 14 }}>
          iOS only allows a person to install a web app. No website can do it silently, and this one does not try.
        </div>
      </div>
    </div>
  )
}

function defaultName(): string {
  const ua = navigator.userAgent
  if (/iPhone/.test(ua)) return 'iPhone'
  if (/iPad/.test(ua)) return 'iPad'
  if (/Android/.test(ua)) return 'Android phone'
  return 'Browser'
}
