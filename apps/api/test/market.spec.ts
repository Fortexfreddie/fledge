import { ProviderClient } from '../src/modules/market/provider-client';
import { CoinReferenceAdapter, SolanaTokenAdapter, checkIdentity } from '../src/modules/market/adapters';
import { BoundedCache } from '../src/modules/market/cache';
import { candidates } from '../src/modules/market/registry';
import { replayInstrument } from '../src/modules/market/replay-source';
import { overallValidationStatus } from '../src/modules/market/validation-report';
import { historyPlan, marketHistoryQuery } from '@fledge/contracts';
import { MarketService } from '../src/modules/market/market.service';
import { parseConfig } from '../src/platform/config';
import type { Database } from '../src/platform/database';

const btc = candidates.find((v) => v.id === 'bitcoin')!;
const tesla = candidates.find((v) => v.id === 'tesla-xstock')!;
const current = new Date('2026-12-06T12:00:00Z');
function mockFetch(body: string, status = 200, headers: Record<string, string> = {}) {
  return jest.fn(async (_input: string | URL | Request, _init?: RequestInit) => new Response(body, { status, headers }));
}

describe('CoinGecko source adapters with deterministic mocked HTTP only', () => {
  test('row batches reuse detail history and chart lessons; a missing token cannot poison a neighbour', async () => {
    const mint = 'orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE';
    const end = Math.floor(Date.now() / 86400000) * 86400;
    const upstream = jest.spyOn(globalThis, 'fetch').mockImplementation(async input => String(input).includes(`/tokens/${mint}/ohlcv/day?`)
      ? Response.json({ meta: { base: { address: mint } }, data: { attributes: { ohlcv_list: [1, 2, 3].map(n => [end - n * 86400, 2, 4, 1, '2.123456789123456789', 1]) } } })
      : new Response('', { status: 403 }));
    try {
      const service = new MarketService({ value: parseConfig({ NODE_ENV: 'test', COINGECKO_PRO_API_KEY: 'fixture' }) }, {} as Database);
      const [batch, detail] = await Promise.all([service.rows({ field: 'history', ids: ['orca', 'kamino'] }), service.history('orca')]);
      expect(batch.rows).toEqual([{ id: 'orca', data: detail }, { id: 'kamino', data: null, code: 'PROVIDER_ACCESS_DENIED' }]);
      expect(detail.history).toMatchObject({ mint, pool: null, sourceId: 'coingecko:solana-most-liquid-pool-token-ohlcv' });
      expect(detail.history.points[0]?.price).toBe('2.123456789123456789');
      expect(detail.lessons).toMatchObject({ line: { count: 3 }, candles: { count: 3 } });
      expect(upstream).toHaveBeenCalledTimes(2);
    } finally { upstream.mockRestore(); }
  });
  test('a known mint cannot be replayed against a different pool, even before fetching', async () => {
    const orca = candidates.find(c => c.id === 'orca')!;
    const replay = replayInstrument(orca);
    if (!replay.eligible || replay.source.kind !== 'pool-close') throw new Error('Missing ORCA replay');
    expect(replay.source.pool).toBe('2p7nYbtPBgtmY69NsE8DAW6szpRJn7tQvDnqvoEWQvjY');
    const fetch = mockFetch('{}');
    const token = new SolanaTokenAdapter(new ProviderClient({ key: 'test', fetch }));
    await expect(token.dailyPool(orca, { ...replay.source, pool: '5Z66YYYaTmmx1R4mATAGLSc8aV4Vfy5tNdJQzk1GP9RF' }, +current / 1000, 7))
      .rejects.toMatchObject({ code: 'INVALID_PROVIDER_RESPONSE' });
    expect(fetch).not.toHaveBeenCalled();
  });
  test('query is closed and bounded; 365 days is not available from a rotating token pool', async () => {
    for (const query of [{ range: '0' }, { range: '31' }, { range: 'all' }, { range: ['7', '30'] }, { interval: 'daily' }, { type: 'synth' }, { days: '7' }]) {
      expect(marketHistoryQuery.safeParse(query).success).toBe(false);
    }
    expect(historyPlan('coin-reference', '1h')).toMatchObject({ range: '1h', intervalSeconds: 300, sourceDays: '1', basis: 'sample' });
    expect(historyPlan('coin-reference', '4h', true)).toMatchObject({ range: '4h', intervalSeconds: 1800, sourceDays: '1', basis: 'candle-end' });
    expect(historyPlan('solana-token', '15m')).toMatchObject({ intervalSeconds: 60, sourceFrame: 'minute', sourceAggregate: 1, limit: 15 });
    expect(historyPlan('solana-token', '12h')).toMatchObject({ intervalSeconds: 900, sourceFrame: 'minute', sourceAggregate: 15 });
    const service = new MarketService({ value: parseConfig({ NODE_ENV: 'test' }) }, {} as Database);
    await expect(service.history('raydium', '365')).rejects.toMatchObject({ status: 400, code: 'UNSUPPORTED_HISTORY_PERIOD' });
  });

  test('shares concurrent default and seven-day reads, separating source, interval, period and asset', async () => {
    const t = Date.now() - 3600000;
    const upstream = jest.spyOn(globalThis, 'fetch').mockImplementation(async input => String(input).includes('/ohlc?')
      ? Response.json([[t, 9, 12, 8, 10]]) : Response.json({ prices: [[t, 10]], total_volumes: [[t, 8000]] }));
    try {
      const service = new MarketService({ value: parseConfig({ NODE_ENV: 'test', COINGECKO_PRO_API_KEY: 'fixture' }) }, {} as Database);
      const [a, b] = await Promise.all([service.history('bitcoin'), service.history('bitcoin', '7')]);
      expect(a).toEqual(b);
      expect(a.history.points[0]).toEqual({ at: new Date(t).toISOString(), price: '10' });
      expect(a.tradeEnabled).toBe(false);
      expect(upstream).toHaveBeenCalledTimes(1);
      const daily = await service.history('bitcoin', '90');
      expect(daily.history.window).toMatchObject({ range: '90', intervalSeconds: 86400, basis: 'sample' });
      expect(String(upstream.mock.calls[1]![0])).toContain('days=90&interval=daily');
      const bars = await service.history('bitcoin', '7', true);
      expect(bars.history.points[0]).toEqual({ at: new Date(t).toISOString(), open: '9', high: '12', low: '8', price: '10' });
      expect(bars.history.window).toMatchObject({ basis: 'candle-end', intervalSeconds: 14400 });
      await service.history('ethereum', '7');
      await service.history('bitcoin', '7');
      expect(upstream).toHaveBeenCalledTimes(4);
    } finally { upstream.mockRestore(); }
  });

  test('validates coin OHLC without borrowing volume or making candles from samples', async () => {
    const t = +current - 1800000;
    for (const rows of [[[t, 3]], [[t, 3, 1, 1, 2]], [[t, 3, 4, 1, 2], [t, 3, 4, 1, 2]], [[t + 3600000, 3, 4, 1, 2]]]) {
      const adapter = new CoinReferenceAdapter(new ProviderClient({ key: 'test', fetch: mockFetch(JSON.stringify(rows)) }), () => current);
      await expect(adapter.history(btc, '1', true)).rejects.toMatchObject({ code: 'INVALID_PROVIDER_RESPONSE' });
    }
  });

  test('omits empty intervals and older token bars without padding a sparse 24-hour window', async () => {
    const start = +current / 1000;
    const rows = [0, 2, 24].map(h => [start - h * 3600, 2, 2, 2, 2, 0]);
    const fetcher = mockFetch(JSON.stringify({ data: { attributes: { ohlcv_list: rows } }, meta: { base: { address: tesla.mint } } }));
    const adapter = new SolanaTokenAdapter(new ProviderClient({ key: 'test', fetch: fetcher }), () => current);
    const result = await adapter.history(tesla, '1');
    expect(result.window).toMatchObject({ basis: 'candle-start', intervalSeconds: 3600 });
    expect(result.points.map(p => p.at)).toEqual(['2026-12-06T10:00:00.000Z', current.toISOString()]);
    expect(String(fetcher.mock.calls[0]![0])).toContain('ohlcv/hour?aggregate=1&limit=24');
  });
  test('requests one-minute token candles and clips the selected 15-minute window', async () => {
    const end = Math.floor(+current / 60000) * 60000;
    const rows = Array.from({ length: 60 }, (_, index) => [end / 1000 - (59 - index) * 60, 2, 3, 1, 2.5, 10]);
    const fetcher = mockFetch(JSON.stringify({ data: { attributes: { ohlcv_list: rows } }, meta: { base: { address: tesla.mint } } }));
    const history = await new SolanaTokenAdapter(new ProviderClient({ key: 'test', fetch: fetcher }), () => current).history(tesla, '15m');
    expect(history.points).toHaveLength(15);
    expect(history.window).toMatchObject({ range: '15m', intervalSeconds: 60, basis: 'candle-start' });
    expect(history.window?.requestedFrom).toBe('2026-12-06T11:46:00.000Z');
    expect(new URL(String(fetcher.mock.calls[0]![0])).pathname).toContain('/ohlcv/minute');
    expect(String(fetcher.mock.calls[0]![0])).toContain('aggregate=1&limit=60');
  });
  test('coin IDs, exact decimal lexemes, attribution provenance, and separate timestamps', async () => {
    const fetcher = mockFetch('{"bitcoin":{"usd":0.123456789012345678901234,"last_updated_at":1796558390}}');
    const adapter = new CoinReferenceAdapter(new ProviderClient({ key: 'TEST-ONLY-SECRET', fetch: fetcher }), () => current);
    const snapshot = await adapter.price(btc);
    expect(snapshot).toMatchObject({ instrumentId: 'bitcoin', decimalPrice: '0.123456789012345678901234', mint: null, pool: null, sourceKind: 'coin-reference', validationStatus: 'unvalidated', freshnessStatus: 'not-evaluated', retrievedAt: current.toISOString(), lastTradeAt: null });
    expect(snapshot.providerUpdatedAt).not.toBe(snapshot.retrievedAt);
    const [url, options] = fetcher.mock.calls[0]!;
    expect(url).toContain('/simple/price?ids=bitcoin&vs_currencies=usd&include_last_updated_at=true&precision=full');
    expect(url).not.toContain('SECRET');
    expect(options?.headers).toMatchObject({ 'x-cg-pro-api-key': 'TEST-ONLY-SECRET' });
  });
  test.each([undefined, null])('requests last-trade time for the exact mint and preserves unknown time (%s)', async (lastTradeTimestamp) => {
    const fetcher = mockFetch(JSON.stringify({ data: { attributes: { token_prices: { [tesla.mint!]: '351.1200000000000000001' }, last_trade_timestamp: lastTradeTimestamp } } }));
    const adapter = new SolanaTokenAdapter(new ProviderClient({ key: 'test', fetch: fetcher }), () => current);
    const snapshot = await adapter.price(tesla);
    const url = new URL(String(fetcher.mock.calls[0]?.[0]));
    expect(url.pathname).toBe(`/api/v3/onchain/simple/networks/solana/token_price/${tesla.mint}`);
    expect(url.searchParams.get('include_last_trade_timestamp')).toBe('true');
    expect(snapshot).toMatchObject({ mint: tesla.mint, decimalPrice: '351.1200000000000000001', providerUpdatedAt: null, lastTradeAt: null, pool: null, unitBasis: 'raw-token', sourceId: 'coingecko:solana-provider-routed-token' });
    expect(snapshot.retrievedAt).toBe(current.toISOString());
  });
  test('records the provider last-trade time separately from retrieval and update times', async () => {
    const fetcher = mockFetch(JSON.stringify({ data: { attributes: { token_prices: { [tesla.mint!]: '350' }, last_trade_timestamp: { [tesla.mint!]: 1796558390 } } } }));
    const s = await new SolanaTokenAdapter(new ProviderClient({ key: 'test', fetch: fetcher }), () => current).price(tesla);
    expect(s).toMatchObject({ lastTradeAt: '2026-12-06T11:59:50.000Z', providerUpdatedAt: null, retrievedAt: current.toISOString() });
  });
  test.each(['0', '-1', 'null', '"NaN"', '"Infinity"', '1e100000'])('rejects invalid price %s without substitution', async (usd) => {
    const fetcher = mockFetch(`{"bitcoin":{"usd":${usd}}}`);
    await expect(new CoinReferenceAdapter(new ProviderClient({ key: 'test', fetch: fetcher })).price(btc)).rejects.toMatchObject({ code: 'INVALID_PROVIDER_RESPONSE' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  test('missing/wrong identity does not fall back by symbol, coin aggregate or wrapped SOL', async () => {
    const fetcher = mockFetch('{"lookalike-bitcoin":{"usd":10}}');
    await expect(new CoinReferenceAdapter(new ProviderClient({ key: 'test', fetch: fetcher })).price(btc)).rejects.toMatchObject({ code: 'INVALID_PROVIDER_RESPONSE' });
    expect(fetcher).toHaveBeenCalledTimes(1);
    await expect(new SolanaTokenAdapter(new ProviderClient({ key: 'test', fetch: fetcher })).price(btc)).rejects.toMatchObject({ code: 'INVALID_PROVIDER_RESPONSE' });
    expect(candidates.find((v) => v.id === 'solana')).toMatchObject({ mint: null, sourcePattern: 'coin-reference', unitBasis: 'native-SOL' });
  });
  test('historical source returns only actual available candles, gaps unfilled, compatibility unresolved', async () => {
    const fetcher = mockFetch(JSON.stringify({ data: { attributes: { ohlcv_list: [[1796428800, 5, 6, 4, 5.5, 10], [1796256000, 4, 5, 3, 4.5, 20]] } }, meta: { base: { address: tesla.mint } } }));
    const history = await new SolanaTokenAdapter(new ProviderClient({ key: 'test', fetch: fetcher }), () => current).history(tesla);
    expect(history.points).toHaveLength(2);
    expect(history.points[0]).toMatchObject({ price: '4.5', open: '4', high: '5', low: '3' });
    expect(history.coverage).toMatchObject({ gaps: 'not-filled', complete: false });
    expect(history.priceSourceCompatibility).toBe('needs-manual-verification');
    expect(history.pool).toBeNull();
    expect(fetcher.mock.calls[0]?.[0]).toContain('include_empty_intervals=false');
  });
  test('history base identity must match; no fabricated price history', async () => {
    const fetcher = mockFetch('{"data":{"attributes":{"ohlcv_list":[]}},"meta":{"base":{"address":"wrong-mint"}}}');
    await expect(new SolanaTokenAdapter(new ProviderClient({ key: 'test', fetch: fetcher })).history(tesla)).rejects.toMatchObject({ code: 'INVALID_PROVIDER_RESPONSE' });
  });
  test('empty coin history honestly has no coverage', async () => {
    const fetcher = mockFetch('{"prices":[]}');
    const history = await new CoinReferenceAdapter(new ProviderClient({ key: 'test', fetch: fetcher })).history(btc);
    expect(history.coverage).toMatchObject({ from: null, to: null, complete: false });
    expect(history.points).toEqual([]);
  });
  test('shares the cached one-day coin series across sub-day filters', async () => {
    const t = Date.now() - 60000;
    const upstream = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ prices: [[t, 10]], total_volumes: [[t, 8000]] }));
    try {
      const service = new MarketService({ value: parseConfig({ NODE_ENV: 'test', COINGECKO_PRO_API_KEY: 'fixture' }) }, {} as Database);
      const [short, longer] = await Promise.all([service.history('bitcoin', '15m'), service.history('bitcoin', '1h')]);
      expect(short.history.window?.range).toBe('15m');
      expect(longer.history.window?.range).toBe('1h');
      expect(upstream).toHaveBeenCalledTimes(1);
    } finally { upstream.mockRestore(); }
  });
  test('authenticated identity check cross-checks ID and mint, not ticker', async () => {
    const fetcher = mockFetch(JSON.stringify({ id: tesla.id, platforms: { solana: tesla.mint } }));
    await expect(checkIdentity(new ProviderClient({ key: 'test', fetch: fetcher }), tesla)).resolves.toEqual({ id: tesla.id, mint: tesla.mint });
    const wrong = mockFetch(JSON.stringify({ id: tesla.id, platforms: { solana: 'wrong' } }));
    await expect(checkIdentity(new ProviderClient({ key: 'test', fetch: wrong }), tesla)).rejects.toMatchObject({ code: 'INVALID_PROVIDER_RESPONSE' });
  });
});

describe('bounded provider failure/cache/quota behavior', () => {
  test('successful endpoint coverage cannot hide missing timestamps or outstanding review gates', () => {
    expect(overallValidationStatus(['passed', 'passed', 'failed', 'needs manual verification'])).toBe('failed');
    expect(overallValidationStatus(['passed', 'needs manual verification'])).toBe('needs manual verification');
    expect(overallValidationStatus(['not checked', 'needs manual verification'])).toBe('not checked');
    expect(overallValidationStatus([])).toBe('not checked');
  });
  test('no key performs no network call', async () => {
    const fetcher = mockFetch('{}');
    await expect(new ProviderClient({ fetch: fetcher }).get('/simple/price')).rejects.toMatchObject({ code: 'PROVIDER_NOT_CONFIGURED' });
    expect(fetcher).not.toHaveBeenCalled();
  });
  test('timeout aborts a pending request and never loops', async () => {
    const fetcher = jest.fn((_input: string | URL | Request, init?: RequestInit) => new Promise<Response>((_resolve, reject) => { init?.signal?.addEventListener('abort', () => reject(new Error('private network error'))); }));
    await expect(new ProviderClient({ key: 'test', timeoutMs: 10, fetch: fetcher }).get('/simple/price')).rejects.toMatchObject({ code: 'PROVIDER_TIMEOUT' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  test('429 has one bounded retry, then respects cooldown', async () => {
    let now = 0;
    const fetcher = mockFetch('SECRET-UPSTREAM-BODY', 429, { 'retry-after': '1' });
    const sleep = jest.fn(async (ms: number) => { now += ms; });
    const client = new ProviderClient({ key: 'SECRET-KEY', fetch: fetcher, now: () => now, sleep });
    await expect(client.get('/simple/price')).rejects.toMatchObject({ code: 'UPSTREAM_RATE_LIMITED' });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
    await expect(client.get('/simple/price')).rejects.toMatchObject({ code: 'UPSTREAM_RATE_LIMITED' });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  test('long retry-after does not hold a queue or hammer the provider', async () => {
    const fetcher = mockFetch('', 429, { 'retry-after': '120' }), sleep = jest.fn(async () => {});
    await expect(new ProviderClient({ key: 'test', fetch: fetcher, sleep }).get('/simple/price')).rejects.toMatchObject({ code: 'UPSTREAM_RATE_LIMITED' });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });
  test('a later concurrent rate limit cannot shorten an outstanding cooldown', async () => {
    let now = 0;
    const send: ((response: Response) => void)[] = [];
    const fetcher = mockFetch('{}')
      .mockImplementationOnce(() => new Promise<Response>((resolve) => send.push(resolve)))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => send.push(resolve)));
    const client = new ProviderClient({ key: 'test', fetch: fetcher, now: () => now });
    const first = expect(client.get('/first')).rejects.toMatchObject({ code: 'UPSTREAM_RATE_LIMITED' });
    const second = expect(client.get('/second')).rejects.toMatchObject({ code: 'UPSTREAM_RATE_LIMITED' });
    await Promise.resolve();
    expect(fetcher).toHaveBeenCalledTimes(2);
    send[0]!(new Response(null, { status: 429, headers: { 'retry-after': '120' } }));
    await first;

    now = 30_000;
    send[1]!(new Response(null, { status: 429, headers: { 'retry-after': '60' } }));
    await second;

    now = 90_000;
    await expect(client.get('/later')).rejects.toMatchObject({ code: 'UPSTREAM_RATE_LIMITED' });
    expect(fetcher).toHaveBeenCalledTimes(2);

    now = 120_000;
    await expect(client.get('/later')).resolves.toEqual({});
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
  test('non-JSON, oversized and denied responses are safe unavailable results', async () => {
    for (const [text, status, code, bytes] of [
      ['not JSON: SECRET', 200, 'INVALID_PROVIDER_RESPONSE', 100],
      ['{"a":"' + 'x'.repeat(100) + '"}', 200, 'INVALID_PROVIDER_RESPONSE', 10],
      ['SECRET-ACCESS-DENIED', 403, 'PROVIDER_ACCESS_DENIED', 100]
    ] as const) {
      try { await new ProviderClient({ key: 'SECRET', fetch: mockFetch(text, status), maxResponseBytes: bytes }).get('/simple/price'); throw new Error('Expected rejection'); }
      catch (error) { expect(error).toMatchObject({ code }); expect(String(error)).not.toContain('SECRET'); }
    }
  });
  test('network concurrency and waiting queue are bounded', async () => {
    let active = 0, maximum = 0;
    const release: (() => void)[] = [];
    const fetcher = jest.fn(async (_input: string | URL | Request, _init?: RequestInit) => {
      active++; maximum = Math.max(maximum, active);
      await new Promise<void>((resolve) => release.push(resolve));
      active--; return new Response('{}');
    });
    const client = new ProviderClient({ key: 'test', fetch: fetcher, maxConcurrent: 1, maxQueue: 1 });
    const first = client.get('/first'), second = client.get('/second');
    await expect(client.get('/third')).rejects.toMatchObject({ code: 'PROVIDER_BUSY' });
    release.shift()?.();
    await first;
    // second is now admitted; allow its fetch to reach its await.
    await Promise.resolve();
    release.shift()?.();
    await second;
    expect(maximum).toBe(1);
  });
  test('cache coalesces simultaneous refreshes, enforces capacity, isolates mutations and retries failures', async () => {
    let now = 0;
    const cache = new BoundedCache(2, 1000, () => now);
    const load = jest.fn(async () => ({ price: '5', providerUpdatedAt: 'original-provider-time' }));
    const [a, b] = await Promise.all([cache.get('a', load), cache.get('a', load)]);
    expect(load).toHaveBeenCalledTimes(1);
    a.price = '0';
    expect(b.price).toBe('5');
    await cache.get('b', load); await cache.get('c', load);
    expect(cache.size).toBe(2);
    now = 1001;
    expect((await cache.get('c', load)).providerUpdatedAt).toBe('original-provider-time');
    expect(load).toHaveBeenCalledTimes(4);
    const failure = jest.fn(async () => { throw new Error('outage'); });
    await expect(cache.get('failure', failure)).rejects.toThrow('outage');
    await expect(cache.get('failure', failure)).rejects.toThrow('outage');
    expect(failure).toHaveBeenCalledTimes(2);
  });
});
