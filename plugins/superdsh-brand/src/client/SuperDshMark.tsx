import { useId } from 'react'

export function SuperDshMark({ size = 24 }: { readonly size?: number }) {
  const gradient = useId()
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 32 32">
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#2563EB" />
          <stop offset="0.54" stopColor="#4F46E5" />
          <stop offset="1" stopColor="#06B6D4" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="28" height="28" rx="8" fill={`url(#${gradient})`} />
      <rect x="2.5" y="2.5" width="27" height="27" rx="7.5" fill="none" stroke="white" strokeOpacity="0.22" />
      <path fill="white" d="M20 7H12L7 16L18 18L16 21H10L8 25H19L25 15L14 13L15.5 11H18Z" />
      <circle cx="23" cy="9" r="2.1" fill="#7DD3FC" />
    </svg>
  )
}

export function SuperDshWordmark() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-start', height: 40, gap: 2 }}>
      <span style={{ fontSize: 15, fontWeight: 700, lineHeight: '17px', letterSpacing: '-0.02em', color: 'var(--dsw-text-primary, inherit)' }}>SuperDSH</span>
      <span style={{ fontSize: 9, fontWeight: 700, lineHeight: '13px', letterSpacing: '0.08em', padding: '1px 6px', borderRadius: 999, background: 'var(--dsh-mode-accent, #3b82f6)', color: 'white' }}>UNCENSORED</span>
    </div>
  )
}
