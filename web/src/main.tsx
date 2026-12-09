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

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  })
}
