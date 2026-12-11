import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { MarketHistoryPoint } from '../lib/market';
import { formatAmount, formatPercent, seriesChange } from '../lib/marketView';

const WIDTH = 800;
const HEIGHT = 300;
const TOP = 48;
const BOTTOM = HEIGHT - 10;
const LEFT = 12;
const RIGHT = WIDTH - 12;

interface Segment {
  line: string;
  area: string;
}

interface Geometry {
  segments: Segment[];
  lastX: number;
  lastY: number;
  gridY: number[];
  upper: number;
  lower: number;
  span: number;
  startIndex: number;
}

/**
 * Sampled prices split at gaps larger than 1.8x the usual cadence, so empty
 * intervals are never bridged by a line.
 */
function geometry(points: MarketHistoryPoint[]): Geometry | null {
  const values = points.map(point => Number(point.price)).filter(value => Number.isFinite(value));
  const last = points.at(-1);
  if (values.length < 2 || !last) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = Math.max((max - min) * 0.12, max * 0.005);
  const lower = Math.max(0, min - pad);
  const upper = max + pad;
  const span = upper - lower || 1;
  const start = Date.parse(points[0]?.at ?? '');
  const end = Date.parse(last.at);
  const x = (at: string) => LEFT + (end === start ? 0 : (Date.parse(at) - start) / (end - start)) * (RIGHT - LEFT);
  const y = (value: number) => TOP + ((upper - value) / span) * (BOTTOM - TOP);

  const deltas = points
    .slice(1)
    .map((point, index) => Date.parse(point.at) - Date.parse(points[index]?.at ?? point.at))
    .sort((a, b) => a - b);
  const cadence = deltas[Math.floor(deltas.length / 2)] ?? 0;

  const segments: Segment[] = [];
  let run: { x: number; y: number }[] = [];
  const flush = () => {
    if (run.length >= 2) {
      const first = run[0]!;
      const tail = run.at(-1)!;
      const line = run.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');
      const area = `M${first.x.toFixed(1)} ${BOTTOM} ${line.replace(/^M/, 'L')} L${tail.x.toFixed(1)} ${BOTTOM} Z`;
      segments.push({ line, area });
    }
    run = [];
  };
  points.forEach((point, index) => {
    const previous = points[index - 1];
    if (previous && cadence > 0 && Date.parse(point.at) - Date.parse(previous.at) > cadence * 1.8) flush();
    run.push({ x: x(point.at), y: y(Number(point.price)) });
  });
  flush();
  if (!segments.length) return null;

  return {
    segments,
    lastX: x(last.at),
    lastY: y(Number(last.price)),
    gridY: [0.25, 0.5, 0.75].map(fraction => TOP + fraction * (BOTTOM - TOP)),
    upper,
    lower,
    span,
    startIndex: 0
  };
}

function summarise(points: MarketHistoryPoint[], change: number | null) {
  const values = points.map(point => Number(point.price)).filter(value => Number.isFinite(value));
  if (!values.length) return 'Price history is unavailable.';
  const high = Math.max(...values);
  const low = Math.min(...values);
  const direction =
    change === null
      ? 'with no measurable change'
      : change > 0
        ? `up ${Math.abs(change).toFixed(1)}%`
        : change < 0
          ? `down ${Math.abs(change).toFixed(1)}%`
          : 'flat';
  return `Price chart ${direction} over this period. ${points.length} observations, from ${formatAmount(Number(points[0]?.price ?? 0))} to ${formatAmount(
    Number(points.at(-1)?.price ?? 0)
  )}. Highest ${formatAmount(high)}, lowest ${formatAmount(low)}. Exact values are in the table below.`;
}

function formatTime(at: string) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).format(new Date(at));
}

function formatTimeShort(at: string) {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(new Date(at));
}

/**
 * The main price chart: one line, a soft area, three dashed gridlines and an
 * end dot, with HTML axis overlays (SVG text would stretch under
 * preserveAspectRatio="none"), pointer/keyboard scrubbing, and an optional
 * numbered reading guide. It draws in once and never animates on hover
 * beyond the scrub affordances.
 */
