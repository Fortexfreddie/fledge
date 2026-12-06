import { randomUUID } from 'node:crypto';
import type { InstrumentId, ReferenceSnapshot, TradeCommand } from '@fledge/contracts';
import { TEST_ONLY_FIXTURE_POLICY } from './fixture-policy';

export const FIXTURE_NOW = Date.parse('2026-12-06T12:00:00.000Z');
export function fixtureSnapshot(id: InstrumentId = 'bitcoin', price = '5', at = FIXTURE_NOW): ReferenceSnapshot {
  return {
    snapshotId: randomUUID(), instrumentId: id, sourceId: 'TEST-ONLY:fictional-price', sourceKind: 'fixture',
    network: null, mint: null, pool: null, unitBasis: 'TEST-ONLY:fictional-unit', unitBasisVersion: 'TEST-ONLY:units-v1',
    currency: 'USD', decimalPrice: price, providerUpdatedAt: new Date(at).toISOString(), lastTradeAt: null,
    retrievedAt: new Date(at).toISOString(), validationStatus: 'test-only-fixture', freshnessStatus: 'test-only-fixture',
    policyVersion: TEST_ONLY_FIXTURE_POLICY.freshness.version
  };
}
export function trade(action: 'buy' | 'sell', amountUsd: string, id: InstrumentId = 'bitcoin', closePosition = false): TradeCommand {
  return {
    contractVersion: '1', action, amountUsd, instrumentId: id, closePosition,
    ...(action === 'buy' ? { privateContent: { reason: 'learn', note: 'FICTIONAL private learning note' } as const } : {})
  };
}
