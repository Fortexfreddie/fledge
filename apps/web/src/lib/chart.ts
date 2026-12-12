import type { MarketHistoryPoint } from './market.ts';

export type HistoryRange = 'available' | 'week' | 'day';
export function selectHistory(points: MarketHistoryPoint[], range: HistoryRange) {
  const last = points.at(-1);
  if (!last || range === 'available') return points;
  const duration = range === 'day' ? 86400000 : 7 * 86400000;
  return points.filter(point => Date.parse(point.at) >= Date.parse(last.at) - duration);
}
export function historyGeometry(points: MarketHistoryPoint[], candles: boolean, bounds = { width: 800, height: 300, left: 12, right: 720, top: 12, bottom: 270 }) {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return null;
  const times = points.map(point => Date.parse(point.at));
  const minimum = Math.min(...points.map(point => Number(candles ? point.low : point.price)));
  const maximum = Math.max(...points.map(point => Number(candles ? point.high : point.price)));
  if (!Number.isFinite(minimum) || !Number.isFinite(maximum)) return null;
  const padding = Math.max((maximum - minimum) * .12, maximum * .005, Number.MIN_VALUE);
  const lower = Math.max(0, minimum - padding);
  const upper = maximum + padding;
  const { width, height, left, right, top, bottom } = bounds;
  const start = Date.parse(first.at);
  const end = Date.parse(last.at);
  const horizontal = (at: string) => left + (end === start ? .5 : (Date.parse(at) - start) / (end - start)) * (right - left);
  const vertical = (price: string | number) => top + (upper - Number(price)) / (upper - lower || 1) * (bottom - top);
  const deltas = times.slice(1).map((time, index) => time - (times[index] ?? time)).sort((firstDelta, secondDelta) => firstDelta - secondDelta);
  const cadence = deltas[Math.floor(deltas.length / 2)] ?? 0;
  const segments: MarketHistoryPoint[][] = [];
  let previous: MarketHistoryPoint | undefined;
  for (const point of points) {
    if (!previous || (cadence > 0 && Date.parse(point.at) - Date.parse(previous.at) > cadence * 1.8)) segments.push([]);
    segments.at(-1)?.push(point);
    previous = point;
  }
  return { width, height, lower, upper, horizontal, vertical, segments };
}
