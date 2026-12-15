import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { replayCatalogSchema, replayHistorySchema, replayResultSchema, type ReplayHistory, type ReplayScenario } from '@fledge/contracts';
import { AppModule } from '../src/app.module';
import { configureApp, createAdapter } from '../src/bootstrap';
import { AppConfig, parseConfig } from '../src/platform/config';
import { Clock } from '../src/modules/trading/runtime';
import { LabService } from '../src/modules/replay/lab.service';
import { rayReplaySource } from '../src/modules/replay/ray-market';

const root = '/api/v1/replay/lab';
const origin = 'https://fledge.example';
const start = Date.UTC(2026, 11, 1), day = 86400000;
const historyUrl = (id: string, days = '7') => `${root}/instruments/${id}/history?days=${days}`;
function scenario(history: ReplayHistory): ReplayScenario {
  return { contractVersion: '1', instrumentId: history.instrument.id, days: history.coverage.days,
    openingId: history.observations[0]!.id, comparisonId: history.observations[1]!.id,
    startingCashUsd: '100', openingBuyUsd: '20', limitPercent: '25', amountUsd: '5' };
}

describe('stateless Market Replay Lab over HTTP (deterministic provider transport)', () => {
  let app: NestFastifyApplication, now: number, prices: string[], upstream: jest.SpiedFunction<typeof fetch>;
  let rejected = false, badMint = false, badQuote = false;
  const jito = { id: 'jito-governance-token', symbol: 'JTO', mint: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL', pool: '93MjUKNKxazKmgS3GBX2Gj2BttEjJUyi7NYeyDHdHSc2' };
  beforeAll(async () => {
    upstream = jest.spyOn(globalThis, 'fetch').mockImplementation(async input => {
      const url = new URL(String(input));
      if (rejected) return new Response('', { status: 403 });
      if (url.pathname.includes('/pools/')) {
        const coin = url.pathname.includes(jito.pool) ? jito : url.pathname.includes(rayReplaySource.pool)
          ? { id: 'raydium', symbol: 'RAY', mint: rayReplaySource.mint }
          : { id: 'jupiter-exchange-solana', symbol: 'JUP', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN' };
        return Response.json({ meta: {
          base: { address: badMint ? coin.mint.toLowerCase() : coin.mint, symbol: coin.symbol, coingecko_coin_id: coin.id },
          quote: { address: badQuote ? rayReplaySource.quoteMint.toLowerCase() : rayReplaySource.quoteMint, symbol: 'USDC', coingecko_coin_id: 'usd-coin' }
        }, data: { attributes: { ohlcv_list: [0, 2, 7].map(i => [(start + i * day) / 1000, 2, 5, 1, 2 + i % 3, 50]) } } });
      }
      return Response.json({ prices: prices.map((price, i) => [start + i * day, price]) });
    });
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AppConfig).useValue({ value: parseConfig({ NODE_ENV: 'test', ALLOWED_ORIGINS: origin, COINGECKO_PRO_API_KEY: 'test' }) })
      .overrideProvider(Clock).useValue({ now: () => new Date(now) }).compile();
    app = module.createNestApplication<NestFastifyApplication>(createAdapter(), { logger: false });
    await configureApp(app);
  });
  beforeEach(() => {
    now = (now || start + 7 * day) + 16 * 60000;
    prices = ['4', '8', '2', '4', '1', '3', '6'];
    rejected = badMint = badQuote = false;
  });
  afterAll(async () => { upstream.mockRestore(); await app?.close(); });
  const read = async (id = 'bitcoin') => replayHistorySchema.parse((await app.inject(historyUrl(id))).json());
  const send = (payload: object) => app.inject({ method: 'POST', url: `${root}/preview`, headers: { origin }, payload });
  const preview = async (s: ReplayScenario) => replayResultSchema.parse((await send(s)).json());

  test('Markets and Lab agree on the verified replay set, with unit blockers for every equity', async () => {
    const catalog = replayCatalogSchema.parse((await app.inject(`${root}/instruments`)).json());
    const markets = (await app.inject('/api/v1/instruments')).json().instruments;
    expect(markets.map((m: { id: string; replayEnabled: boolean }) => [m.id, m.replayEnabled])).toEqual(catalog.instruments.map(i => [i.id, i.eligible]));
    expect(catalog.instruments.filter(i => i.eligible).map(i => i.symbol)).toEqual([
      'BTC', 'ETH', 'SOL', 'JUP', 'RAY', 'JTO', 'ORCA', 'KMNO', 'PYTH', 'RENDER', 'HNT', 'W', 'GRASS', 'IO', 'MET', 'PUMP',
      'DBR', 'MPLX', 'NOS', 'TNSR', 'MNDE', 'ME', 'ATLAS', 'POLIS', 'PRCL', 'ACS', 'AUDIO', 'LINK', 'DOGE'
    ]);
    const pools = new Set<string>();
    for (const i of catalog.instruments.filter(i => i.eligible)) {
      expect(i.days).toEqual(['7', '30', '90']);
      if (i.source.kind === 'pool-close') {
        expect(i.source.quoteMint).toBe(rayReplaySource.quoteMint);
        expect(markets.find((m: { id: string }) => m.id === i.id)).toMatchObject({ mint: i.source.mint, network: 'solana', sourcePattern: 'solana-token', unitBasis: 'raw-token' });
        pools.add(i.source.pool);
      }
    }
    expect(pools.size).toBe(24);
    for (const i of catalog.instruments.filter(i => !i.eligible)) {
      expect(i.reason).toBe('UNIT_HISTORY_UNVERIFIED');
      expect((await app.inject(historyUrl(i.id))).statusCode).toBe(422);
    }
    for (const url of [historyUrl('unknown'), historyUrl('bitcoin', '8'), `${historyUrl('bitcoin')}&from=2026-02-30`]) {
      expect((await app.inject(url)).statusCode).toBe(400);
    }
    expect(upstream).not.toHaveBeenCalled();
  });
  test('shared in-flight reads, exact coverage and stable IDs across refreshes; changed quotes fail closed', async () => {
    const [a, b] = await Promise.all([read(), read()]);
    expect(a).toEqual(b);
    expect(a.coverage).toMatchObject({ status: 'complete', from: '2026-12-01', to: '2026-12-07', missing: [] });
    expect(a.observations[0]).toMatchObject({ completed: null, periodEnd: null });
    expect(a.instrument.source).toMatchObject({ pool: null, mint: null });
    expect(upstream).toHaveBeenCalledTimes(1);
    expect(String(upstream.mock.calls[0]![0])).toContain(`/coins/bitcoin/market_chart/range?vs_currency=usd&from=${start / 1000}&to=${(start + 7 * day) / 1000 - 1}&interval=daily`);
    now += 16 * 60000;
    expect((await read()).observations).toEqual(a.observations);
    prices[1] = '9';
    now += 16 * 60000;
    expect((await send(scenario(a))).json()).toMatchObject({ code: 'REPLAY_OBSERVATION_CHANGED' });
    expect(upstream).toHaveBeenCalledTimes(3);
  });
  test.each(['jupiter-exchange-solana', 'raydium', jito.id])('pins both mints and the exact %s pool; omits in-progress and missing days', async id => {
    const h = await read(id);
    if (id === jito.id) expect(h.instrument.source).toMatchObject({ mint: jito.mint, pool: jito.pool, quoteSymbol: 'USDC' });
    expect(h.coverage).toMatchObject({ status: 'partial', missing: ['2026-12-02', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'] });
    expect(String(upstream.mock.calls[0]![0])).toContain(`/pools/${h.instrument.source.pool}/ohlcv/day?aggregate=1&before_timestamp=${(start + 7 * day) / 1000 - 1}`);
    expect(h.observations[1]).toMatchObject({ completed: true, periodEnd: '2026-12-04T00:00:00.000Z' });
    expect((await preview(scenario(h))).before.holdingValueUsd).toBe('40');
    expect(upstream).toHaveBeenCalledTimes(1);
  });
  test.each(['chainlink', 'dogecoin'])('%s uses midnight samples in guest previews without a mint or close', async id => {
    const h = await read(id);
    expect(String(upstream.mock.calls[0]![0])).toContain(`/coins/${id}/market_chart/range?vs_currency=usd`);
    expect(h.instrument.source).toMatchObject({ kind: 'coin-sample', network: null, mint: null, pool: null, unitBasis: 'coin' });
    expect(h.observations[1]).toMatchObject({ completed: null, periodEnd: null, at: '2026-12-02T00:00:00.000Z' });
    expect(await preview(scenario(h))).toMatchObject({ initial: { units: '5', cashUsd: '80' }, before: { units: '5', cashUsd: '80', holdingValueUsd: '40' } });
  });
  test('the right JTO base does not excuse a mismatched USDC mint', async () => {
    badQuote = true;
    expect((await app.inject(historyUrl(jito.id))).json().code).toBe('INVALID_PROVIDER_RESPONSE');
    expect(upstream).toHaveBeenCalledTimes(1);
  });
  test('rejects an incompatible pool and preserves upstream denial without retry storms', async () => {
    badMint = true;
    expect((await app.inject(historyUrl('raydium'))).json().code).toBe('INVALID_PROVIDER_RESPONSE');
    rejected = true;
    for (let i = 0; i < 2; i++) expect((await app.inject(historyUrl('ethereum'))).json().code).toBe('PROVIDER_ACCESS_DENIED');
    expect(upstream).toHaveBeenCalledTimes(2);
  });
  test('insufficient history is explicit, never filled', async () => {
    prices = ['123'];
    expect((await read('ethereum')).coverage.status).toBe('insufficient');
    prices = [];
    expect((await read('dogecoin')).coverage).toMatchObject({ from: null, to: null, status: 'insufficient' });
  });
  test('only choices are accepted; wrong markets, reversed dates and supplied prices cannot be used', async () => {
    const s = scenario(await read());
    for (const extra of [{ priceUsd: '5' }, { date: 'invalid' }, { openingBuyUsd: '101' }, { comparisonId: s.openingId },
      { openingId: s.comparisonId, comparisonId: s.openingId }, { amountUsd: 0 }, { limitPercent: '0' }]) {
      expect((await send({ ...s, ...extra })).statusCode).toBe(400);
    }
    expect((await send({ ...s, instrumentId: 'solana' })).statusCode).toBe(409);
  });
  test('a rise can breach the cap before buying; a fall changes value, not units or cash', async () => {
    const h = await read('solana'), s = scenario(h);
    expect(await preview(s)).toMatchObject({ initial: { units: '5', cashUsd: '80', allocationPercent: '20', portfolioValueUsd: '100' },
      before: { portfolioValueUsd: '120', units: '5' }, priceChangePercent: '100', portfolioChangeUsd: '20',
      alreadyOverLimit: true, maxAllowedBuyUsd: '0.00', purchase: { allowed: false, reason: 'MAX_ALLOCATION' } });
    expect(await preview({ ...s, comparisonId: h.observations[2]!.id, amountUsd: '12.50' })).toMatchObject({
      before: { holdingValueUsd: '10', cashUsd: '80', units: '5', portfolioValueUsd: '90' }, priceChangePercent: '-50', portfolioChangeUsd: '-10',
      maxAllowedBuyUsd: '12.50', purchase: { allowed: true, unitsBought: '6.25', after: { allocationPercent: '25' } } });
    expect(await preview({ ...s, comparisonId: h.observations[3]!.id, amountUsd: '5.01' })).toMatchObject({
      priceChangePercent: '0', portfolioChangeUsd: '0', availableAllocationPercent: '5', maxAllowedBuyUsd: '5.00', purchase: { reason: 'MAX_ALLOCATION' } });
    expect(await preview({ ...s, limitPercent: '100', amountUsd: '80.01' })).toMatchObject({ maxAllowedBuyUsd: '80.00', purchase: { reason: 'INSUFFICIENT_CASH', after: null } });
    expect(await preview({ ...s, amountUsd: undefined, openingBuyUsd: '100' })).toMatchObject({ maxAllowedBuyUsd: '0.00', purchase: null });
    expect(upstream).toHaveBeenCalledTimes(1);
  });
  test('long decimal prices and tiny units retain sub-cent changes', async () => {
    prices = ['3', '3.0000000000000000000000000000000000000000000000000000000000000001'];
    const lab = app.get(LabService);
    const result = await lab.preview(scenario(await read()));
    expect(result.initial.units).toBe('6.666666666666');
    expect(result.portfolioChangeUsd).toBe(`0.${'0'.repeat(63)}6666666666666`);
    prices = ['0.00000000000000000000000001', '0.00000000000000000000000002'];
    const tiny = await lab.preview(scenario(await read('ethereum')));
    expect(tiny.before.holdingValueUsd).toBe('40');
    expect(tiny.initial.units).toBe(`2${'0'.repeat(27)}`);
  });
});
