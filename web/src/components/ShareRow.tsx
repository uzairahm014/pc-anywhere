import { useState } from 'react'
import { Icon } from './Icon'

const SITE = 'https://pcanywhere.vercel.app'
const TEXT = 'PC ANYWHERE: stream your own Windows PC to your phone, free and self-hosted.'

/** Real share links. Each one opens the service's own submit page with this site pre-filled. */
export function ShareRow() {
  const [copied, setCopied] = useState(false)
  const url = encodeURIComponent(SITE)
  const text = encodeURIComponent(TEXT)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(SITE)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="share-row">
      <a
        className="btn sm"
        href={`https://twitter.com/intent/tweet?text=${text}&url=${url}`}
        target="_blank"
        rel="noreferrer noopener"
      >
        Share on X
      </a>
      <a
        className="btn sm"
        href={`https://www.reddit.com/submit?url=${url}&title=${text}`}
        target="_blank"
        rel="noreferrer noopener"
      >
        Reddit
      </a>
      <a
        className="btn sm"
        href={`https://news.ycombinator.com/submitlink?u=${url}&t=${text}`}
        target="_blank"
        rel="noreferrer noopener"
      >
        Hacker News
      </a>
      <a
        className="btn sm"
        href="https://github.com/uzairahm014/pc-anywhere"
        target="_blank"
        rel="noreferrer noopener"
      >
        <Icon name="star" /> Star on GitHub
      </a>
      <button className="btn sm ghost" onClick={() => void copy()}>
        {copied ? 'Link copied' : 'Copy link'}
      </button>
    </div>
  )
}
