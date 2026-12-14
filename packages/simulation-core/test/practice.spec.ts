import { decimalString, signedDecimalString, type InstrumentId, type SnapshotSet, type TradeCommand } from '@fledge/contracts';
import { afterTrade, averageCost, calculateTrade, heldInstruments, noRules, practiceNumeric, validateAmount, valuePortfolio, type ExecutionPolicy, type Portfolio } from '../src';
import { TEST_ONLY_FIXTURE_POLICY } from './fixture-policy';
import { fixtureSnapshot, FIXTURE_NOW as now, trade } from './fixtures';

const policy: ExecutionPolicy = { numeric: { ...practiceNumeric, scope: 'test-only-fixture' }, freshness: TEST_ONLY_FIXTURE_POLICY.freshness };
const open = (cash = '100'): Portfolio => ({ startingCash: cash, cash, positions: [], paused: false });
const close = (instrumentId: InstrumentId = 'bitcoin'): TradeCommand => ({ contractVersion: '1', action: 'sell', instrumentId, closePosition: true });
function fill(p: Portfolio, command: TradeCommand, price: string, rules = noRules, marks: SnapshotSet = {}) {
  const s = fixtureSnapshot(command.instrumentId, price);
  const result = calculateTrade(p, command, s, { [command.instrumentId]: s, ...marks }, rules, now, policy);
  const next = afterTrade(p, result);
  return { result, next, valuation: valuePortfolio(next, { [command.instrumentId]: s, ...marks }, now, policy) };
}

