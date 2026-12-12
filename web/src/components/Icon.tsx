type Props = { name: IconName; className?: string; filled?: boolean }

export type IconName =
  | 'bolt'
  | 'desktop'
  | 'gamepad'
  | 'folder'
  | 'grid'
  | 'terminal'
  | 'sliders'
  | 'arrow-left'
  | 'arrow-right'
  | 'chevron-right'
  | 'close'
  | 'check'
  | 'plus'
  | 'upload'
  | 'download'
  | 'trash'
  | 'pencil'
  | 'copy'
  | 'search'
  | 'refresh'
  | 'keyboard'
  | 'mouse'
  | 'expand'
  | 'shrink'
  | 'lock'
  | 'power'
  | 'play'
  | 'wifi'
  | 'cpu'
  | 'gpu'
  | 'monitor'
  | 'zip'
  | 'file'
  | 'image'
  | 'video'
  | 'app'
  | 'audio'
  | 'folder-open'
  | 'more'
  | 'shield'
  | 'phone'
  | 'clipboard'
  | 'spin'
  | 'volume'
  | 'volume-off'
  | 'info'
  | 'mic'
  | 'star'

const PATHS: Record<IconName, string> = {
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.2 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8L12 3.5Z',
  mic: 'M12 4a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V7a3 3 0 0 0-3-3ZM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7',
  bolt: 'M13 2 4.5 13.5H11l-1 8.5 8.5-11.5H12l1-8.5Z',
  desktop: 'M3 5.5A2.5 2.5 0 0 1 5.5 3h13A2.5 2.5 0 0 1 21 5.5v8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 13.5v-8ZM8 21h8M12 16v5',
  gamepad: 'M6.5 7h11a4.5 4.5 0 0 1 4.4 5.4l-.7 3.4A2.6 2.6 0 0 1 16.3 17L15 15.5H9L7.7 17a2.6 2.6 0 0 1-4.9-1.2l-.7-3.4A4.5 4.5 0 0 1 6.5 7ZM8 10v2.5M6.8 11.2h2.4M16 10.5h.01M18 12.5h.01',
  folder: 'M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.5h7.5A2.5 2.5 0 0 1 21 10v7.5A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5v-10Z',
  'folder-open': 'M3 8V6.5A2.5 2.5 0 0 1 5.5 4H9l2 2.5h6.5A2.5 2.5 0 0 1 20 9v1M3.2 10.5h18l-1.6 7A2.5 2.5 0 0 1 17.1 19H5.6a2.5 2.5 0 0 1-2.4-1.6L3.2 10.5Z',
  grid: 'M4 4h6v6H4V4Zm10 0h6v6h-6V4ZM4 14h6v6H4v-6Zm10 0h6v6h-6v-6Z',
  terminal: 'M4 5.5h16v13H4v-13Zm3 4 2.5 2.5L7 14.5m5 0h4',
  sliders: 'M5 7h14M5 12h14M5 17h14M9 4.8v4.4M15 9.8v4.4M7 14.8v4.4',
  'arrow-left': 'M15 6l-6 6 6 6',
  'arrow-right': 'M9 6l6 6-6 6',
  'chevron-right': 'M9 5l7 7-7 7',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'M5 13l4 4L19 7',
  plus: 'M12 5v14M5 12h14',
  upload: 'M12 20V6m0 0-5 5m5-5 5 5M4 4h16',
  download: 'M12 4v14m0 0 5-5m-5 5-5-5M4 20h16',
  trash: 'M4 7h16M9 7V4.5h6V7m-8 0 1 13h8l1-13M10 11v5M14 11v5',
  pencil: 'M4 20l1-4.5L16.5 4a2 2 0 0 1 3 0l.5.5a2 2 0 0 1 0 3L8.5 19 4 20Z',
  copy: 'M9 9h10v11H9V9Zm-3 6H4V4h11v2',
  search: 'M15.5 15.5 21 21M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z',
  refresh: 'M20 12a8 8 0 1 1-2.6-5.9M20 4v4h-4',
  keyboard: 'M3 8.5h18v8H3v-8Zm3 2.5h.01M9.5 11h.01M13 11h.01M16.5 11h.01M8 14h8',
  mouse: 'M12 3a6 6 0 0 1 6 6v6a6 6 0 0 1-12 0V9a6 6 0 0 1 6-6Zm0 3v4',
  expand: 'M4 9V4h5M20 15v5h-5M20 9V4h-5M4 15v5h5',
  shrink: 'M9 4v5H4M15 20v-5h5M15 4v5h5M9 20v-5H4',
  lock: 'M6 11h12v9H6v-9Zm3 0V7.5a3 3 0 0 1 6 0V11',
  power: 'M12 3v9M7.5 6.5a7 7 0 1 0 9 0',
  play: 'M8 5.5v13l11-6.5-11-6.5Z',
  wifi: 'M3 8.5a14 14 0 0 1 18 0M6 12a10 10 0 0 1 12 0M9.5 15.5a5 5 0 0 1 5 0M12 19h.01',
  cpu: 'M7 7h10v10H7V7Zm3 3h4v4h-4v-4ZM4 9h3M4 15h3M17 9h3M17 15h3M9 4v3M15 4v3M9 17v3M15 17v3',
  gpu: 'M3 7h18v10H3V7Zm3 3v4h4v-4H6Zm7 0h6M10 20h4',
  monitor: 'M3 5h18v11H3V5Zm5 15h8M12 16v4',
  zip: 'M6 3h8l4 4v14H6V3Zm8 0v4h4M10 4v2M12 4v2M10 7v2M12 7v2M10 10v2M12 10v2',
  file: 'M6 3h8l4 4v14H6V3Zm8 0v4h4',
  image: 'M4 5h16v14H4V5Zm0 10 4.5-4.5L13 15l3-3 4 4M9 9h.01',
  video: 'M3 6h12v12H3V6Zm12 4 6-3.5v11L15 14',
  app: 'M4 4h7v7H4V4Zm9 0h7v7h-7V4ZM4 13h7v7H4v-7Zm9 0h7v7h-7v-7Z',
  audio: 'M9 18V6l10-2v12M9 18a3 3 0 1 1-3-3h3M19 16a3 3 0 1 1-3-3h3',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
  shield: 'M12 3l8 3v6c0 4.2-3.2 7.6-8 9-4.8-1.4-8-4.8-8-9V6l8-3Z',
  phone: 'M8 3h8v18H8V3Zm3 15h2',
  clipboard: 'M9 4h6v3H9V4ZM7 6H5v15h14V6h-2M9 12h6M9 16h4',
  spin: 'M12 3a9 9 0 1 0 9 9',
  volume: 'M4 10v4h3l4 4V6L7 10H4Zm11-2a5 5 0 0 1 0 8m2.5-11a9 9 0 0 1 0 14',
  'volume-off': 'M4 10v4h3l4 4V6L7 10H4Zm11 0 5 5m0-5-5 5',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 5h.01M11 12h1v5h1',
}

export function Icon({ name, className }: Props) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  )
}

export function Logo({ size = 40 }: { size?: number }) {
  return (
    <div className="logo-mark" style={size === 40 ? undefined : { width: size, height: size, borderRadius: size * 0.32 }}>
      <svg viewBox="0 0 24 24" fill="none" style={{ width: size * 0.6, height: size * 0.6 }} aria-hidden="true">
        <defs>
          <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#04121f" stopOpacity="0.95" />
            <stop offset="1" stopColor="#04121f" stopOpacity="0.7" />
          </linearGradient>
        </defs>
        <rect x="2.4" y="4.2" width="19.2" height="12.6" rx="3.2" fill="url(#lg)" />
        <path d="M7 10.2h6.4" stroke="#bff0ff" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M7 13.4h3.6" stroke="#8fd4ff" strokeWidth="1.8" strokeLinecap="round" opacity="0.8" />
        <circle cx="17" cy="11.2" r="2.1" stroke="#d9f0ff" strokeWidth="1.6" />
        <path d="M9.5 20.4h5" stroke="#04121f" strokeWidth="1.9" strokeLinecap="round" opacity="0.85" />
      </svg>
    </div>
  )
}
