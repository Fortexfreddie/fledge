import Decimal from 'decimal.js';
import { quoteReplayBuy, replayBuyAmountSchema, replayPortfolio } from '../src/modules/replay/lesson-math';
import { getRayReplayQuote, rayReplayDates } from '../src/modules/replay/ray-market';

const [first, second] = rayReplayDates;
const D = Decimal.clone({ precision: 80 });

describe('recorded RAY concentration lesson', () => {
  test('marks the same opening quantity and $80 cash at both completed closes', () => {
    const firstMark = replayPortfolio(first);
    const secondMark = replayPortfolio(second);
    expect(firstMark.cashUsd).toBe('80');
    expect(secondMark.cashUsd).toBe('80');
    expect(firstMark.units).toBe(secondMark.units);
    expect(new D(firstMark.holdingValueUsd).toFixed(2)).toBe('20.00');
    const marked = new D(firstMark.units).times(getRayReplayQuote(second).priceUsd);
    expect(secondMark.holdingValueUsd).toBe(marked.toFixed());
    expect(secondMark.portfolioValueUsd).toBe(marked.plus(80).toFixed());
    expect(new D(secondMark.allocationPercent).toFixed(4)).toBe('22.5642');
  });

  test('the same $5 order changes from allowed at the first close to blocked at the second', () => {
    const old = quoteReplayBuy(first, '5');
    const next = quoteReplayBuy(second, '5');
    expect(old).toMatchObject({ amountUsd: '5.00', allowed: true, reason: null, maxAllowedBuyUsd: '5.00' });
    expect(quoteReplayBuy(first, '5.01').reason).toBe('MAX_ALLOCATION');
    expect(next).toMatchObject({ allowed: false, reason: 'MAX_ALLOCATION', maxAllowedBuyUsd: '2.51', limitPercent: '25' });
    expect(next.before).toEqual(replayPortfolio(second));
    expect(next.after?.cashUsd).toBe('75');
    expect(new D(next.after!.allocationPercent).toFixed(4)).toBe('27.4039');
    expect(next).toMatchObject({ priceUsd: getRayReplayQuote(second).priceUsd, periodEnd: getRayReplayQuote(second).periodEnd, source: getRayReplayQuote(second).source });
    expect(new D(next.unitsBought!).times(next.priceUsd).plus(next.roundingResidualUsd!).eq(next.amountUsd)).toBe(true);
    expect(new D(next.before.units).plus(next.unitsBought!).eq(next.after!.units)).toBe(true);
  });

  test('uses unrounded percentages at the last permitted cent', () => {
    const lastAllowed = quoteReplayBuy(second, '2.51');
    const firstBlocked = quoteReplayBuy(second, '2.52');
    expect(lastAllowed).toMatchObject({ allowed: true, reason: null, maxAllowedBuyUsd: '2.51' });
    expect(new D(lastAllowed.after!.allocationPercent).toFixed(4)).toBe('24.9937');
    expect(firstBlocked).toMatchObject({ allowed: false, reason: 'MAX_ALLOCATION' });
    expect(new D(firstBlocked.after!.allocationPercent).toFixed(4)).toBe('25.0034');
    expect(new D(firstBlocked.after!.allocationPercent).toFixed(2)).toBe('25.00');
  });

  test('shows a zero-cash hypothetical at $80 and gives no outcome for unaffordable amounts', () => {
    const allCash = quoteReplayBuy(second, '80.00');
    expect(allCash).toMatchObject({ allowed: false, reason: 'MAX_ALLOCATION', after: { cashUsd: '0', allocationPercent: '100' } });
    for (const amount of ['80.01', '1000000']) {
      const unaffordable = quoteReplayBuy(second, amount);
      expect(unaffordable).toMatchObject({ allowed: false, reason: 'INSUFFICIENT_CASH', after: null, unitsBought: null, roundingResidualUsd: null });
    }
    expect(quoteReplayBuy(second, '0.01').allowed).toBe(true);
    expect(replayPortfolio(second).cashUsd).toBe('80');
  });

  test('the linked family cap is prospective and bounds even the last whole cent', () => {
    expect(quoteReplayBuy(second, '5.00', '30')).toMatchObject({ allowed: true, limitPercent: '30', maxAllowedBuyUsd: '7.68' });
    expect(quoteReplayBuy(second, '7.68', '30').allowed).toBe(true);
    expect(quoteReplayBuy(second, '7.69', '30').reason).toBe('MAX_ALLOCATION');
    for (const date of rayReplayDates) {
      const alreadyOver = quoteReplayBuy(date, '0.01', '1');
      expect(alreadyOver).toMatchObject({ before: replayPortfolio(date), allowed: false, maxAllowedBuyUsd: '0.00', reason: 'MAX_ALLOCATION' });
      expect(quoteReplayBuy(date, '80.00', '100')).toMatchObject({ allowed: true, maxAllowedBuyUsd: '80.00', after: { cashUsd: '0', allocationPercent: '100' } });
      expect(quoteReplayBuy(date, '80.01', '100')).toMatchObject({ allowed: false, reason: 'INSUFFICIENT_CASH', after: null });
    }
    expect(quoteReplayBuy(second, '5.00')).toMatchObject({ limitPercent: '25', maxAllowedBuyUsd: '2.51', reason: 'MAX_ALLOCATION' });
    for (const invalid of ['0', '101', '01', '25.0', '1e2']) expect(() => quoteReplayBuy(second, '5.00', invalid)).toThrow();
  });

  test.each(['0', '0.00', '-1', '1.000', '0.001', '01', ' 1', '1e2', '1000000.01', '9'.repeat(200)])('rejects invalid cent input %s', (input) => {
    expect(replayBuyAmountSchema.safeParse(input).success).toBe(false);
    expect(() => quoteReplayBuy(first, input)).toThrow();
  });
});