describe('paper USD policy with deterministic test-only marks', () => {
  test('A/B/C: weighted basis, partial sale, close and cumulative realized loss', () => {
    const a = fill(open(), trade('buy', '10'), '5');
    expect(a.valuation).toMatchObject({ cash: '90', holdingsValue: '10', totalValue: '100', roundPnlUsd: '0' });
    expect(a.result.units).toBe('2');
    expect(averageCost(a.result.position, policy.numeric)).toBe('5');
    const b = fill(a.next, trade('buy', '20'), '10');
    expect(b.next).toMatchObject({ cash: '70', positions: [{ units: '4', remainingBasisUsd: '30' }] });
    expect(averageCost(b.result.position, policy.numeric)).toBe('7.5');
    const sale = fill(b.next, trade('sell', '8'), '8');
    expect(sale.result.position).toMatchObject({ units: '3', remainingBasisUsd: '22.5' });
    expect(sale.valuation).toMatchObject({ cash: '78', totalValue: '102', realizedPnlUsd: '0.5', unrealizedPnlUsd: '1.5', roundPnlUsd: '2', returnPercent: '2' });
    const c = fill(sale.next, close(), '6');
    expect(c.result).toMatchObject({ units: '3', amountUsd: '18', resultingAllocationPercent: '0', position: { units: '0', remainingBasisUsd: '0' } });
    expect(c.valuation).toMatchObject({ cash: '96', totalValue: '96', realizedPnlUsd: '-4', unrealizedPnlUsd: '0', roundPnlUsd: '-4' });
    expect(heldInstruments([{ ...c.result.position, units: '0.00' }])).toEqual([]);
    const reopened = fill({ ...c.next, positions: [{ ...c.result.position, unitBasisVersion: 'old' }] }, trade('buy', '6'), '6');
    expect(reopened.result.position.realizedPnlUsd).toBe('-4');
  });
  test('D: equality, one cent over, and drift', () => {
    const rules = { ...noRules, maxAllocationPercent: '25' };
    const a = fill(open(), trade('buy', '20'), '5', rules);
    expect(a.result.resultingAllocationPercent).toBe('20');
    expect(fill(a.next, trade('buy', '5'), '5', rules).result.resultingAllocationPercent).toBe('25');
    expect(() => fill(a.next, trade('buy', '5.01'), '5', rules)).toThrow(expect.objectContaining({ code: 'RULE_BLOCKED' }));
    expect(() => fill(a.next, trade('buy', '0.01'), '10', rules)).toThrow(expect.objectContaining({ code: 'RULE_BLOCKED' }));
    expect(a.next.positions[0]?.units).toBe('4');
  });
  test('E: latch a post-fill mark at $90; preserve through recovery, allow sells', () => {
    const rules = { ...noRules, lossThresholdUsd: '10' };
    const a = fill(open(), trade('buy', '50'), '5', rules, { bitcoin: fixtureSnapshot('bitcoin', '4') });
    expect(a.valuation.totalValue).toBe('90');
    expect(a.result.pauseAfterFill).toBe(true);
    const p = { ...a.next, paused: true };
    expect(() => fill(p, trade('buy', '5'), '4.5', rules)).toThrow(expect.objectContaining({ code: 'LOSS_PAUSED' }));
    expect(fill(p, close(), '4.5', rules).result).toMatchObject({ resultingCash: '95', pauseAfterFill: true });
    expect(fill(a.next, close(), '4', rules, { bitcoin: fixtureSnapshot('bitcoin', '5') }).result.pauseAfterFill).toBe(true);
  });
  test('F: exact dust, repeat cycles, precision boundaries and oversized notional exit', () => {
    const dust = fill(open(), trade('buy', '0.01'), '3');
    expect(dust.result.units).toBe('0.003333333333333333');
    expect(fill(dust.next, close(), '3').result).toMatchObject({ amountUsd: '0.009999999999999999', resultingCash: '99.999999999999999999', roundingResidualUsd: '0' });
    let p = open();
    for (let i = 0; i < 100; i++) p = fill(fill(p, trade('buy', '0.02'), '3').next, close(), '3').next;
    expect(p.cash).toBe('99.9999999999999998');
    const max = fill(open('1000000'), trade('buy', '1000000'), '0.0001');
    expect(max.result.units).toBe('10000000000');
    expect(fill(max.next, close(), '1000000').next.cash).toBe('10000000000000000');
    expect(() => fill(open('1000000'), trade('buy', '1000000'), '0.00009999')).toThrow();
    for (const invalid of ['1.000', '0.001', '0', '1e2', '-0.01', '1000000.01']) expect(() => validateAmount(invalid, policy.numeric)).toThrow();
    const tiny = fill(open(), trade('buy', '0.01'), '98420.151234567890123456789012345678');
    expect(tiny.result.units).toBe('0.000000101605208634');
    expect(decimalString.safeParse(averageCost(tiny.result.position, policy.numeric)).success).toBe(true);
    expect(signedDecimalString.safeParse(tiny.valuation.returnPercent).success).toBe(true);
    expect(() => fill(tiny.next, close(), '4', noRules, { bitcoin: { ...fixtureSnapshot(), unitBasisVersion: 'different' } })).toThrow(expect.objectContaining({ code: 'SOURCE_MISMATCH' }));
  });
  test('seed 773: independent scaled integer journal, units and basis after each of 600 mixed trades', () => {
    let seed = 773n;
    const random = (limit: bigint) => { seed = seed * 48271n % 2147483647n; return seed % limit; };
    const scale = 10n ** 18n, dollar = 10n ** 48n;
    function scaled(raw: string, places = 48) {
      const [a, b = ''] = raw.replace('-', '').split('.');
      if (b.length > places) throw new Error('Unexpected loss of precision');
      return BigInt(a + b.padEnd(places, '0')) * (raw.startsWith('-') ? -1n : 1n);
    }
    let p = open('10000'), cash = 10000n * dollar, realized = 0n;
    const book = { bitcoin: { qty: 0n, basis: 0n }, ethereum: { qty: 0n, basis: 0n } };
    for (let i = 0; i < 600; i++) {
      const id = random(2n) ? 'bitcoin' : 'ethereum', pos = book[id];
      const marks = { bitcoin: fixtureSnapshot('bitcoin', `${80000n + random(20000n)}.123456789`), ethereum: fixtureSnapshot('ethereum', `0.000${100n + random(899n)}`) };
      const price = scaled(marks[id].decimalPrice, 30), spend = 1n + random(700n);
      const action = pos.qty > 0n && random(3n) ? 'sell' : 'buy';
      const all = action === 'sell' && (!random(4n) || spend * dollar / 100n >= pos.qty * price);
      const amount = all ? pos.qty * price : spend * dollar / 100n;
      const units = action === 'buy' ? amount / price : (amount + price - 1n) / price;
      const removed = action === 'buy' ? 0n : pos.basis * units / pos.qty;
      const command = all ? close(id) : trade(action, `${spend / 100n}.${String(spend % 100n).padStart(2, '0')}`, id);
      const step = fill(p, command, marks[id].decimalPrice, noRules, marks);
      p = step.next;
      const sign = action === 'buy' ? 1n : -1n;
      cash -= sign * amount;
      pos.qty += sign * units;
      pos.basis += action === 'buy' ? amount : -removed;
      if (action === 'sell') realized += amount - removed;
      const v = step.valuation;
      if (v.status !== 'complete' || pos.qty < 0n || pos.basis < 0n || cash < 0n || (!pos.qty && pos.basis)) throw new Error(`Invalid ledger at ${i}`);
      const total = cash + book.bitcoin.qty * scaled(marks.bitcoin.decimalPrice, 30) + book.ethereum.qty * scaled(marks.ethereum.decimalPrice, 30);
      expect([scaled(p.cash), scaled(step.result.position.units, 18), scaled(step.result.position.remainingBasisUsd), scaled(step.result.roundingResidualUsd),
        scaled(v.totalValue), scaled(v.realizedPnlUsd), scaled(v.unrealizedPnlUsd) + realized, scaled(v.roundPnlUsd)])
        .toEqual([cash, pos.qty, pos.basis, amount - units * price, total, realized, total - 10000n * dollar, total - 10000n * dollar]);
      expect(units).toBeGreaterThanOrEqual(1n);
      expect(pos.qty).toBeLessThanOrEqual(10000000000n * scale);
    }
  });
});