export function PriceChart({
  points,
  className = '',
  guide = false
}: {
  points: MarketHistoryPoint[];
  className?: string;
  guide?: boolean;
}) {
  const [scrub, setScrub] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);
  const instructionsId = useId();
  const scrubbedRef = useRef(false);

  const draw = points.length >= 2 ? geometry(points) : null;

  // Debounced polite announcement for keyboard/pointer scrubbing.
  useEffect(() => {
    if (scrub === null) {
      setAnnouncement('');
      return;
    }
    const point = points[scrub];
    if (!point) return;
    const timer = window.setTimeout(() => {
      setAnnouncement(`${formatTime(point.at)}: ${formatAmount(Number(point.price))}`);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [scrub, points]);

  if (!draw || !points.length) {
    return (
      <div className={`flex h-60 items-center justify-center rounded-control bg-surface px-6 text-center text-caption font-bold text-ink-soft ${className}`}>
        Not enough observations in this period. Try a longer range.
      </div>
    );
  }

  const change = seriesChange(points);
  const down = change !== null && change < 0;
  const stroke = down ? 'stroke-loss-line' : 'stroke-gain-line';
  const first = points[0]!;
  const topGridPrice = draw.upper - 0.25 * draw.span;
  const bottomGridPrice = draw.upper - 0.75 * draw.span;
  const topGridPct = ((TOP + 0.25 * (BOTTOM - TOP)) / HEIGHT) * 100;
  const bottomGridPct = ((TOP + 0.75 * (BOTTOM - TOP)) / HEIGHT) * 100;
  const hasGaps = draw.segments.length > 1;

  const scrubPoint = scrub !== null ? points[scrub] : undefined;
  const scrubPctFromStart = scrubPoint && Number(first.price) !== 0
    ? ((Number(scrubPoint.price) - Number(first.price)) / Number(first.price)) * 100
    : null;
  const scrubXPct = scrubPoint
    ? (LEFT + ((Date.parse(scrubPoint.at) - Date.parse(first.at)) / Math.max(1, Date.parse(points.at(-1)!.at) - Date.parse(first.at))) * (RIGHT - LEFT)) / WIDTH * 100
    : 50;
  const scrubYPct = scrubPoint
    ? (((TOP + ((draw.upper - Number(scrubPoint.price)) / draw.span) * (BOTTOM - TOP)) / HEIGHT) * 100)
    : 50;

  const nearestIndex = (clientX: number) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return null;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const targetMs = Date.parse(first.at) + ratio * (Date.parse(points.at(-1)!.at) - Date.parse(first.at));
    let best = 0;
    let bestDelta = Infinity;
    points.forEach((point, index) => {
      const delta = Math.abs(Date.parse(point.at) - targetMs);
      if (delta < bestDelta) {
        bestDelta = delta;
        best = index;
      }
    });
    return best;
  };

  const setScrubIndex = (index: number | null) => {
    setScrub(index);
    if (index !== null && !scrubbedRef.current) {
      scrubbedRef.current = true;
      window.dispatchEvent(new CustomEvent('chart-scrubbed'));
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const current = scrub ?? points.length - 1;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      setScrubIndex(Math.min(points.length - 1, current + (event.shiftKey ? 10 : 1)));
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setScrubIndex(Math.max(0, current - (event.shiftKey ? 10 : 1)));
    } else if (event.key === 'Home') {
      event.preventDefault();
      setScrubIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setScrubIndex(points.length - 1);
    } else if (event.key === 'Escape') {
      setScrubIndex(null);
    }
  };

  const guideBadge =
    'grid size-6 place-items-center rounded-full bg-learn text-caption font-extrabold text-learn-ink shadow-lip-learn';

  return (
    <div className={className}>
      <div
        ref={wrapRef}
        tabIndex={0}
        role="img"
        aria-label={summarise(points, change)}
        aria-describedby={instructionsId}
        className="relative rounded-control"
        style={{ touchAction: 'pan-y' }}
        onKeyDown={onKeyDown}
        onPointerMove={event => {
          if (event.pointerType === 'touch' && event.buttons === 0) return;
          const index = nearestIndex(event.clientX);
          if (index !== null) setScrubIndex(index);
        }}
        onPointerDown={event => {
          const index = nearestIndex(event.clientX);
          if (index !== null) setScrubIndex(index);
        }}
        onPointerLeave={event => {
          if (event.buttons === 0) setScrubIndex(null);
        }}
      >
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="h-60 w-full"
          aria-hidden="true"
          preserveAspectRatio="none"
        >
          {draw.segments.map((segment, index) => (
            <path key={`area-${index}`} d={segment.area} className={down ? 'fill-loss-tint' : 'fill-brand-tint'} />
          ))}
          {draw.gridY.map((y, index) => (
            <line
              key={index}
              x1={LEFT}
              x2={RIGHT}
              y1={y}
              y2={y}
              className="stroke-line"
              strokeWidth={2}
              strokeDasharray="6 10"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {draw.segments.map((segment, index) => (
            <path
              key={`line-${index}`}
              d={segment.line}
              fill="none"
              strokeWidth={4}
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`${stroke} chart-draw`}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <circle cx={draw.lastX} cy={draw.lastY} r={5} className={`${down ? 'fill-loss-line' : 'fill-gain-line'} stroke-white`} strokeWidth={3.5} vectorEffect="non-scaling-stroke" />
        </svg>

        {/* Y axis labels at the top and bottom gridlines (HTML, undistorted) */}
        <span
          className="num pointer-events-none absolute left-2 text-eyebrow text-ink-soft"
          style={{ top: `${topGridPct}%`, transform: 'translateY(-140%)', letterSpacing: 'normal', textTransform: 'none' }}
          aria-hidden="true"
        >
          {formatAmount(topGridPrice)}
        </span>
        <span
          className="num pointer-events-none absolute left-2 text-eyebrow text-ink-soft"
          style={{ top: `${bottomGridPct}%`, transform: 'translateY(40%)', letterSpacing: 'normal', textTransform: 'none' }}
          aria-hidden="true"
        >
          {formatAmount(bottomGridPrice)}
        </span>
        {/* X axis labels: first and last observation (UTC, like the price table) */}
        <span className="num pointer-events-none absolute bottom-0 left-2 text-eyebrow text-ink-soft" style={{ letterSpacing: 'normal', textTransform: 'none' }} aria-hidden="true">
          {formatTimeShort(first.at)} UTC
        </span>
        <span className="num pointer-events-none absolute bottom-0 right-2 text-eyebrow text-ink-soft" style={{ letterSpacing: 'normal', textTransform: 'none' }} aria-hidden="true">
          {formatTimeShort(points.at(-1)!.at)} UTC
        </span>

        {scrubPoint && (
          <>
            <span className="pointer-events-none absolute inset-y-0 w-0 border-l-2 border-dashed border-learn" style={{ left: `${scrubXPct}%` }} aria-hidden="true" />
            <span
              className={`pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white ${down ? 'bg-loss-line' : 'bg-gain-line'}`}
              style={{ left: `${scrubXPct}%`, top: `${scrubYPct}%` }}
              aria-hidden="true"
            />
            <span
              className="card pointer-events-none absolute top-2 z-10 block w-48 px-3 py-2"
              style={{ left: `clamp(104px, ${scrubXPct}%, calc(100% - 104px))`, transform: 'translateX(-50%)' }}
              aria-hidden="true"
            >
              <span className="num block text-num-table">{formatAmount(Number(scrubPoint.price))}</span>
              <span className="block text-caption font-bold text-ink-soft">{formatTime(scrubPoint.at)} UTC</span>
              {scrubPctFromStart !== null && (
                <span className={`block text-caption font-extrabold ${scrubPctFromStart < 0 ? 'text-loss' : 'text-gain'}`}>
                  {scrubPctFromStart >= 0 ? '▲' : '▼'} {formatPercent(scrubPctFromStart)} since start of range
                </span>
              )}
            </span>
          </>
        )}

        {guide && (
          <>
            <span className={`${guideBadge} absolute left-[30%] top-[38%] -translate-x-1/2 -translate-y-1/2`} aria-hidden="true">1</span>
            <span className={`${guideBadge} absolute right-[18%] -translate-y-1/2`} style={{ top: `${topGridPct}%` }} aria-hidden="true">2</span>
            <span className={`${guideBadge} absolute -translate-x-1/2 -translate-y-1/2`} style={{ left: `${(draw.lastX / WIDTH) * 100}%`, top: `${(draw.lastY / HEIGHT) * 100}%` }} aria-hidden="true">3</span>
          </>
        )}
      </div>
      <p id={instructionsId} className="sr-only">
        Interactive chart. Use the left and right arrow keys to move between observations, Shift with the arrows to move ten at a time, Home and End for the first and last
        observation, and Escape to clear. Exact values are in the price data table below.
      </p>
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      {guide && (
        <ol className="mt-2 space-y-1 rounded-control border-2 border-line bg-surface px-4 py-3 text-caption font-bold text-ink-soft">
          <li><strong className="text-ink">1 · The line</strong> is the price over time, left to right.</li>
          <li><strong className="text-ink">2 · The dashed lines</strong> are reference levels — prices to compare against, not predictions.</li>
          <li><strong className="text-ink">3 · The dot</strong> is the latest price in this range.</li>
          <li>Green means higher than at the start of the range; red means lower. {hasGaps ? 'A break in the line means some prices are missing — the gap is shown, not filled in.' : ''}</li>
        </ol>
      )}
    </div>
  );
}
