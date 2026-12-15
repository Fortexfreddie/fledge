import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { historyGeometry, selectHistory, timeTicks, validBar } from '../src/lib/chart.ts';
import { formatPercent, formatPriceString, observedRange, sparkline, windowChange, largestStep } from '../src/lib/marketView.ts';
import { readablePrice, observedChange } from '../src/lib/marketNumbers.ts';
import { formatMarketUsd, getMarketPrice, parseCatalog, parseHistory, parsePrice } from '../src/lib/market.ts';
import { instrumentId, marketBatchSize } from '@fledge/contracts';

const attribution = { label: 'Data provided by CoinGecko', url: 'https://www.coingecko.com/en/api' };
const envelope = { contractVersion: '1', tradeEnabled: false, valuationEnabled: false, disabledReasons: ['OPEN-01'], attribution };
const observed = '2026-12-09T00:00:00.000Z';
const retrieved = '2026-12-10T12:00:00.000Z';
const snapshot = {
  snapshotId: crypto.randomUUID(), instrumentId: 'bitcoin', sourceId: 'coingecko:coin-reference', currency: 'USD', decimalPrice: '12345.67890123456789',
  sourceKind: 'coin-reference', network: null, mint: null, pool: null, freshnessStatus: 'not-evaluated', policyVersion: 'unapproved',
  unitBasis: 'coin', unitBasisVersion: 'unvalidated', providerUpdatedAt: null, lastTradeAt: null,
  retrievedAt: retrieved, validationStatus: 'unvalidated'
};
const history = {
  instrumentId: 'bitcoin', sourceId: 'coingecko:bitcoin', sourceKind: 'coin-reference', currency: 'USD',
  unitBasis: 'coin', unitBasisVersion: 'unvalidated', retrievedAt: retrieved,
  priceSourceCompatibility: 'needs-manual-verification',
  coverage: { from: observed, to: observed, gaps: 'not-filled', complete: false },
  points: [{ at: observed, price: '12345.67890123456789' }]
};

