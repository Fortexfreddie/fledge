import type { CSSProperties } from 'react';

export type PipMood = 'idle' | 'happy' | 'curious' | 'thinking' | 'sleepy' | 'explain';

export interface PipLook {
  /** Offset in SVG units, clamped to ±3 by the component. */
  x: number;
  y: number;
}

const clampLook = (value: number) => Math.max(-3, Math.min(3, value));

/**
 * Pip, the Fledge mascot. Same art as before, now with named parts and
 * moods driven by `data-mood` + CSS (see app.css). Parts:
 * shadow, wings, body, belly, crest, eyes, pupils, lids (new), beak, feet.
 * Pupils follow --pip-px/--pip-py CSS variables (set by PipProvider's
 * pointer listener, or by the `lookAt` prop / mood rules).
 */
export function Pip({
  size = 132,
  className = '',
  mood = 'idle',
  lookAt
}: {
  size?: number;
  className?: string;
  mood?: PipMood;
  lookAt?: PipLook | null;
}) {
  const style = lookAt
    ? ({ '--pip-px': `${clampLook(lookAt.x)}px`, '--pip-py': `${clampLook(lookAt.y)}px` } as CSSProperties)
    : undefined;
  return (
    <svg
      viewBox="0 0 120 120"
      width={size}
      height={size}
      role="img"
      aria-label="Pip, the Fledge mascot"
      className={`pip-svg ${className}`}
      data-mood={mood}
      style={style}
    >
      <ellipse className="pip-shadow" cx="60" cy="113" rx="26" ry="5" fill="#E3E6DD" />
      <g className="pip-body-group">
        <g className="pip-wing pip-wing-l"><ellipse cx="20" cy="72" rx="10" ry="18" transform="rotate(12 20 72)" fill="#3F9A00" /></g>
        <g className="pip-wing pip-wing-r"><ellipse cx="100" cy="72" rx="10" ry="18" transform="rotate(-12 100 72)" fill="#3F9A00" /></g>
        <circle className="pip-body" cx="60" cy="64" r="42" fill="#58CC02" />
        <ellipse className="pip-belly" cx="60" cy="82" rx="26" ry="20" fill="#E4F7CF" />
        <path
          className="pip-crest"
          d="M50 24c2-10 7-12 10-4 3-8 9-6 10 4"
          fill="none"
          stroke="#3F9A00"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle className="pip-eye pip-eye-l" cx="45" cy="56" r="12" fill="#fff" />
        <circle className="pip-eye pip-eye-r" cx="75" cy="56" r="12" fill="#fff" />
        <g className="pip-pupil pip-pupil-l">
          <circle cx="47" cy="58" r="6" fill="#1B2418" />
          <circle cx="49" cy="55.5" r="2" fill="#fff" />
        </g>
        <g className="pip-pupil pip-pupil-r">
          <circle cx="73" cy="58" r="6" fill="#1B2418" />
          <circle cx="75" cy="55.5" r="2" fill="#fff" />
        </g>
        <circle className="pip-lid pip-lid-l" cx="45" cy="56" r="12" fill="#58CC02" />
        <circle className="pip-lid pip-lid-r" cx="75" cy="56" r="12" fill="#58CC02" />
        <path className="pip-beak" d="M53 68h14l-7 10z" fill="#FF9600" stroke="#FF9600" strokeWidth="4" strokeLinejoin="round" />
        <path className="pip-feet" d="M50 106v6M70 106v6" stroke="#FF9600" strokeWidth="4" strokeLinecap="round" />
      </g>
    </svg>
  );
}

/** Decorative mascot for panels where the surrounding text carries the meaning. */
export function PipMark({ size = 64, className = '', mood = 'idle' }: { size?: number; className?: string; mood?: PipMood }) {
  return (
    <span className={`inline-block ${className}`} aria-hidden="true">
      <Pip size={size} mood={mood} />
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
