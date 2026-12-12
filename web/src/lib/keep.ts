/**
 * Short lists that stay on this phone: links opened on the PC, clipboard texts, and terminal
 * commands. They live in local storage, so a reload keeps them. Nothing is sent anywhere else,
 * and the newest item is always first.
 */

export function loadList(key: string, limit = 6): string[] {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is string => typeof item === 'string' && item.length > 0).slice(0, limit)
  } catch {
    return []
  }
}

/** Put one value at the front. A value that is already there moves to the front, with no copy. */
export function pushList(key: string, value: string, limit = 6): string[] {
  const text = value.trim()
  if (!text) return loadList(key, limit)
  const next = [text, ...loadList(key, limit).filter((item) => item !== text)].slice(0, limit)
  try {
    localStorage.setItem(key, JSON.stringify(next))
  } catch {
    /* a full storage keeps the old list: nothing else breaks */
  }
  return next
}

/** The name a person knows: the site name without "www.". */
export function siteName(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