describe('public market response boundary', () => {
  it('preserves exact decimal strings and unknown provider update times', () => {
    const parsed = parsePrice({ ...envelope, snapshot }, 'bitcoin');
    assert.equal(parsed.snapshot.decimalPrice, snapshot.decimalPrice);
    assert.equal(parsed.snapshot.providerUpdatedAt, null);
    assert.equal(parsed.snapshot.retrievedAt, retrieved);
    assert.equal(parsed.tradeEnabled, false);
    assert.equal(formatMarketUsd(parsed.snapshot.decimalPrice), '$12,345.67890123456789');
    assert.equal(formatMarketUsd(`0.${'0'.repeat(63)}1`), `$0.${'0'.repeat(63)}1`);
    assert.equal(formatMarketUsd('999999999999999999999999999999'), '$999,999,999,999,999,999,999,999,999,999.00');
    for (const value of [null, '', '1e4', 'NaN', '-1', '01.2']) assert.equal(formatMarketUsd(value), 'Unavailable');
  });

  it('rejects wrong identities, currencies, unsupported gates, and malformed quotes', () => {
    for (const change of [{ instrumentId: 'solana' }, { currency: 'EUR' }, { decimalPrice: '0' }, { decimalPrice: '1e5' }, { retrievedAt: 'invalid' }]) {
      assert.throws(() => parsePrice({ ...envelope, snapshot: { ...snapshot, ...change } }, 'bitcoin'));
    }
    const eligible = { ...envelope, tradeEnabled: true, valuationEnabled: true, disabledReasons: [], snapshot: { ...snapshot, validationStatus: 'validated',
      providerUpdatedAt: retrieved, freshnessStatus: 'eligible', policyVersion: 'cg-aggregate-usd-v1', unitBasisVersion: 'bitcoin:usd-unit-v1' } };
    assert.deepEqual(parsePrice(eligible, 'bitcoin').snapshot, eligible.snapshot);
    for (const change of [{ sourceKind: 'fixture' }, { mint: 'wrong' }, { providerUpdatedAt: null }, { unitBasisVersion: 'old' }]) {
      assert.throws(() => parsePrice({ ...eligible, snapshot: { ...eligible.snapshot, ...change } }, 'bitcoin'));
    }
    assert.throws(() => parsePrice({ ...envelope, tradeEnabled: 'yes', snapshot }, 'bitcoin'));
    assert.throws(() => parsePrice({ ...envelope, contractVersion: '2', snapshot }, 'bitcoin'));
    assert.throws(() => parsePrice({ ...envelope, attribution: { ...attribution, url: 'https://example.com/' }, snapshot }, 'bitcoin'));
  });

  it('accepts unavailable coverage without manufacturing data', () => {
    const parsed = parseHistory({ ...envelope, history: { ...history, points: [], coverage: { ...history.coverage, from: null, to: null } } }, 'bitcoin');
    assert.deepEqual(parsed.history.points, []);
    assert.equal(parsed.history.coverage.from, null);
    assert.equal(historyGeometry(parsed.history.points, false), null);
  });

  it('rejects duplicate or unordered observations and contradictory coverage', () => {
    assert.throws(() => parseHistory({ ...envelope, history: { ...history, points: [history.points[0], history.points[0]] } }, 'bitcoin'));
    assert.throws(() => parseHistory({ ...envelope, history: { ...history, points: [{ at: retrieved, price: '12' }, ...history.points] } }, 'bitcoin'));
    assert.throws(() => parseHistory({ ...envelope, history: { ...history, coverage: { ...history.coverage, from: retrieved } } }, 'bitcoin'));
    assert.equal(parseHistory({ ...envelope, history: { ...history, coverage: { ...history.coverage, complete: true } } }, 'bitcoin').history.coverage.complete, true);
    assert.throws(() => parseHistory({ ...envelope, history: { ...history, coverage: { ...history.coverage, complete: 'yes' } } }, 'bitcoin'));
  });

  it('requires real OHLCV for candles and keeps coin samples as price-only points', () => {
    const coin = parseHistory({ ...envelope, history }, 'bitcoin');
    assert.equal(coin.history.points[0]?.open, undefined);
    const candle = { at: observed, open: '12.1', high: '13.1', low: '11.1', price: '12.5', volume: '0' };
    const token = { ...history, sourceKind: 'solana-token', points: [candle] };
    assert.equal(parseHistory({ ...envelope, history: token }, 'bitcoin').history.points[0]?.volume, '0');
    for (const change of [{ open: undefined }, { high: '12' }, { low: '12.4' }, { volume: '-1' }]) {
      assert.throws(() => parseHistory({ ...envelope, history: { ...token, points: [{ ...candle, ...change }] } }, 'bitcoin'));
    }
  });

  it('accepts an empty catalog but rejects duplicate instrument identities', () => {
    assert.deepEqual(parseCatalog({ ...envelope, instruments: [] }).instruments, []);
    const instrument = {
      id: 'bitcoin', name: 'Bitcoin', symbol: 'BTC', classification: 'crypto-market-reference',
      sourcePattern: 'coin-reference', unitBasis: 'coin', network: null, mint: null,
      caveat: 'Market reference, not a Solana token.', tradeEnabled: false, valuationEnabled: false, browseEnabled: true, replayEnabled: true, validationStatus: 'unvalidated', disabledReasons: ['OPEN-01']
    };
    assert.throws(() => parseCatalog({ ...envelope, instruments: [instrument, instrument] }));
    assert.throws(() => parseCatalog({ ...envelope, instruments: [{ ...instrument, id: 'chainlink', tradeEnabled: true,
      valuationEnabled: true, validationStatus: 'validated', disabledReasons: [] }] }));
  });
  it('serializes a full price sort in bounded batches, skips unmounted rows and shares pending detail reads', async t => {
    const batches: string[][] = [];
    let active = 0, peak = 0;
    t.mock.method(globalThis, 'fetch', async (path: string) => {
      const url = new URL(path, 'http://localhost');
      assert.equal(url.pathname, '/api/v1/instruments/rows');
      assert.equal(url.searchParams.get('field'), 'price');
      const ids = url.searchParams.get('ids')!.split(',');
      batches.push(ids);
      peak = Math.max(peak, ++active);
      await Promise.resolve();
      active--;
      return Response.json({ contractVersion: '1', field: 'price', rows: ids.map(id => ({ id,
        data: { ...envelope, snapshot: { ...snapshot, instrumentId: id } } })) });
    });
    const ids = instrumentId.options.filter(id => id !== 'amazon-xstock');
    const quotes = ids.map(id => getMarketPrice(id, false, () => id !== 'chainlink'));
    const skipped = getMarketPrice('amazon-xstock', false, () => false);
    const [result, detail] = await Promise.all([Promise.all(quotes), getMarketPrice('chainlink'), assert.rejects(skipped)]);
    assert.equal(detail.snapshot.instrumentId, 'chainlink');
    assert.deepEqual(result.map(q => q.snapshot.instrumentId), ids);
    assert.equal(peak, 1);
    assert.equal(batches.length, Math.ceil(ids.length / marketBatchSize));
    assert.ok(batches.every(batch => batch.length <= marketBatchSize));
    assert.deepEqual(batches.flat(), ids);
  });
});

