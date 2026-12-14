import type { MarketHistoryPoint } from './market.ts';
import { marketDecimal, priceDigits, readablePrice, scaledPrice } from './marketNumbers.ts';

export function selectHistory(points: MarketHistoryPoint[], range: 'available' | 'week' | 'day') {
  const last = points.at(-1);
  if (!last || range === 'available') return points;
  const start = Date.parse(last.at) - (range === 'day' ? 1 : 7) * 86400000;
  return points.filter(point => Date.parse(point.at) >= start);
}

export function validTime(at: string) {
  const ms = Date.parse(at);
  return Number.isFinite(ms) && new Date(ms).toISOString() === at;
}

export function validBar(p: MarketHistoryPoint) {
  const prices = [p.price, p.open, p.high, p.low];
  if (!prices.every(v => v && marketDecimal.test(v) && /[1-9]/.test(v))) return false;
  const [close, open, high, low] = prices.map(v => scaledPrice(v!));
  return high! >= open! && high! >= close! && low! <= open! && low! <= close! &&
    (p.volume === undefined || marketDecimal.test(p.volume));
}

export function intervalBreak(delta: number, interval: number, bars: boolean) {
  // Coin samples are approximate, including a possible latest off-grid sample.
  return interval > 0 && delta > interval * (bars ? 1 : 1.5);
}

export function historyGeometry(points: MarketHistoryPoint[], candles: boolean,
  bounds = { width: 800, height: 300, left: 12, right: 720, top: 12, bottom: 270 }, intervalMs = 0) {
  const { width, height, left, right, top, bottom } = bounds;
  if (!points.length || points.length > 1000 || right <= left || bottom <= top) return null;
  const times = points.map(point => Date.parse(point.at));
  if (points.some((p, i) => !validTime(p.at) || (i && times[i]! <= times[i - 1]!) ||
    !marketDecimal.test(p.price) || !/[1-9]/.test(p.price) || (candles && !validBar(p)))) return null;
  const start = times[0]!, end = times.at(-1)!;
  const deltas = times.slice(1).map((t, i) => t - times[i]!).sort((a, b) => a - b);
  const interval = intervalMs || deltas[Math.floor((deltas.length - 1) / 2)] || 0;
  const segments: MarketHistoryPoint[][] = [];
  let min = scaledPrice(points[0]!.price), max = min;
  points.forEach((p, i) => {
    if (!i || intervalBreak(times[i]! - times[i - 1]!, interval, !!intervalMs && p.open !== undefined)) segments.push([]);
    segments.at(-1)!.push(p);
    const lo = scaledPrice(candles ? p.low! : p.price), hi = scaledPrice(candles ? p.high! : p.price);
    if (lo < min) min = lo;
    if (hi > max) max = hi;
  });
  const span = max - min;
  const pad = (span ? span / 10n : max / 100n) || 1n;
  const floor = min < pad ? 0n : min - pad, ceil = max + pad;
  const vertical = (value: string) => top + Number(ceil - scaledPrice(value)) / Number(ceil - floor) * (bottom - top);
  const xAt = (ms: number) => left + (end === start ? .5 : (ms - start) / (end - start)) * (right - left);
  const x = times.map(xAt), y = points.map(p => vertical(p.price));
  function nearest(px: number) {
    let l = 0, r = times.length - 1;
    while (l < r) {
      const m = (l + r) >>> 1;
      if (px <= (x[m]! + x[m + 1]!) / 2) r = m; else l = m + 1;
    }
    return l;
  }
  const candleWidth = Math.min(16, left * 1.6, (width - right) * 1.6,
    end === start ? 16 : (right - left) * Math.min(interval, deltas[0]!) / (end - start) * .68);
  const count = span ? Math.max(2, Math.min(6, Math.floor((bottom - top) / 50))) : 1;
  const ticks = Array.from({ length: count }, (_, i) => priceDigits(min + span * BigInt(i) / BigInt(Math.max(1, count - 1))));
  let labels = ticks.map(t => readablePrice(t));
  for (let d = 4; d <= 8 && new Set(labels).size !== count; d++) labels = ticks.map(t => readablePrice(t, d));
  const fineScale = new Set(labels).size !== count || labels.some(v => v.length > 13);
  const levels = fineScale ? [{ y: vertical(priceDigits(min)), label: readablePrice(priceDigits(min)) }]
    : ticks.map((t, i) => ({ y: vertical(t), label: labels[i]! }));
  return { width, height, left, right, top, bottom, x, y, levels, fineScale, start, end, nearest, candleWidth,
    horizontal: (at: string) => xAt(Date.parse(at)), vertical, segments,
    lower: Number(priceDigits(floor)), upper: Number(priceDigits(ceil)) };
}

const day = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
export function timeTicks(plot: NonNullable<ReturnType<typeof historyGeometry>>) {
  const { start, end, right, left } = plot;
  const intraday = end - start <= 86400000;
  const count = start === end ? 1 : Math.min(7, Math.max(2, Math.floor((right - left) / 82) + 1));
  return Array.from({ length: count }, (_, i) => {
    const fraction = count === 1 ? .5 : i / (count - 1);
    const ms = start + (end - start) * fraction;
    const date = new Date(ms);
    const label = intraday ? date.toISOString().slice(11, end - start < 3600000 ? 19 : 16) : day.format(date);
    return { x: left + fraction * (right - left), label };
  });
}
