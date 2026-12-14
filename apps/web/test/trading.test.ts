import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { noRules, practiceNumeric, practicePolicy, practiceSource } from '@fledge/simulation-core';
import { capabilities } from '../src/lib/capabilities.ts';
import { estimateUnits, isUsdAmountInput } from '../src/lib/decimal.ts';
import { accountPractice, definiteRejection, describeDisabledReasons, mapTradeError, parsePreview, pendingConfirmation, TradeApiError } from '../src/lib/trading.ts';

const id = crypto.randomUUID(), accountId = crypto.randomUUID();
const scope = { accountId, signal: new AbortController().signal, expire: () => assert.fail('unexpected expiry') };
const command = { contractVersion: '1', action: 'buy', instrumentId: 'bitcoin', amountUsd: '10.00', closePosition: false, privateContent: { reason: 'learn', note: 'private text' } } as const;
const now = Date.now();
const snapshot = { ...practiceSource('bitcoin')!, snapshotId: crypto.randomUUID(), instrumentId: 'bitcoin', decimalPrice: '5', currency: 'USD',
  validationStatus: 'validated', freshnessStatus: 'eligible', providerUpdatedAt: new Date(now - 1000).toISOString(), retrievedAt: new Date(now).toISOString(), lastTradeAt: null, policyVersion: practicePolicy.freshness.version } as const;
const trade = { roundId: id, previewId: crypto.randomUUID(), contractVersion: '1', action: 'buy', instrumentId: 'bitcoin', amountUsd: '10', acceptedPrice: '5', units: '2', resultingCash: '90',
  snapshot, simulated: true, modeledFeesAndSlippage: false, roundingResidualUsd: '0', basisRemovedUsd: '0', realizedPnlUsd: '0', policyVersion: practiceNumeric.version };
const preview = { ...trade, closePosition: false, position: { instrumentId: 'bitcoin', units: '2', remainingBasisUsd: '10', realizedPnlUsd: '0', unitBasisVersion: snapshot.unitBasisVersion },
  expiresAt: new Date(now + 30000).toISOString(), ruleOutcomes: ['MAX_ALLOCATION'], stateVersion: 0, rules: noRules, resultingAllocationPercent: '10' };
const receipt = { ...trade, receiptId: crypto.randomUUID(), filledAt: new Date(now).toISOString() };

