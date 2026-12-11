import type { MarketHistoryPoint } from '../lib/market';
import { formatAmount, seriesChange } from '../lib/marketView';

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
    gridY: [0.25, 0.5, 0.75].map(fraction => TOP + fraction * (BOTTOM - TOP))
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

/**
 * The main price chart: one line, a soft area, three dashed gridlines and an
 * end dot. It draws in once and never animates on hover.
 */
export function PriceChart({ points, className = '' }: { points: MarketHistoryPoint[]; className?: string }) {
  const draw = points.length >= 2 ? geometry(points) : null;
  if (!draw) {
    return (
      <div className={`flex h-60 items-center justify-center rounded-control bg-surface px-6 text-center text-caption font-bold text-ink-soft ${className}`}>
        Not enough observations in this period. Try a longer range.
      </div>
    );
  }

  const change = seriesChange(points);
  const down = change !== null && change < 0;
  const stroke = down ? 'stroke-loss-line' : 'stroke-gain-line';

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className={`h-60 w-full ${className}`}
      role="img"
      aria-label={summarise(points, change)}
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
  );
}
