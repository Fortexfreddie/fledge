export function Pip({ size = 132, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 120 120"
      width={size}
      height={size}
      role="img"
      aria-label="Pip, the Fledge mascot"
      className={className}
    >
      <ellipse cx="60" cy="113" rx="26" ry="5" fill="#E3E6DD" />
      <ellipse cx="20" cy="72" rx="10" ry="18" transform="rotate(12 20 72)" fill="#3F9A00" />
      <ellipse cx="100" cy="72" rx="10" ry="18" transform="rotate(-12 100 72)" fill="#3F9A00" />
      <circle cx="60" cy="64" r="42" fill="#58CC02" />
      <ellipse cx="60" cy="82" rx="26" ry="20" fill="#E4F7CF" />
      <path
        d="M50 24c2-10 7-12 10-4 3-8 9-6 10 4"
        fill="none"
        stroke="#3F9A00"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="45" cy="56" r="12" fill="#fff" />
      <circle cx="75" cy="56" r="12" fill="#fff" />
      <circle cx="47" cy="58" r="6" fill="#1B2418" />
      <circle cx="73" cy="58" r="6" fill="#1B2418" />
      <circle cx="49" cy="55.5" r="2" fill="#fff" />
      <circle cx="75" cy="55.5" r="2" fill="#fff" />
      <path d="M53 68h14l-7 10z" fill="#FF9600" stroke="#FF9600" strokeWidth="4" strokeLinejoin="round" />
      <path d="M50 106v6M70 106v6" stroke="#FF9600" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

/** Decorative mascot for panels where the surrounding text carries the meaning. */
export function PipMark({ size = 64, className = '' }: { size?: number; className?: string }) {
  return (
    <span className={`inline-block ${className}`} aria-hidden="true">
      <Pip size={size} />
    </span>
  );
}

export function LogoGlyph({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M5 12.5L19 5l-4.5 14-3.5-5.5z"
        fill="#fff"
        stroke="#fff"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}