describe('practice boundaries', () => {
  it('requires both registration and an eligible current quote', () => {
    const item = { id: 'bitcoin', name: 'Bitcoin', symbol: 'BTC', classification: 'crypto-market-reference' as const, sourcePattern: 'coin-reference' as const,
      unitBasis: 'coin', network: null, mint: null, caveat: 'coin-wide', tradeEnabled: true, valuationEnabled: true, browseEnabled: true, replayEnabled: true, validationStatus: 'validated' as const, disabledReasons: [] };
    const quote = { snapshot, tradeEnabled: true, valuationEnabled: true, disabledReasons: [], attribution: { label: 'test', url: 'https://www.coingecko.com/' } };
    assert.equal(capabilities.canReview(item, quote), true);
    assert.equal(capabilities.canReview(item, null), false);
    assert.equal(capabilities.canReview({ ...item, validationStatus: 'unvalidated' }, quote), false);
    assert.equal(capabilities.canReview({ ...item, tradeEnabled: false }, quote), false);
    assert.equal(capabilities.canReview(item, { ...quote, snapshot: { ...snapshot, providerUpdatedAt: new Date(now - 90000).toISOString() } }), false);
  });
  it('uses estimates for display only', () => {
    assert.equal(estimateUnits('10', '98420.15'), '0.0001016');
    assert.equal(estimateUnits('25', '2.50'), '10');
    assert.equal(estimateUnits('10', '0'), null);
    assert.equal(estimateUnits('abc', '2'), null);
    assert.equal(isUsdAmountInput('10.50'), true);
    for (const input of ['10.505', '-5', '']) assert.equal(isUsdAmountInput(input), false);
  });
  it('keeps every preview field, rejects wrong identities, bad money, source, expiry and private fields', () => {
    assert.deepEqual(parsePreview(preview, id, command), preview);
    for (const change of [{ roundId: crypto.randomUUID() }, { action: 'sell' }, { instrumentId: 'ethereum' }, { resultingCash: 90 }, { amountUsd: '20' },
      { snapshot: { ...snapshot, mint: 'other' } }, { expiresAt: new Date(now + 100000).toISOString() }, { privateContent: command.privateContent }]) {
      assert.throws(() => parsePreview({ ...preview, ...change }, id, command));
    }
  });
  it('reuses only the saved preview/key after an interrupted response and checks the receipt', async t => {
    const pair = { previewId: trade.previewId, key: crypto.randomUUID(), roundId: id };
    const saved = pendingConfirmation(JSON.stringify({ ...pair, note: 'ignored' }))!;
    assert.deepEqual(saved, pair);
    assert.throws(() => pendingConfirmation('{"key":"invalid"}'));
    let attempts = 0;
    const bodies: unknown[] = [];
    t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
      bodies.push([url, new Headers(init.headers).get('x-practice-account'), new Headers(init.headers).get('idempotency-key'), init.body]);
      if (++attempts === 1) throw new TypeError();
      return Response.json(attempts === 2 ? receipt : { ...receipt, roundId: crypto.randomUUID() });
    });
    const client = accountPractice(scope);
    await assert.rejects(client.confirm(pair), { uncertain: true });
    assert.deepEqual(await client.confirm(saved), receipt);
    assert.deepEqual(bodies[0], bodies[1]);
    assert.deepEqual(bodies[0], [`/api/v1/trade-previews/${pair.previewId}/confirm`, accountId, pair.key, '{"contractVersion":"1"}']);
    await assert.rejects(client.confirm(saved), { code: 'INVALID_RESPONSE', uncertain: true });
  });
  it('rejects wrong round details and keeps repeating averages and incomplete observations intact', async t => {
    const round = { roundId: id, cash: '90', startingCash: '100', rules: noRules, stateVersion: 1, ruleVersion: 0, paused: false, pauseReason: null,
      policyVersion: practiceNumeric.version, status: 'active' as const, createdAt: new Date(now).toISOString(), archivedAt: null };
    const data = { round, positions: [{ ...preview.position, averageCostUsd: `5.${'3'.repeat(64)}` }], observation: { roundId: id, roundVersion: 1, observedAt: round.createdAt,
      observationId: crypto.randomUUID(), policyVersion: round.policyVersion, snapshots: [], valuation: { cash: '90', status: 'incomplete', totalValue: null, roundPnlUsd: null, returnPercent: null, realizedPnlUsd: '0', missingInstruments: ['bitcoin'], holdings: [] } } };
    t.mock.method(globalThis, 'fetch', async (_path: string, init: RequestInit) => Response.json(init.method === 'POST' ? { contractVersion: '1', result: data } : data));
    const client = accountPractice(scope);
    assert.deepEqual(await client.observe(round), data);
    await assert.rejects(client.detail(crypto.randomUUID()), { code: 'INVALID_RESPONSE' });
  });
  it('translates domain failures without trusting raw provider messages', () => {
    for (const [code, pattern] of [['INSUFFICIENT_CASH', /Not enough/], ['PRICE_STALE', /too old/], ['RULE_BLOCKED', /rules/], ['LOSS_PAUSED', /paused/], ['PREVIEW_EXPIRED', /expired/], ['PREVIEW_INVALIDATED', /changed/]] as const) {
      assert.match(mapTradeError(new TradeApiError(409, code, 'raw')), pattern);
    }
    assert.match(describeDisabledReasons(['OPEN-02_UNIT_VALIDATION'])[0]!, /splits/);
    assert.deepEqual(describeDisabledReasons([]), describeDisabledReasons(['UNKNOWN']));
    assert.match(mapTradeError(new TradeApiError(403, 'ORIGIN_NOT_ALLOWED', 'raw')), /address/);
    assert.equal(definiteRejection(new TradeApiError(409, 'RETRY_REQUIRED', 'raw')), false);
    assert.equal(definiteRejection(new TradeApiError(409, 'PREVIEW_EXPIRED', 'raw')), true);
  });
  it('reads old and current observations together without promoting the old shape to a current valuation', async t => {
    const common = { roundId: id, roundVersion: 1, observedAt: new Date(now).toISOString(), snapshots: [snapshot] };
    const old = { ...common, observationId: crypto.randomUUID(), policyVersion: 'previous', valuation: {
      status: 'complete', cash: '90', totalValue: '100', holdingsValue: '10', realizedPnlUsd: '0', unrealizedPnlUsd: '0', roundPnlUsd: '0',
      returnPercent: '0', holdings: [{ instrumentId: 'bitcoin', valueUsd: '10', allocationPercent: `9.${'9'.repeat(140)}` }]
    } };
    const current = { ...common, observationId: crypto.randomUUID(), policyVersion: practiceNumeric.version, valuation: {
      ...old.valuation, holdings: [{ ...old.valuation.holdings[0], allocationPercent: '10', unrealizedPnlUsd: '0' }]
    } };
    const page = { contractVersion: '1', observations: [current, old], nextCursor: null };
    t.mock.method(globalThis, 'fetch', async () => Response.json(page));
    const client = accountPractice(scope);
    assert.deepEqual(await client.observations(id), page);
    old.policyVersion = practiceNumeric.version;
    await assert.rejects(client.observations(id), { code: 'INVALID_RESPONSE' });
  });
});
