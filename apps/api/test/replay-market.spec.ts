import {
  getRayReplayQuote, rayReplayCandles, rayReplayDates, rayReplaySource, type RayReplayDate,
} from '../src/modules/replay/ray-market';
import { verifyReplayCandles } from '../src/modules/replay/verify-candles';
import { ReplaySourceService } from '../src/modules/replay/replay-source.service';
import { readMarketJson } from '../src/modules/market/provider-client';
import { parseConfig } from '../src/platform/config';

function history() {
  return {
    meta: {
      base: { address: rayReplaySource.mint, symbol: 'RAY', coingecko_coin_id: 'raydium' },
      quote: { address: rayReplaySource.quoteMint, symbol: 'USDC', coingecko_coin_id: 'usd-coin' },
    },
    data: { attributes: { ohlcv_list: rayReplayCandles.map((row) => [
      String(Date.parse(row.periodStart) / 1000), row.openUsd, row.highUsd, row.lowUsd, row.closeUsd, row.volumeUsd,
    ]) } },
  };
}

describe('historical RAY/USDC pool candles', () => {
  test('identifies the exact pool, token basis and dated upstream request', () => {
    expect(rayReplaySource).toMatchObject({
      mode: 'historical-replay',
      network: 'solana',
      instrumentId: 'raydium',
      mint: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
      quoteMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      currency: 'USD',
      attribution: { label: 'Data provided by CoinGecko', url: 'https://www.coingecko.com/en/api' },
    });
    const evidence = new URL(rayReplaySource.evidenceUrl);
    expect(evidence.pathname).toBe('/api/v2/networks/solana/pools/6UmmUiYoBjSrhakAobJw8BvkmJtDVxaeBtbt7rxWo1mg/ohlcv/day');
    expect(Object.fromEntries(evidence.searchParams)).toEqual({
      aggregate: '1', before_timestamp: '1796947199', limit: '10', currency: 'usd', token: 'base', include_empty_intervals: 'false',
    });
  });

  test('uses exact reported closes, ordered by the completed UTC day', () => {
    expect(rayReplayCandles.map((candle) => candle.date)).toEqual(rayReplayDates);
    const first = getRayReplayQuote('2026-12-05');
    const second = getRayReplayQuote('2026-12-06');
    expect(first).toMatchObject({
      instrumentId: 'raydium', date: '2026-12-05', priceUsd: '1.0613382999564187',
      periodStart: '2026-12-05T00:00:00.000Z', periodEnd: '2026-12-06T00:00:00.000Z',
    });
    expect(second).toMatchObject({
      date: '2026-12-06', priceUsd: '1.2370624567093125',
      periodStart: first.periodEnd, periodEnd: '2026-12-07T00:00:00.000Z',
    });
    expect(second.source).toBe(first.source);
    expect(getRayReplayQuote(second.date)).toEqual(second);
  });

  test('cannot substitute a later or nearby price for an unrecorded day', () => {
    expect(() => getRayReplayQuote('2026-12-07' as RayReplayDate)).toThrow(RangeError);
  });
});

describe('replay evidence verifier', () => {
  test('preserves upstream precision and detects a change below JavaScript number precision', async () => {
    const sample = history();
    expect(verifyReplayCandles(sample)).toEqual(rayReplayCandles);
    const body = JSON.stringify(sample).replace('"1.2370624567093125"', '1.23706245670931250001');
    const data = await readMarketJson(new Response(body), 65536);
    expect(() => verifyReplayCandles(data)).toThrow('closeUsd differs from the archived record for 2026-12-06');
  });

  test('rejects the wrong token pair even when the closes match', () => {
    const sample = history();
    const wrongQuote = { ...sample.meta.quote, address: sample.meta.base.address };
    const changed = { ...sample, meta: { ...sample.meta, quote: wrongQuote } };
    expect(() => verifyReplayCandles(changed)).toThrow('base or quote token');
  });

  test('requires one observed candle for each expected date', () => {
    const sample = history();
    const rows = sample.data.attributes.ohlcv_list;
    rows.push([...rows[0]!]);
    expect(() => verifyReplayCandles(sample)).toThrow('received 2');
    rows.splice(0, rows.length);
    expect(() => verifyReplayCandles(sample)).toThrow('received 0');
  });

  test.each(['openUsd', 'highUsd', 'lowUsd', 'closeUsd', 'volumeUsd'])('checks %s on both archived days', (field) => {
    for (const recorded of rayReplayCandles) {
      const sample = history();
      const row = sample.data.attributes.ohlcv_list.find((r) => r[0] === String(Date.parse(recorded.periodStart) / 1000))!;
      const column = ['openUsd', 'highUsd', 'lowUsd', 'closeUsd', 'volumeUsd'].indexOf(field) + 1;
      row[column] = '123.456';
      expect(() => verifyReplayCandles(sample)).toThrow(`${field} differs from the archived record for ${recorded.date}`);
    }
  });
});

