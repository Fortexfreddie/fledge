import { chartCheckSchema } from '@fledge/contracts';
import { ChartStudies } from '../src/modules/learning/chart-study';
import type { MarketHistory } from '../src/modules/market/adapters';

const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 0, minute)).toISOString();
function bars(): MarketHistory {
  return { instrumentId: 'raydium', sourceId: 'coingecko:solana-most-liquid-pool-token-ohlcv', sourceKind: 'solana-token', mint: 'fictional', network: 'solana', pool: null,
    currency: 'USD', unitBasis: 'raw-token', unitBasisVersion: 'unvalidated', priceSourceCompatibility: 'needs-manual-verification', retrievedAt: at(4),
    coverage: { from: at(0), to: at(4), gaps: 'not-filled', complete: false },
    window: { range: '15m', intervalSeconds: 60, basis: 'candle-start', requestedFrom: at(-10), requestedTo: at(4) },
    points: [
      { at: at(0), open: '4', high: '11', low: '3', price: '6', volume: '15' },
      { at: at(1), open: '6', high: '10', low: '1', price: '9', volume: '15.000000000000000001' },
      { at: at(3), open: '3', high: '11.00', low: '2', price: '3', volume: '15.000000000000000001' },
      { at: at(4), open: '3', high: '100', low: '2', price: '99', volume: '400' }
    ] };
}
test('one response pins both renderings; candle tips, closes, ties, volume and incomplete final bar stay distinct', () => {
  const service = new ChartStudies(), history = bars();
  const { ticket, count, tasks } = service.open(history, true)!;
  expect(count).toBe(3); expect(tasks).toHaveLength(8);
  expect(service.open(structuredClone(history), true)?.ticket).toBe(ticket);
  const line = service.open(history, false)!;
  expect(line.ticket).not.toBe(ticket);
  expect(service.check({ ticket: line.ticket, task: 'peak', first: '1' }).correct).toBe(true);
  expect(service.check({ ticket, task: 'low', first: '1' }).correct).toBe(true);
  for (const first of ['0', '2']) expect(service.check({ ticket, task: 'peak', first })).toMatchObject({ correct: true, xpAwarded: 0 });
  for (const first of ['1', '2']) expect(service.check({ ticket, task: 'volume', first }).correct).toBe(true);
  expect(service.check({ ticket, task: 'volume', first: '0' }).correct).toBe(false);
  expect(() => service.check({ ticket, task: 'peak', first: '3' })).toThrow();
  expect(() => service.check({ ticket: line.ticket, task: 'volume', first: '1' })).toThrow();
  expect(service.check({ ticket, task: 'candle', first: '0', choice: '1' }).feedback).toContain(`${at(0)} to ${at(1)}`);
});
test('a gap is not a zero, a decline needs time order and revelation rewards no prediction', () => {
  const service = new ChartStudies(), { ticket } = service.open(bars(), true)!;
  expect(service.check({ ticket, task: 'gap', choice: '2' })).toMatchObject({ correct: true, highlights: [1, 2] });
  expect(service.check({ ticket, task: 'decline', first: '1', second: '0' }).correct).toBe(false);
  expect(service.check({ ticket, task: 'decline', first: '0', second: '2' }).feedback).toContain('-50%');
  expect(service.check({ ticket, task: 'reveal', choice: '1' })).toMatchObject({ correct: true, highlights: [2], xpAwarded: 0 });
  expect(service.check({ ticket, task: 'period', choice: '1' }).correct).toBe(false);
  expect(() => service.check({ ticket, task: 'period', choice: '3' })).toThrow();
  expect(() => service.check({ ticket, task: 'decline', first: '0' })).toThrow();
  expect(chartCheckSchema.safeParse({ ticket, task: 'peak', first: '-1' }).success).toBe(false);
  expect(chartCheckSchema.safeParse({ ticket, task: 'peak', first: '1', price: '123' }).success).toBe(false);
});
test('missing volume, irregular candles, unsupported sources and empty histories suppress inapplicable tasks', () => {
  const service = new ChartStudies(), data = bars();
  delete data.points[0]!.volume;
  expect(service.open(data, true)!.tasks.some(t => t.id === 'volume')).toBe(false);
  expect(service.open({ ...data, points: [] }, false)).toBeUndefined();
  expect(service.open({ ...data, instrumentId: 'apple-xstock' }, false)).toBeUndefined();
  data.points[1]!.at = at(1).replace(':00.000Z', ':01.000Z');
  expect(service.open(data, true)).toBeUndefined();
});
test('sample timing can be irregular; no invented candles; stored decimals survive changed data and expiration', () => {
  let now = 0;
  const service = new ChartStudies(() => now), data = bars();
  data.window!.basis = 'sample'; data.sourceKind = 'coin-reference'; data.sourceId = 'coingecko:coin-market-chart';
  data.points = [{ at: at(0), price: '0.000000000000000000000000000002' }, { at: at(2), price: '0.000000000000000000000000000001' }];
  expect(service.open(data, true)).toBeUndefined();
  const { ticket } = service.open(data, false)!;
  data.points[1]!.price = '1';
  expect(service.open(data, false)!.ticket).not.toBe(ticket);
  expect(service.check({ ticket, task: 'peak', first: '0' }).correct).toBe(true);
  now += 1800000;
  expect(() => service.check({ ticket, task: 'peak', first: '0' })).toThrow(/Refresh history/);
});
test('coin candles are end stamped; single bounded ticket storage evicts oldest without changing answers', () => {
  const service = new ChartStudies(), data = bars();
  data.window!.basis = 'candle-end'; data.sourceKind = 'coin-reference'; data.sourceId = 'coingecko:coin-ohlc';
  const lesson = service.open(data, true)!;
  expect(lesson.tasks.some(t => t.id === 'volume')).toBe(false);
  const input = { ticket: lesson.ticket, task: 'candle', first: '1', choice: '1' } as const;
  expect(service.check(input).feedback).toContain(`${at(0)} to ${at(1)}`);
  for (let i = 0; i < 96; i++) service.open({ ...data, retrievedAt: at(i + 10) }, true);
  expect(() => service.check(input)).toThrow(/Refresh history/);
});
