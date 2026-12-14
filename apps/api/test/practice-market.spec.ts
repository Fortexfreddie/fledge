import { randomUUID } from 'node:crypto';
import type { ReferenceSnapshot } from '@fledge/contracts';
import { practiceMarkets, practicePolicy, practiceSource, previewDeadline, snapshotEligibility } from '@fledge/simulation-core';
import { approval, candidates, catalog } from '../src/modules/market/registry';
import { SolanaTokenAdapter } from '../src/modules/market/adapters';
import { ProviderClient } from '../src/modules/market/provider-client';

const now = Date.UTC(2026, 11, 14, 2);
const at = (seconds: number) => new Date(now + seconds * 1000).toISOString();
describe('paper source gate (deterministic inputs only)', () => {
  const stored = candidates.flatMap(c => {
    const metadata = approval(c);
    return metadata ? [{ id: c.id, metadata, tradeEnabled: true, validationStatus: 'validated' }] : [];
  });
  test('registration, provider availability and identity are independent checks', () => {
    expect(catalog(stored, true).filter(c => c.tradeEnabled).map(c => c.id)).toEqual(practiceMarkets);
    expect(catalog(stored, false).some(c => c.tradeEnabled)).toBe(false);
    expect(catalog(stored.map(r => ({ ...r, metadata: { ...r.metadata, mint: 'wrong' } })), true).some(c => c.tradeEnabled)).toBe(false);
    expect(catalog(stored.map(r => ({ ...r, tradeEnabled: false })), true).filter(c => !c.tradeEnabled && c.valuationEnabled)).toHaveLength(5);
  });
  test.each(practiceMarkets)('%s requires exact aggregate provenance and both independent timestamps', instrumentId => {
    const valid: ReferenceSnapshot = { ...practiceSource(instrumentId)!, instrumentId, snapshotId: randomUUID(), currency: 'USD',
      decimalPrice: '1.00000000001', providerUpdatedAt: at(-78), retrievedAt: at(-5), lastTradeAt: null,
      validationStatus: 'validated', freshnessStatus: 'eligible', policyVersion: practicePolicy.freshness.version };
    expect(snapshotEligibility(valid, now, practicePolicy)).toBeNull();
    expect(previewDeadline(valid, now, practicePolicy)).toBe(now + 12000);
    for (const change of [{ providerUpdatedAt: at(-90) }, { retrievedAt: at(-60) }, { retrievedAt: at(1) }, { providerUpdatedAt: at(-1) },
      { providerUpdatedAt: null }, { providerUpdatedAt: null, lastTradeAt: at(-8) }, { policyVersion: 'old' }, { unitBasisVersion: 'old' },
      { mint: 'wrapped' }, { network: 'ethereum' }, { sourceId: 'wrong' }, { pool: 'wrong' }, { decimalPrice: '0' }, { decimalPrice: '1000000.01' },
      { decimalPrice: '1.' + '3'.repeat(31) }, { sourceKind: 'fixture' as const }, { freshnessStatus: 'ineligible' as const }]) {
      expect(snapshotEligibility({ ...valid, ...change }, now, practicePolicy)).not.toBeNull();
    }
  });
  test('aggregate lookup matches exact-case mint and never falls back to the routed feed', async () => {
    const candidate = candidates.find(c => c.symbol === 'JUP')!;
    const mint = candidate.mint!;
    const fetch = jest.fn(async (url: string | Request | URL) => {
      expect(String(url)).toContain(`/simple/token_price/solana?contract_addresses=${mint}&vs_currencies=usd&include_last_updated_at=true&precision=full`);
      return Response.json({ [mint.toLowerCase()]: { usd: 1, last_updated_at: now / 1000 } });
    });
    await expect(new SolanaTokenAdapter(new ProviderClient({ key: 'test', fetch })).aggregate(candidate)).rejects.toMatchObject({ code: 'INVALID_PROVIDER_RESPONSE' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
