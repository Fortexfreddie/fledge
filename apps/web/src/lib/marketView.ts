import type { MarketHistoryPoint } from './market.ts';
import { formatMarketUsd } from './market.ts';
import { historyGeometry, intervalBreak } from './chart.ts';
import { observedChange, scaledPrice } from './marketNumbers.ts';

export const formatPriceString = formatMarketUsd;
export function intervalName(seconds: number) {
  if (seconds < 3600) return `${seconds / 60} min`;
  if (seconds < 86400) return `${seconds / 3600}h`;
  return seconds === 86400 ? '1 day' : `${seconds / 86400} days`;
}

export function seriesChange(points: MarketHistoryPoint[]) {
  return points.length < 2 ? null : observedChange(points[0]!.price, points.at(-1)!.price);
}

export function observedRange(points: MarketHistoryPoint[]) {
  if (!points.length) return null;
  let low = points[0]!.price, high = low;
  for (const p of points) {
    if (scaledPrice(p.low ?? p.price) < scaledPrice(low)) low = p.low ?? p.price;
    if (scaledPrice(p.high ?? p.price) > scaledPrice(high)) high = p.high ?? p.price;
  }
  return { low, high };
}

/** No interpolation and no partial candle as a completed close. */
export function windowChange(points: MarketHistoryPoint[], days: 1 | 7) {
  const last = points.at(-1);
  if (!last) return null;
  const cutoff = Date.parse(last.at) - days * 86400000;
  const first = points.find(p => Date.parse(p.at) === cutoff);
  return first ? observedChange(first.price, last.price) : null;
}

export function largestStep(points: MarketHistoryPoint[], interval: number) {
  let best: { percent: number; at: string } | null = null;
  for (let i = 1; i < points.length; i++) {
    const previous = points[i - 1]!, current = points[i]!;
    if (intervalBreak(Date.parse(current.at) - Date.parse(previous.at), interval, !!current.open)) continue;
    const percent = observedChange(previous.price, current.price);
    if (percent !== null && Math.abs(percent) >= 5 && (!best || Math.abs(percent) > Math.abs(best.percent))) best = { percent, at: current.at };
  }
  return best;
}

export function formatPercent(value: number) {
  const amount = Math.abs(value);
  if (!Number.isFinite(amount)) return 'Unavailable';
  if (amount > 0 && amount < .01) return '<0.01%';
  return `${amount >= 1e6 ? amount.toExponential(2) : amount.toFixed(2).replace(/\.?0+$/, '')}%`;
}

export function sparkline(points: MarketHistoryPoint[], width = 112, height = 36, padding = 3, intervalMs?: number) {
  if (points.length < 2) return null;
  const plot = historyGeometry(points, false, { width, height, left: padding, right: width - padding, top: padding, bottom: height - padding }, intervalMs);
  if (!plot) return null;
  const path = plot.segments.map(segment => segment.map((point, i) => `${i ? 'L' : 'M'}${plot.horizontal(point.at).toFixed(1)} ${plot.vertical(point.price).toFixed(1)}`).join(' ') + (segment.length === 1 ? 'h0' : '')).join(' ');
  return { path, width, height };
}
