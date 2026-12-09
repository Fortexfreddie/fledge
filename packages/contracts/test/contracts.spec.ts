import { archiveRoundSchema, decimalString, financialReceiptSchema, historyQuerySchema, observeRoundSchema, privateBuyContentSchema, resetRoundSchema, resumeRoundSchema, tradeCommandSchema } from '../src';
import { fixtureSnapshot, trade } from '../../simulation-core/test/fixtures';
import { randomUUID } from 'node:crypto';

describe('bounded decimal-string and privacy contracts', () => {
  test('lifecycle commands require explicit versions/confirmation and never accept client-computed balances or authority', () => {
    const base = { contractVersion: '1', expectedStateVersion: 0, confirmed: true };
    expect(archiveRoundSchema.safeParse(base).success).toBe(true);
    expect(archiveRoundSchema.safeParse({ ...base, confirmed: false }).success).toBe(false);
    expect(archiveRoundSchema.safeParse({ ...base, expectedStateVersion: '0' }).success).toBe(false);
    expect(observeRoundSchema.safeParse({ contractVersion: '1' }).success).toBe(false);
    expect(resetRoundSchema.safeParse({ ...base, startingCash: '25', cash: '999', ownerId: randomUUID() }).success).toBe(false);
    expect(resumeRoundSchema.safeParse({ ...base, rules: { allowlist: null, maxBuyUsd: null, maxAllocationPercent: null, lossThresholdUsd: null } }).success).toBe(true);
  });
  test.each([1, NaN, Infinity, 'NaN', 'Infinity', '-0', '1e-8', ' 1', '01', '9'.repeat(97)])('rejects invalid decimal %s', (v) => { expect(decimalString.safeParse(v).success).toBe(false); });
  test('fractional input stays a string', () => { expect(decimalString.parse('0.000000000000000000000001')).toBe('0.000000000000000000000001'); });
  test('history cursors accept the full PostgreSQL bigint range used by sequence IDs', () => {
    for (const cursor of ['0', '00000000000000000001', '9223372036854775807']) {
      expect(historyQuerySchema.parse({ cursor }).cursor).toBe(cursor);
    }
    for (const cursor of ['9223372036854775808', '99999999999999999999', '-1', 'abc', '1'.repeat(21)]) {
      expect(historyQuerySchema.safeParse({ cursor }).success).toBe(false);
    }
  });
  test('buy reason is required, sell does not accept private buy content', () => {
    expect(tradeCommandSchema.safeParse({ ...trade('buy', '1'), privateContent: undefined }).success).toBe(false);
    expect(tradeCommandSchema.safeParse(trade('sell', '1')).success).toBe(true);
    expect(tradeCommandSchema.safeParse({ ...trade('sell', '1'), privateContent: { reason: 'learn' } }).success).toBe(false);
    expect(privateBuyContentSchema.safeParse({ reason: 'learn', note: 'x'.repeat(1001) }).success).toBe(false);
  });
  test('financial response schema cannot contain reasons/notes or internal owner fields', () => {
    const receipt = {
      contractVersion: '1', receiptId: randomUUID(), previewId: randomUUID(), roundId: randomUUID(), instrumentId: 'bitcoin',
      action: 'buy', amountUsd: '10', units: '2', acceptedPrice: '5', roundingResidualUsd: '0', basisRemovedUsd: '0', realizedPnlUsd: '0',
      resultingCash: '90', snapshot: fixtureSnapshot(), filledAt: '2026-12-06T12:00:00.000Z', policyVersion: 'TEST-ONLY-numeric-v1', simulated: true, modeledFeesAndSlippage: false
    };
    expect(financialReceiptSchema.safeParse(receipt).success).toBe(true);
    for (const field of ['reason', 'note', 'privateContent', 'ownerId']) expect(financialReceiptSchema.safeParse({ ...receipt, [field]: 'secret' }).success).toBe(false);
  });
});
