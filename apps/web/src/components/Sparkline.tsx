import type { MarketHistoryPoint } from '../lib/market';
import { seriesChange, sparkline } from '../lib/marketView';

/** A 7-day sparkline. Decorative: the change chip beside it carries the value. */
export function Sparkline({
  points,
  width = 112,
  height = 36,
  className = ''
}: {
  points: MarketHistoryPoint[];
  width?: number;
  height?: number;
  className?: string;
}) {
  const geometry = sparkline(points, width, height);
  if (!geometry) {
    return (
      <span className={`text-caption font-bold text-ink-muted ${className}`} aria-hidden="true">
        No history
      </span>
    );
  }
  const change = seriesChange(points);
  const stroke = change !== null && change < 0 ? 'stroke-loss-line' : 'stroke-gain-line';
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className={className}>
      <path d={geometry.path} fill="none" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className={stroke} />
    </svg>
  );
}
