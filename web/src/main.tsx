import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'

const root = createRoot(document.getElementById('root') as HTMLElement)
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

// Keep the canonical link and og:url correct for each route served by this single page.
const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
if (canonical) canonical.href = `https://pcanywhere.vercel.app${location.pathname.replace(/\/+$/, '') || '/'}`
const ogUrl = document.querySelector<HTMLMetaElement>('meta[property="og:url"]')
if (ogUrl) ogUrl.content = canonical?.href ?? location.href

// The worker holds the shell, so the home screen opens at once and says "The PC is offline" when
// the phone has no network. localhost counts as a secure place for it, not only https.
const securePlace = location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname)
if ('serviceWorker' in navigator && securePlace) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  })
}
