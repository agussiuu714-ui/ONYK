import { useId } from 'react'

interface LogoProps {
  size?: number
  className?: string
}

export function Logo({ size = 28, className }: LogoProps) {
  const rawId = useId()
  const gradientId = `onyk-logo-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`

  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={gradientId} x1="8" y1="8" x2="42" y2="42" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--accent)" />
          <stop offset="1" stopColor="var(--blue)" />
        </linearGradient>
      </defs>

      <circle cx="24" cy="24" r="20.5" stroke="var(--accent)" strokeOpacity="0.28" strokeWidth="1" />
      <circle
        cx="24"
        cy="24"
        r="16"
        stroke={`url(#${gradientId})`}
        strokeWidth="1.4"
        strokeDasharray="2 7"
        strokeLinecap="round"
        opacity="0.8"
      />
      <path
        d="M24 3.5a20.5 20.5 0 0 1 20.5 20.5"
        stroke={`url(#${gradientId})`}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M24 44.5A20.5 20.5 0 0 1 3.5 24"
        stroke="var(--accent)"
        strokeOpacity="0.35"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path d="M24 3.5v7M24 37.5v7M3.5 24h7M37.5 24h7" stroke="var(--accent)" strokeOpacity="0.6" />
      <circle cx="24" cy="24" r="7.5" stroke="var(--accent)" strokeOpacity="0.55" strokeWidth="1" />
      <circle cx="24" cy="24" r="3" fill="var(--accent)" />
      <circle cx="24" cy="24" r="3" fill="var(--accent)" opacity="0.45" filter="blur(4px)" />
    </svg>
  )
}
