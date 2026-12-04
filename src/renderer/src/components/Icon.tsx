import type { ReactNode } from 'react'

export type IconName =
  | 'core'
  | 'chat'
  | 'providers'
  | 'voice'
  | 'operator'
  | 'memory'
  | 'automation'
  | 'web'
  | 'settings'
  | 'minimize'
  | 'maximize'
  | 'restore'
  | 'close'
  | 'fullscreen'
  | 'folder'
  | 'copy'
  | 'refresh'
  | 'check'
  | 'arrow'
  | 'shield'
  | 'pulse'
  | 'clock'
  | 'chevron'
  | 'spark'
  | 'terminal'
  | 'map'
  | 'power'
  | 'alert'
  | 'info'
  | 'send'
  | 'stop'
  | 'plus'
  | 'trash'
  | 'lock'
  | 'key'

interface IconProps {
  name: IconName
  size?: number
  className?: string
}

export function Icon({ name, size = 18, className }: IconProps): ReactNode {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths(name)}
    </svg>
  )
}

function paths(name: IconName): ReactNode {
  switch (name) {
    case 'core':
      return (
        <>
          <circle cx="12" cy="12" r="8" opacity="0.55" />
          <circle cx="12" cy="12" r="3.2" />
          <path d="M12 2v3M12 19v3M2 12h3M19 12h3" opacity="0.7" />
        </>
      )
    case 'chat':
      return (
        <>
          <path d="M4 5.5h16v10.8H8.4L4 20V5.5Z" />
          <path d="M8 10h8M8 13h5" opacity="0.65" />
        </>
      )
    case 'providers':
      return (
        <>
          <circle cx="5.5" cy="12" r="2.1" />
          <circle cx="18.5" cy="6" r="2.1" />
          <circle cx="18.5" cy="18" r="2.1" />
          <path d="M7.4 11.1 16.6 6.9M7.4 12.9 16.6 17.1" opacity="0.65" />
        </>
      )
    case 'voice':
      return (
        <>
          <path d="M3.5 10.5v3M7.5 7.5v9M11.5 4.5v15M15.5 8v8M19.5 10.5v3" />
        </>
      )
    case 'operator':
      return (
        <>
          <rect x="3" y="4.5" width="18" height="15" rx="1.6" />
          <path d="m7 9.5 3 2.5-3 2.5M13 15h4" />
        </>
      )
    case 'memory':
      return (
        <>
          <ellipse cx="12" cy="6" rx="7" ry="2.7" />
          <path d="M5 6v6c0 1.5 3.1 2.7 7 2.7s7-1.2 7-2.7V6" />
          <path d="M5 12v6c0 1.5 3.1 2.7 7 2.7s7-1.2 7-2.7v-6" opacity="0.65" />
        </>
      )
    case 'automation':
      return (
        <>
          <circle cx="12" cy="12" r="8" />
          <path d="M12 7.5V12l3 1.8" />
          <path d="M12 4v1M20 12h-1M12 20v-1M4 12h1" opacity="0.55" />
        </>
      )
    case 'web':
      return (
        <>
          <circle cx="12" cy="12" r="8" />
          <ellipse cx="12" cy="12" rx="3.5" ry="8" opacity="0.7" />
          <path d="M4.4 9h15.2M4.4 15h15.2" opacity="0.7" />
        </>
      )
    case 'settings':
      return (
        <>
          <path d="M4 7h16M4 12h16M4 17h16" opacity="0.72" />
          <circle cx="9" cy="7" r="2" fill="var(--bg-1)" />
          <circle cx="15" cy="12" r="2" fill="var(--bg-1)" />
          <circle cx="8" cy="17" r="2" fill="var(--bg-1)" />
        </>
      )
    case 'minimize':
      return <path d="M5 12h14" />
    case 'maximize':
      return <rect x="5" y="5" width="14" height="14" rx="1" />
    case 'restore':
      return (
        <>
          <rect x="8" y="8" width="11" height="11" rx="1" />
          <path d="M5 15V5h10" opacity="0.7" />
        </>
      )
    case 'close':
      return <path d="M6 6l12 12M18 6 6 18" />
    case 'fullscreen':
      return (
        <>
          <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
        </>
      )
    case 'folder':
      return <path d="M3 6h6l2 2h10v11H3V6Z" />
    case 'copy':
      return (
        <>
          <rect x="9" y="9" width="11" height="11" rx="1.6" />
          <path d="M5.5 15H4V4h11v1.5" opacity="0.7" />
        </>
      )
    case 'refresh':
      return (
        <>
          <path d="M20 12a8 8 0 1 1-2.3-5.7" />
          <path d="M20 4v5h-5" />
        </>
      )
    case 'check':
      return <path d="m4 12 5 5L20 6" />
    case 'arrow':
      return (
        <>
          <path d="M5 12h14M13 6l6 6-6 6" />
        </>
      )
    case 'shield':
      return (
        <>
          <path d="m12 3 7 3v5.8c0 4.4-3 7.5-7 9.2-4-1.7-7-4.8-7-9.2V6l7-3Z" />
          <path d="m9 12 2 2 4-4" opacity="0.8" />
        </>
      )
    case 'pulse':
      return <path d="M3 12h4l2-5 4 10 2-5h6" />
    case 'clock':
      return (
        <>
          <circle cx="12" cy="12" r="8" />
          <path d="M12 7.5V12l3 1.8" />
        </>
      )
    case 'chevron':
      return <path d="m9 6 6 6-6 6" />
    case 'spark':
      return <path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z" />
    case 'terminal':
      return (
        <>
          <rect x="4" y="5" width="16" height="14" rx="1.5" />
          <path d="m8 10 3 3-3 3M14 16h3" />
        </>
      )
    case 'map':
      return (
        <>
          <path d="m4 6 5-2 6 2 5-2v14l-5 2-6-2-5 2V6Z" />
          <path d="M9 4v14M15 6v14" opacity="0.65" />
        </>
      )
    case 'power':
      return (
        <>
          <path d="M12 3v8" />
          <path d="M6.6 6.6a8 8 0 1 0 10.8 0" />
        </>
      )
    case 'alert':
      return (
        <>
          <path d="M12 3.5 21 20H3L12 3.5Z" />
          <path d="M12 9.5v5M12 17.2v.1" />
        </>
      )
    case 'info':
      return (
        <>
          <circle cx="12" cy="12" r="8" />
          <path d="M12 11v5M12 8.2v.1" />
        </>
      )
    case 'send':
      return (
        <>
          <path d="m4 12 16-7-7 16-2.4-6.6L4 12Z" />
          <path d="m10.6 14.4 3.4-3.4" opacity="0.7" />
        </>
      )
    case 'stop':
      return <rect x="6" y="6" width="12" height="12" rx="1.6" />
    case 'plus':
      return <path d="M12 5v14M5 12h14" />
    case 'trash':
      return (
        <>
          <path d="M4 7h16M9 7V4.5h6V7M6 7l1 13h10l1-13" />
          <path d="M10 11v5M14 11v5" opacity="0.65" />
        </>
      )
    case 'lock':
      return (
        <>
          <rect x="5" y="10.5" width="14" height="9.5" rx="1.8" />
          <path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5" />
        </>
      )
    case 'key':
      return (
        <>
          <circle cx="8" cy="12" r="3.5" />
          <path d="M11.5 12H21M17 12v3M20 12v2" />
        </>
      )
  }
}