describe('replay lesson source', () => {
  const now = new Date('2026-12-11T12:00:00.000Z');
  const configured = { value: parseConfig({ COINGECKO_PRO_API_KEY: 'unit-test-key' }) };
  beforeEach(() => { jest.useFakeTimers(); jest.setSystemTime(now); });
  afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

  test('a missing key serves the documented dated records without contacting either provider', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const source = new ReplaySourceService({ value: parseConfig({}) });
    expect(await source.load()).toEqual({ candles: rayReplayCandles, delivery: 'recorded', verification: 'not-configured', checkedAt: null });
    expect(upstream).not.toHaveBeenCalled();
  });

  test('coalesces normal loads and returns normalized Pro OHLCV from the fixed pool for 24 hours', async () => {
    const sample = history();
    sample.data.attributes.ohlcv_list.reverse();
    sample.data.attributes.ohlcv_list[0]![4] = '1.237062456709312500E+00';
    const upstream = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(sample)));
    const source = new ReplaySourceService(configured);
    const [first, concurrent] = await Promise.all([source.load(), source.load()]);
    expect(first).toEqual({ candles: rayReplayCandles, delivery: 'coingecko-pro', verification: 'matched', checkedAt: now.toISOString() });
    expect(concurrent).toEqual(first);
    expect(upstream).toHaveBeenCalledTimes(1);
    const [url, options] = upstream.mock.calls[0]!;
    expect(String(url)).toBe(rayReplaySource.evidenceUrl.replace('api.geckoterminal.com/api/v2', 'pro-api.coingecko.com/api/v3/onchain'));
    expect(options?.headers).toMatchObject({ 'x-cg-pro-api-key': 'unit-test-key' });
    jest.setSystemTime(now.getTime() + 23 * 3600000);
    expect(await source.load()).toEqual(first);
    expect(upstream).toHaveBeenCalledTimes(1);
    jest.setSystemTime(now.getTime() + 24 * 3600000);
    expect((await source.load()).checkedAt).toBe('2026-12-12T12:00:00.000Z');
    expect(upstream).toHaveBeenCalledTimes(2);
  });

  test('access denial uses recorded candles with an explicit status, then retries after the short cooldown', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(history())));
    const source = new ReplaySourceService(configured);
    const failed = await source.load();
    expect(failed).toEqual({ candles: rayReplayCandles, delivery: 'recorded', verification: 'unavailable', checkedAt: now.toISOString() });
    jest.setSystemTime(now.getTime() + 59000);
    expect(await source.load()).toEqual(failed);
    expect(upstream).toHaveBeenCalledTimes(1);
    jest.setSystemTime(now.getTime() + 60000);
    expect(await source.load()).toMatchObject({ delivery: 'coingecko-pro', verification: 'matched' });
    expect(upstream).toHaveBeenCalledTimes(2);
  });

  test('changed history is identified and never replaces the archived candle or its replay price', async () => {
    const updated = history();
    updated.data.attributes.ohlcv_list[1]![4] = '10';
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(updated)));
    const source = new ReplaySourceService(configured);
    const result = await source.load();
    expect(result).toEqual({ candles: rayReplayCandles, delivery: 'recorded', verification: 'source-mismatch', checkedAt: now.toISOString() });
    expect(getRayReplayQuote('2026-12-06').priceUsd).toBe('1.2370624567093125');
    expect((await source.load()).verification).toBe('source-mismatch');
    expect(upstream).toHaveBeenCalledTimes(1);
  });
});
