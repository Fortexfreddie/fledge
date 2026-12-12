import type { MarketHistoryPoint } from './market';

export const RANGES = ['1D', '7D', '1M', '3M', '1Y'] as const;
export type RangeKey = (typeof RANGES)[number];

const DAY_MS = 86_400_000;
const RANGE_DAYS: Record<RangeKey, number> = {
  '1D': 1,
  '7D': 7,
  '1M': 30,
  '3M': 90,
  '1Y': 365
};

export function pointsInRange(points: MarketHistoryPoint[], range: RangeKey): MarketHistoryPoint[] {
  const last = points.at(-1);
  if (!last) return [];
  const cutoff = Date.parse(last.at) - RANGE_DAYS[range] * DAY_MS;
  return points.filter(point => Date.parse(point.at) >= cutoff);
}

function numeric(value: string | undefined): number | null {
  if (value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function percentBetween(from: number, to: number): number | null {
  if (!Number.isFinite(from) || !Number.isFinite(to) || from <= 0) return null;
  return ((to - from) / from) * 100;
}

export function seriesChange(points: MarketHistoryPoint[]): number | null {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last || points.length < 2) return null;
  const from = numeric(first.price);
  const to = numeric(last.price);
  if (from === null || to === null) return null;
  return percentBetween(from, to);
}

function windowedChange(points: MarketHistoryPoint[], days: number): number | null {
  const last = points.at(-1);
  if (!last) return null;
  const cutoff = Date.parse(last.at) - days * DAY_MS;
  const within = points.filter(point => Date.parse(point.at) >= cutoff);
  const first = within[0];
  if (!first || within.length < 2) return null;
  const from = numeric(first.price);
  const to = numeric(last.price);
  if (from === null || to === null) return null;
  return percentBetween(from, to);
}

/** Change across the newest daily observation, or the last 24 hours of samples. */
export function dayChange(points: MarketHistoryPoint[]): number | null {
  const last = points.at(-1);
  if (!last) return null;
  const open = numeric(last.open);
  const close = numeric(last.price);
  if (open !== null && close !== null && open > 0) return percentBetween(open, close);
  return windowedChange(points, 1);
}

export function weekChange(points: MarketHistoryPoint[]): number | null {
  return windowedChange(points, 7);
}

export interface PriceRange {
  low: number;
  high: number;
}

/** The newest observation's range when the source reports it, else sampled prices in 24h. */
export function range24h(points: MarketHistoryPoint[]): PriceRange | null {
  const last = points.at(-1);
  if (!last) return null;
  const low = numeric(last.low);
  const high = numeric(last.high);
  if (low !== null && high !== null) return { low, high };
  const cutoff = Date.parse(last.at) - DAY_MS;
  const sampled = points
    .filter(point => Date.parse(point.at) >= cutoff)
    .map(point => numeric(point.price))
    .filter((value): value is number => value !== null);
  if (sampled.length < 2) return null;
  return { low: Math.min(...sampled), high: Math.max(...sampled) };
}

/** Volume is only reported for sources that return OHLCV observations. */
export function volume24h(points: MarketHistoryPoint[]): number | null {
  return numeric(points.at(-1)?.volume);
}

export interface StepMove {
  percent: number;
  at: string;
}

/** The largest single-step move in the series, when it is at least 5%. */
export function largestStep(points: MarketHistoryPoint[], threshold = 5): StepMove | null {
  let best: StepMove | null = null;
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const current = points[index];
    if (!previous || !current) continue;
    const from = numeric(previous.price);
    const to = numeric(current.price);
    if (from === null || to === null) continue;
    const percent = percentBetween(from, to);
    if (percent === null || Math.abs(percent) < threshold) continue;
    if (!best || Math.abs(percent) > Math.abs(best.percent)) best = { percent, at: current.at };
  }
  return best;
}

export function dayLabel(iso: string, now = Date.now()): string {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return 'that day';
  if (now - time < 6 * DAY_MS) {
    return new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' }).format(new Date(time));
  }
  return new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(time));
}

export function formatAmount(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'Unavailable';
  if (value >= 1) {
    return `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `$${value.toLocaleString('en-US', { maximumSignificantDigits: 4 })}`;
}

export function formatCompactUsd(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'Unavailable';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    notation: 'compact',
    maximumFractionDigits: 1
  }).format(value);
}

export function formatPercent(value: number): string {
  return `${Math.abs(value).toFixed(1)}%`;
}

export function formatPriceString(value: string | null | undefined): string {
  if (!value) return 'Unavailable';
  const parsed = Number(value);
  return formatAmount(Number.isFinite(parsed) ? parsed : null);
}

export interface SparkGeometry {
  path: string;
  width: number;
  height: number;
}

export function sparkline(points: MarketHistoryPoint[], width = 112, height = 36, padding = 3): SparkGeometry | null {
  const values = points
    .map(point => numeric(point.price))
    .filter((value): value is number => value !== null);
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = (width - padding * 2) / (values.length - 1);
  const path = values
    .map((value, index) => {
      const x = padding + index * step;
      const y = height - padding - ((value - min) / span) * (height - padding * 2);
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
  return { path, width, height };
}
