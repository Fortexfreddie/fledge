import Decimal from 'decimal.js';
import { averageCost, calculateTrade, noRules, shouldLatchPause, snapshotEligibility, validateAmount, valuePortfolio, type Portfolio } from '../src';
import { historicalReplaySnapshotSchema, snapshotSchema, type HistoricalReplaySnapshot, type ReferenceSnapshot, type Rules, type SnapshotSet, type TradeCommand } from '@fledge/contracts';
import { TEST_ONLY_FIXTURE_POLICY as policy } from './fixture-policy';
import { fixtureSnapshot, FIXTURE_NOW as now, trade } from './fixtures';

const D = Decimal.clone({ precision: policy.numeric.calculationPrecision });

function portfolio(): Portfolio { return { startingCash: '100', cash: '100', positions: [], paused: false }; }
function fill(p: Portfolio, command: TradeCommand, snapshot: ReferenceSnapshot, rules: Rules = noRules, data: SnapshotSet = { [snapshot.instrumentId]: snapshot }) {
  const result = calculateTrade(p, command, snapshot, data, rules, now, policy);
  return { result, portfolio: { ...p, cash: result.resultingCash, positions: [...p.positions.filter((v) => v.instrumentId !== snapshot.instrumentId), result.position] } };
}

describe('recorded candle policy isolation', () => {
  const replayPolicy = { ...policy, numeric: { ...policy.numeric, scope: 'historical-replay' as const } };
  const livePolicy = { ...policy, numeric: { ...policy.numeric, scope: 'approved-live' as const } };
  const { retrievedAt: captured, ...base } = fixtureSnapshot('raydium');
  const recorded: HistoricalReplaySnapshot = {
    ...base, sourceKind: 'historical-replay', network: 'solana', mint: 'test-mint', pool: 'test-pool',
    periodStart: '2026-12-05T00:00:00.000Z', periodEnd: '2026-12-06T00:00:00.000Z',
    retrievedOn: captured.slice(0, 10), providerUpdatedAt: null, lastTradeAt: null,
    validationStatus: 'historical-replay', freshnessStatus: 'completed-candle'
  };
  const closed = Date.parse(recorded.periodEnd);

  test('prices the completed interval at its close, independently of live freshness windows', () => {
    expect(historicalReplaySnapshotSchema.safeParse(recorded).success).toBe(true);
    expect(snapshotEligibility(recorded, closed, replayPolicy)).toBeNull();
    expect(snapshotEligibility(recorded, closed - 1, replayPolicy)).toBe('PRICE_STALE');
    expect(snapshotEligibility(recorded, closed + 1, replayPolicy)).toBe('PRICE_STALE');
    expect(historicalReplaySnapshotSchema.safeParse({ ...recorded, periodStart: recorded.periodEnd }).success).toBe(false);
    expect(historicalReplaySnapshotSchema.safeParse({ ...recorded, retrievedOn: '2026-12-05' }).success).toBe(false);
    expect(snapshotEligibility({ ...recorded, policyVersion: 'another-policy' }, closed, replayPolicy)).toBe('SOURCE_NOT_VALIDATED');
  });

  test('rejects replay in both live and fixture modes and vice versa', () => {
    const fixture = fixtureSnapshot('raydium');
    const live: ReferenceSnapshot = { ...fixture, sourceKind: 'solana-token', validationStatus: 'validated', freshnessStatus: 'not-evaluated' };
    expect(snapshotSchema.safeParse(recorded).success).toBe(false);
    expect(snapshotEligibility(recorded, closed, livePolicy)).toBe('SOURCE_NOT_VALIDATED');
    expect(snapshotEligibility(recorded, closed, policy)).toBe('SOURCE_NOT_VALIDATED');
    expect(snapshotEligibility(live, now, replayPolicy)).toBe('SOURCE_NOT_VALIDATED');
    expect(snapshotEligibility(fixture, now, replayPolicy)).toBe('SOURCE_NOT_VALIDATED');
    expect(snapshotEligibility(fixture, now, policy)).toBeNull();
    expect(snapshotEligibility(live, now, livePolicy)).toBe('SOURCE_NOT_VALIDATED'); // relabeling a fixture cannot validate its identity
  });
});

