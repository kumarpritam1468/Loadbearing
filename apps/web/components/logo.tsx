/** Three boxes in a row with traffic between them; the last one is hot. */
export function LogoMark({ className = 'size-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect
        x="0.75"
        y="0.75"
        width="30.5"
        height="30.5"
        rx="9"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.3"
      />
      <path d="M9 16h14" stroke="#4cc9f0" strokeWidth="1.5" strokeDasharray="2 2.5" />
      <rect x="5.5" y="12.5" width="7" height="7" rx="2" fill="currentColor" />
      <rect x="12.5" y="12.5" width="7" height="7" rx="2" fill="currentColor" fillOpacity="0.7" />
      <rect x="19.5" y="12.5" width="7" height="7" rx="2" fill="#ff6b3d" />
    </svg>
  );
}
