import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ApiError } from '../src/lib/api.ts';
import { displayValue, getObservations, labPreview, replayContext, replayReturn, replayScenarioSchema, type ReplayHistory } from '../src/lib/replay.ts';
import { attribution } from '../../../packages/contracts/src/market.ts';

const signal = new AbortController().signal;
const history: ReplayHistory = {
  contractVersion: '1', currency: 'USD', resolution: 'daily', attribution, retrievedAt: '2026-12-08T00:00:00.000Z',
  instrument: { id: 'bitcoin', name: 'Bitcoin', symbol: 'BTC', eligible: true, days: ['7'],
    source: { kind: 'coin-sample', sourceId: 'coingecko:coin-market-chart:daily', mint: null, pool: null, network: null, unitBasis: 'coin' } },
  coverage: { days: '7', requestedFrom: '2026-12-01', requestedTo: '2026-12-07', from: '2026-12-01', to: '2026-12-07', missing: [], status: 'complete' },
  observations: Array.from({ length: 7 }, (_, i) => ({ id: crypto.randomUUID(), date: `2026-12-0${i + 1}`, at: `2026-12-0${i + 1}T00:00:00.000Z`,
    completed: null, periodEnd: null, priceUsd: '10.123456789123456789' }))
};
const scenario = {
  contractVersion: '1', instrumentId: 'bitcoin', days: '7', openingId: history.observations[0]!.id, comparisonId: history.observations[1]!.id,
  startingCashUsd: '100', openingBuyUsd: '20', limitPercent: '25', amountUsd: '2.52'
} as const;
const invalid = (e: unknown) => e instanceof ApiError && e.code === 'INVALID_RESPONSE';

describe('Market Replay Lab boundary', () => {
  it('preserves fractional prices and rejects a missing day hidden by complete coverage', async t => {
    const reply = structuredClone(history);
    t.mock.method(globalThis, 'fetch', async () => Response.json(reply));
    assert.deepEqual(await getObservations(history.instrument, '7', signal), history);
    reply.observations.splice(1, 1);
    await assert.rejects(getObservations(history.instrument, '7', signal), invalid);
  });
  it('sends only scenario choices, omits cookies and rejects a different returned price or amount', async t => {
    const valuation = { cashUsd: '80', units: '2', portfolioValueUsd: '100', allocationPercent: '20', holdingValueUsd: '20' };
    const result = { scenario: { ...scenario, amountUsd: '2.51' }, opening: { ...history.observations[0]! }, comparison: history.observations[1]!,
      initial: valuation, before: valuation, openingResidualUsd: '0', priceChangePercent: '0', portfolioChangeUsd: '0', alreadyOverLimit: false,
      availableAllocationPercent: '5', maxAllowedBuyUsd: '5.00', purchase: { reason: null, allowed: true, unitsBought: '1', after: valuation, roundingResidualUsd: '0' },
      unitScale: 12, modeledFeesAndSlippage: false, attribution };
    t.mock.method(globalThis, 'fetch', async (_url: string, options: RequestInit) => {
      assert.equal(options.credentials, 'omit');
      assert.deepEqual(JSON.parse(String(options.body)), scenario);
      return Response.json(result);
    });
    await assert.rejects(labPreview(history, scenario, signal), invalid);
    result.scenario.amountUsd = scenario.amountUsd;
    result.opening.priceUsd = '12';
    await assert.rejects(labPreview(history, scenario, signal), invalid);
    result.opening.priceUsd = history.observations[0]!.priceUsd;
    assert.deepEqual(await labPreview(history, scenario, signal), result);
  });
  it('bounds exact cent inputs and keeps allocation rejections visible', () => {
    for (const amountUsd of ['1.001', '0', '1e2', '-0.50', '1000000.01', 5]) assert.equal(replayScenarioSchema.safeParse({ ...scenario, amountUsd }).success, false);
    assert.equal(replayScenarioSchema.safeParse({ ...scenario, openingBuyUsd: '100.01' }).success, false);
    assert.equal(replayScenarioSchema.safeParse({ ...scenario, startingCashUsd: '1000000.00' }).success, true);
    assert.equal(displayValue('25.00339999999999999999', false), '25.0034%');
    assert.equal(displayValue('27.40390001', false), '27.4039%');
    assert.equal(displayValue('999999999999999999.995'), '$1,000,000,000,000,000,000.00');
  });
  it('keeps a known source context and rejects unrelated return links', () => {
    const markets = replayContext('');
    assert.equal(replayReturn(replayContext(markets, 'bitcoin'), 'raydium').to, '/explore');
    assert.equal(replayReturn('?from=/explore/solana', 'bitcoin').to, '/explore/solana');
    assert.equal(replayReturn('?from=/learn/crypto/missions/solana-pools', 'raydium').label, 'Back to mission');
    for (const from of ['//example.org', '/account', '/explore/unknown', '/learn/crypto/attempts/stranger']) {
      assert.equal(replayReturn(`?from=${from}`, 'ethereum').to, '/explore/ethereum');
    }
  });
});