describe('test-only fixture accounting (OPEN-03/05 remain unresolved)', () => {
  test.each(['0', '0.00', '-1', 'NaN', 'Infinity', '1e2', '01', ' 1', '1.001', '1000000.01', '9'.repeat(1000)])('rejects amount %s before arithmetic', (amount) => {
    expect(() => validateAmount(amount, policy.numeric)).toThrow();
  });
  test('AC-03: $10 at $5 is 2 units; cash is USD, spend is not a loss', () => {
    const s = fixtureSnapshot(), { result, portfolio: p } = fill(portfolio(), trade('buy', '10'), s);
    expect(result).toMatchObject({ units: '2', amountUsd: '10', resultingCash: '90', roundingResidualUsd: '0' });
    expect(valuePortfolio(p, { bitcoin: s }, now, policy)).toMatchObject({ status: 'complete', totalValue: '100', roundPnlUsd: '0', returnPercent: '0' });
  });
  test('AC-04: no overspend, shorting, or mutation on failure', () => {
    const p = portfolio(), before = structuredClone(p), s = fixtureSnapshot();
    expect(() => fill(p, trade('buy', '100.01'), s)).toThrow(expect.objectContaining({ code: 'INSUFFICIENT_CASH' }));
    expect(() => fill(p, trade('sell', '1'), s)).toThrow(expect.objectContaining({ code: 'INSUFFICIENT_UNITS' }));
    expect(p).toEqual(before);
  });
  test('AC-05: weighted average and proportional basis reconcile to $102', () => {
    let p = fill(portfolio(), trade('buy', '10'), fixtureSnapshot('bitcoin', '5')).portfolio;
    p = fill(p, trade('buy', '20'), fixtureSnapshot('bitcoin', '10')).portfolio;
    expect(p).toMatchObject({ cash: '70', positions: [{ units: '4', remainingBasisUsd: '30' }] });
    expect(averageCost(p.positions[0]!, policy.numeric)).toBe('7.5');
    const s = fixtureSnapshot('bitcoin', '8');
    const sold = fill(p, trade('sell', '8'), s);
    expect(sold.result).toMatchObject({ units: '1', basisRemovedUsd: '7.5', realizedPnlUsd: '0.5', resultingCash: '78', position: { units: '3', remainingBasisUsd: '22.5' } });
    expect(valuePortfolio(sold.portfolio, { bitcoin: s }, now, policy)).toMatchObject({ totalValue: '102', realizedPnlUsd: '0.5', unrealizedPnlUsd: '1.5', roundPnlUsd: '2', returnPercent: '2' });
  });
  test('AC-06: allocation includes unspent cash; equality at limits passes', () => {
    const s = fixtureSnapshot(), rules = { ...noRules, maxBuyUsd: '25', maxAllocationPercent: '25' };
    const first = fill(portfolio(), trade('buy', '20'), s, rules);
    expect(first.result.resultingAllocationPercent).toBe('20');
    expect(() => fill(first.portfolio, trade('buy', '10'), s, rules)).toThrow(expect.objectContaining({ code: 'RULE_BLOCKED' }));
    expect(fill(portfolio(), trade('buy', '25'), s, rules).result.resultingAllocationPercent).toBe('25');
    expect(() => fill(portfolio(), trade('buy', '25.01'), s, rules)).toThrow(expect.objectContaining({ code: 'RULE_BLOCKED' }));
  });
  test('AC-07: drift and allowlist removal do not liquidate or block sells', () => {
    const p = fill(portfolio(), trade('buy', '20'), fixtureSnapshot()).portfolio;
    const drift = fixtureSnapshot('bitcoin', '10'), rules = { ...noRules, maxAllocationPercent: '25', allowlist: ['ethereum' as const] };
    expect(() => fill(p, trade('buy', '1'), drift, rules)).toThrow(expect.objectContaining({ code: 'RULE_BLOCKED' }));
    expect(fill(p, trade('sell', '10'), drift, rules).result.units).toBe('1');
    const eth = fixtureSnapshot('ethereum', '5');
    expect(fill(p, trade('buy', '1', 'ethereum'), eth, rules, { ethereum: eth, bitcoin: drift }).result.resultingCash).toBe('79');
    expect(p.positions[0]?.units).toBe('4');
  });
  test('disabled allowlist differs from enabled empty allowlist', () => {
    const s = fixtureSnapshot();
    expect(() => fill(portfolio(), trade('buy', '1'), s, { ...noRules, allowlist: [] })).toThrow(expect.objectContaining({ code: 'RULE_BLOCKED' }));
    expect(fill(portfolio(), trade('buy', '1'), s, { ...noRules, allowlist: null }).result.resultingCash).toBe('99');
  });
  test('current allocation revalidation does not confuse accepted fill price with latest valuation price', () => {
    const accepted = fixtureSnapshot('bitcoin', '5'), latest = fixtureSnapshot('bitcoin', '10');
    expect(() => fill(portfolio(), trade('buy', '25'), accepted, { ...noRules, maxAllocationPercent: '25' }, { bitcoin: latest })).toThrow(expect.objectContaining({ code: 'RULE_BLOCKED', details: { breaches: ['MAX_ALLOCATION'], resultingAllocationPercent: '40' } }));
  });
  test('AC-08: incomplete is not zero, not a loss, and not a new pause; another valid sell still works', () => {
    let p = fill(portfolio(), trade('buy', '10'), fixtureSnapshot()).portfolio;
    const eth = fixtureSnapshot('ethereum');
    p = fill(p, trade('buy', '10', 'ethereum'), eth, noRules, { bitcoin: fixtureSnapshot(), ethereum: eth }).portfolio;
    const rules = { ...noRules, lossThresholdUsd: '1' };
    const valuation = valuePortfolio(p, { ethereum: eth }, now, policy);
    expect(valuation).toMatchObject({ status: 'incomplete', totalValue: null, roundPnlUsd: null, missingInstruments: ['bitcoin'] });
    expect(shouldLatchPause(p, valuation, rules, policy.numeric)).toBe(false);
    expect(shouldLatchPause({ ...p, paused: true }, valuation, rules, policy.numeric)).toBe(true);
    expect(() => fill(p, trade('buy', '1', 'ethereum'), eth, rules, { ethereum: eth })).toThrow(expect.objectContaining({ code: 'VALUATION_INCOMPLETE' }));
    expect(fill(p, trade('sell', '5', 'ethereum'), eth, rules, { ethereum: eth }).result.resultingCash).toBe('85');
  });
  test('AC-09: provider age differs from retrieval time and cannot silently refresh a stale source', () => {
    const s = fixtureSnapshot();
    expect(snapshotEligibility({ ...s, providerUpdatedAt: new Date(now - policy.freshness.maxProviderAgeMs - 1).toISOString() }, now, policy)).toBe('PRICE_STALE');
    expect(snapshotEligibility({ ...s, providerUpdatedAt: null }, now, policy)).toBe('PRICE_UNAVAILABLE');
    expect(snapshotEligibility({ ...s, providerUpdatedAt: new Date(now + 1).toISOString() }, now, policy)).toBe('PRICE_STALE');
    expect(snapshotEligibility({ ...s, validationStatus: 'unvalidated' }, now, policy)).toBe('SOURCE_NOT_VALIDATED');
    expect(snapshotEligibility({ ...s, decimalPrice: '0' }, now, policy)).toBe('PRICE_UNAVAILABLE');
  });
  test('AC-14: threshold equality latches; recovery cannot resume; valid sells work', () => {
    const p = fill(portfolio(), trade('buy', '50'), fixtureSnapshot('bitcoin', '5')).portfolio;
    const low = fixtureSnapshot('bitcoin', '4'), recovery = fixtureSnapshot('bitcoin', '4.5');
    const rules = { ...noRules, lossThresholdUsd: '10' };
    expect(shouldLatchPause(p, valuePortfolio(p, { bitcoin: low }, now, policy), rules, policy.numeric)).toBe(true);
    const paused = { ...p, paused: true };
    expect(shouldLatchPause(paused, valuePortfolio(paused, { bitcoin: recovery }, now, policy), rules, policy.numeric)).toBe(true);
    expect(() => fill(paused, trade('buy', '1'), recovery, rules)).toThrow(expect.objectContaining({ code: 'LOSS_PAUSED' }));
    expect(fill(paused, trade('sell', '4.5'), recovery, rules).result.units).toBe('1');
  });
  test('tiny BTC-sized buys and rounding residuals reconcile without phantom cash', () => {
    const s = fixtureSnapshot('bitcoin', '98321.123456');
    const { result, portfolio: p } = fill(portfolio(), trade('buy', '0.01'), s);
    expect(new Decimal(result.units).gt(0)).toBe(true);
    expect(new Decimal(result.units).times(result.acceptedPrice).plus(result.roundingResidualUsd).eq(result.amountUsd)).toBe(true);
    expect(new Decimal(result.roundingResidualUsd).gte(0)).toBe(true);
    expect(p.cash).toBe('99.99');
    expect(new Decimal(result.units).decimalPlaces()).toBeLessThanOrEqual(policy.numeric.unitScale);
  });
  test('repeated partial sells conserve basis; explicit full close removes exact units/basis', () => {
    const s = fixtureSnapshot('bitcoin', '3');
    let p = fill(portfolio(), trade('buy', '10'), s).portfolio;
    let removed = new Decimal(0);
    for (let i = 0; i < 8; i++) {
      const sold = fill(p, trade('sell', '1'), s);
      removed = removed.plus(sold.result.basisRemovedUsd);
      expect(new Decimal(sold.result.roundingResidualUsd).lte(0)).toBe(true);
      p = sold.portfolio;
      expect(removed.plus(p.positions[0]!.remainingBasisUsd).toFixed()).toBe('10');
    }
    const amount = new D(p.positions[0]!.units).times(s.decimalPrice).toDecimalPlaces(policy.numeric.usdScale, Decimal.ROUND_DOWN).toFixed();
    const closed = fill(p, trade('sell', amount, 'bitcoin', true), s);
    expect(closed.result.position).toMatchObject({ units: '0', remainingBasisUsd: '0' });
    expect(removed.plus(closed.result.basisRemovedUsd).toFixed()).toBe('10');
    expect(closed.result.units).toBe(p.positions[0]?.units);
  });
  test('unit-basis changes flag unreliable valuation and block affected fills', () => {
    const p = fill(portfolio(), trade('buy', '10'), fixtureSnapshot()).portfolio;
    const changed = { ...fixtureSnapshot(), unitBasisVersion: 'unvalidated-adjustment' };
    expect(valuePortfolio(p, { bitcoin: changed }, now, policy).status).toBe('incomplete');
    expect(() => fill(p, trade('sell', '1'), changed)).toThrow(expect.objectContaining({ code: 'UNIT_BASIS_UNVALIDATED' }));
  });
  test('oversized units and over-precise prices are bounded before persistence', () => {
    expect(() => fill(portfolio(), trade('buy', '1'), fixtureSnapshot('bitcoin', '0.000000000000000000000001'))).toThrow(expect.objectContaining({ code: 'INVALID_AMOUNT' }));
    expect(snapshotEligibility(fixtureSnapshot('bitcoin', '0.0000000000000000000000001'), now, policy)).toBe('PRICE_UNAVAILABLE');
  });
});
