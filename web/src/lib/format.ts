export function bytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const index = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)))
  return `${(value / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`
}

export function relativeTime(timestamp: number): string {
  if (!timestamp) return 'never'
  const seconds = Math.round((Date.now() - timestamp) / 1000)
  if (seconds < 60) return 'just now'
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`
  if (seconds < 86400) return `${Math.round(seconds / 3600)} h ago`
  return `${Math.round(seconds / 86400)} d ago`
}

export function clock(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  if (h > 0) return `${h}h ${m}m`
  return `${m}m`
}

export function fileIcon(entry: { dir: boolean; ext: string }): string {
  if (entry.dir) return 'folder'
  if (['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.svg'].includes(entry.ext)) return 'image'
  if (['.mp4', '.mkv', '.mov', '.avi', '.webm'].includes(entry.ext)) return 'video'
  if (['.zip', '.7z', '.rar'].includes(entry.ext)) return 'archive'
  if (['.exe', '.msi', '.bat', '.cmd', '.ps1'].includes(entry.ext)) return 'app'
  if (['.txt', '.md', '.json', '.log', '.ini', '.yml', '.yaml'].includes(entry.ext)) return 'text'
  if (['.mp3', '.wav', '.flac', '.ogg'].includes(entry.ext)) return 'audio'
  return 'file'
}

export function quality(tier: number): { label: string; tone: 'ok' | 'warn' | 'bad' | 'idle' } {
  if (tier >= 85) return { label: 'Excellent', tone: 'ok' }
  if (tier >= 60) return { label: 'Good', tone: 'ok' }
  if (tier >= 35) return { label: 'Fair', tone: 'warn' }
  if (tier > 0) return { label: 'Poor', tone: 'bad' }
  return { label: 'Idle', tone: 'idle' }
}
