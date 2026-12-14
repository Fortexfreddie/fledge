import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { historyGeometry, selectHistory } from '../src/lib/chart.ts';
import { formatPriceString, range24h, sparkline } from '../src/lib/marketView.ts';
import { formatMarketUsd, parseCatalog, parseHistory, parsePrice } from '../src/lib/market.ts';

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
    assert.deepEqual(range24h([{ at: observed, price: '12.5', open: '12', high: '15', low: '10', volume: '12345.6789' }]), { low: 10, high: 15 });
    assert.equal(formatPriceString('12345.67890123456789'), '$12,345.67890123456789');
    assert.equal(formatPriceString(undefined), 'Unavailable');
  });

  it('preserves missing intervals in compact sparklines', () => {
    assert.equal(sparkline(points)?.path.match(/M/g)?.length, 2);
    assert.equal(sparkline([]), null);
  });
});
