import { randomUUID } from 'node:crypto';
import { historicalSampleId, type ReferenceSnapshot } from '@fledge/contracts';
import { originalPracticeMarkets, phase9PracticeMarkets, practiceMarkets, practicePolicy, practiceSource, previewDeadline, snapshotEligibility } from '@fledge/simulation-core';
import { approval, candidates, catalog } from '../src/modules/market/registry';
import { SolanaTokenAdapter } from '../src/modules/market/adapters';
import { ProviderClient } from '../src/modules/market/provider-client';
import { MarketService } from '../src/modules/market/market.service';
import { parseConfig } from '../src/platform/config';
import type { Database } from '../src/platform/database';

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
    expect(catalog(stored.map(r => ({ ...r, tradeEnabled: false })), true).filter(c => !c.tradeEnabled && c.valuationEnabled)).toHaveLength(29);
  });
  test('the original approvals and bare catalog metadata cannot grant new markets practice permission', () => {
    const additions = candidates.slice(8);
    const rows = additions.map(c => ({ id: c.id, metadata: { ...c }, tradeEnabled: true, validationStatus: 'validated' }));
    const markets = catalog([...stored.filter(r => originalPracticeMarkets.some(id => id === r.id)), ...rows], true);
    expect(markets.filter(c => c.tradeEnabled || c.valuationEnabled).map(c => c.id)).toEqual(originalPracticeMarkets);
    expect(phase9PracticeMarkets).toHaveLength(24);
    for (const c of additions) {
      expect(!!approval(c)).toBe(c.id !== 'amazon-xstock');
      expect(historicalSampleId.safeParse(c.id).success).toBe(['chainlink', 'dogecoin'].includes(c.id));
      expect(markets.find(m => m.id === c.id)).toMatchObject({ browseEnabled: true, valuationEnabled: false, tradeEnabled: false,
        disabledReasons: [c.id === 'amazon-xstock' ? 'OPEN-02_UNIT_VALIDATION' : 'SOURCE_NOT_VALIDATED'] });
    }
  });
  test('a full portfolio uses two requests and omits only missing, stale or unregistered marks', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch').mockImplementation(async input => {
      const params = new URL(String(input)).searchParams;
      const keys = (params.get('ids') ?? params.get('contract_addresses'))!.split(',');
      return Response.json(Object.fromEntries(keys.filter(k => k !== practiceSource('orca')!.mint).map(k => [k,
        { usd: '0.00012450000000000001', last_updated_at: Math.floor(Date.now() / 1000) - (k === 'dogecoin' ? 95 : 1) }])));
    });
    try {
      const service = new MarketService({ value: parseConfig({ NODE_ENV: 'test', COINGECKO_PRO_API_KEY: 'fixture' }) }, {} as Database);
      jest.spyOn(service, 'registration').mockResolvedValue(catalog(stored, true));
      const quotes = await service.quotes(candidates.map(c => c.id));
      expect(Object.keys(quotes).sort()).toEqual(practiceMarkets.filter(id => id !== 'orca' && id !== 'dogecoin').sort());
      expect(quotes['star-atlas']).toMatchObject({ ...practiceSource('star-atlas'), decimalPrice: '0.00012450000000000001' });
      expect((await service.price('star-atlas')).snapshot).toEqual(quotes['star-atlas']);
      expect(upstream).toHaveBeenCalledTimes(2);
    } finally { upstream.mockRestore(); }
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