describe('chart coverage and coordinates', () => {
  const points = [0, 1, 2, 3, 9, 10].map(day => ({ at: new Date(Date.UTC(2026, 11, day + 1)).toISOString(), price: String(10 + day) }));

  it('filters against the final returned observation without inventing intervals', () => {
    assert.equal(selectHistory(points, 'available'), points);
    assert.deepEqual(selectHistory(points, 'day'), points.slice(-2));
    assert.deepEqual(selectHistory(points, 'week'), points.slice(3));
    assert.deepEqual(selectHistory([], 'day'), []);
  });

  it('positions observations by elapsed time and separates visible gaps', () => {
    const geometry = historyGeometry(points, false);
    assert.ok(geometry);
    assert.deepEqual(geometry.segments.map(segment => segment.length), [4, 2]);
    assert.equal(geometry.horizontal(points[1]!.at) - geometry.horizontal(points[0]!.at), (geometry.horizontal(points[5]!.at) - geometry.horizontal(points[0]!.at)) / 10);
    assert.ok(geometry.vertical('20') < geometry.vertical('10'));
  });

  it('keeps a single constant sample and candle extremes within the chart', () => {
    const geometry = historyGeometry([{ at: observed, price: '12', open: '11', high: '14', low: '10' }], true);
    assert.ok(geometry);
    assert.ok(geometry.lower < 10 && geometry.upper > 14);
    assert.ok(Number.isFinite(geometry.vertical('12')));
    assert.ok(geometry.horizontal(observed) > 12 && geometry.horizontal(observed) < geometry.width);
  });

  it('uses candle extremes and keeps exact prices in market rows', () => {
    assert.deepEqual(observedRange([{ at: observed, price: '12.5', open: '12', high: '15', low: '10', volume: '12345.6789' }]), { low: '10', high: '15' });
    assert.equal(formatPriceString('12345.67890123456789'), '$12,345.67890123456789');
    assert.equal(formatPriceString(undefined), 'Unavailable');
  });

  it('preserves missing intervals in compact sparklines', () => {
    assert.equal(sparkline(points)?.path.match(/M/g)?.length, 2);
    assert.equal(sparkline([]), null);
  });

  it('pins by timestamp in the inner plot, handles singletons, and splits even two isolated bars', () => {
    const plot = historyGeometry([points[0]!, points[1]!, points[5]!], false, undefined, 86400000)!;
    assert.equal(plot.nearest(plot.left - 1), 0);
    assert.equal(plot.nearest(plot.left + (plot.right - plot.left) * .15), 1);
    assert.equal(plot.nearest(plot.width), 2);
    assert.deepEqual(plot.segments.map(s => s.length), [2, 1]);
    const solo = historyGeometry(points.slice(0, 1), false)!;
    assert.equal(solo.x[0], (solo.left + solo.right) / 2);
    assert.equal(timeTicks(solo).length, 1);
    assert.equal(historyGeometry([points[0]!, points[5]!], false, undefined, 86400000)?.segments.length, 2);
    assert.equal(largestStep([points[0]!, points[5]!], 86400000), null);
    assert.equal(windowChange([points[0]!, points[5]!], 1), null);
  });

  it('preserves dojis, small bodies, optional volume and exact extremes beyond double precision', () => {
    const tiny = `0.${'0'.repeat(63)}1`;
    const price = '10.0000000000000000000001';
    const doji = { at: observed, price, open: price, low: price, high: price };
    assert.equal(validBar(doji), true);
    assert.equal(validBar({ ...doji, high: '10' }), false);
    const plot = historyGeometry([doji, { ...doji, low: '10', price: '10', at: retrieved }], true)!;
    assert.ok(plot.y[1]! > plot.y[0]!);
    assert.ok(plot.candleWidth / 2 < plot.left && plot.x[1]! + plot.candleWidth / 2 < plot.width);
    for (const pair of [[tiny, tiny], [tiny, '9'.repeat(30)], ['99', '99']]) {
      const flat = historyGeometry(pair.map((value, i) => ({ at: i ? retrieved : observed, price: value })), false)!;
      assert.ok(flat.y.every(n => Number.isFinite(n) && n >= flat.top && n <= flat.bottom));
    }
    assert.equal(historyGeometry([doji, doji], true), null);
    assert.equal(historyGeometry([{ ...doji, at: '2026-02-30T00:00:00.000Z' }], false), null);
    assert.equal(historyGeometry([{ ...doji, price: 'Infinity' }], false), null);
  });

  it('distinguishes tiny returns, unavailable changes and rounded display from exact values', () => {
    assert.deepEqual(['93425.624', '1245.38', '4.281', '0.004726', '0.0000008412'].map(v => readablePrice(v)),
      ['$93,425.62', '$1,245.38', '$4.281', '$0.004726', '$0.0000008412']);
    assert.match(readablePrice(`0.${'0'.repeat(63)}1`), /e-64/);
    assert.equal(formatPercent(0), '0%');
    assert.equal(formatPercent(0.001), '<0.01%');
    assert.equal(formatPercent(10), '10%');
    assert.ok(observedChange('1.00000000000000000001', '1')! < 0);
    assert.equal(observedChange('0', '1'), null);
  });

  it('checks the selected series identity, window, end timestamps and OHLC fields', () => {
    const bar = { at: observed, price: '10', open: '11', high: '12', low: '9' };
    const window = { requestedTo: retrieved, requestedFrom: '2026-12-03T12:00:00.000Z', basis: 'candle-end', range: '7', intervalSeconds: 14400 };
    const body = { ...envelope, history: { ...history, window, sourceId: 'coingecko:coin-ohlc', points: [bar] } };
    assert.deepEqual(parseHistory(body, 'bitcoin', '7', true).history.points, [bar]);
    assert.throws(() => parseHistory(body, 'bitcoin', '7'));
    assert.throws(() => parseHistory(body, 'bitcoin', '1', true));
    assert.throws(() => parseHistory({ ...body, history: { ...body.history, points: [{ ...bar, high: '10' }] } }, 'bitcoin', '7', true));
    assert.throws(() => parseHistory({ ...body, history: { ...body.history, window: { ...window, intervalSeconds: 3600 } } }, 'bitcoin', '7', true));
  });
});
