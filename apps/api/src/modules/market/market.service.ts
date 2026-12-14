import { Injectable } from '@nestjs/common';
import { attribution, instrumentId, type InstrumentId, type ReplaySource, type ReferenceSnapshot, type SnapshotSet } from '@fledge/contracts';
import { practicePolicy, practiceSource, snapshotEligibility } from '@fledge/simulation-core';
import { Database, type Transaction } from '../../platform/database';
import { instruments } from '../../platform/schema';
import { ApiError } from '../../platform/errors';
import { AppConfig } from '../../platform/config';
import { BoundedCache } from './cache';
import { CoinReferenceAdapter, SolanaTokenAdapter } from './adapters';
import { ProviderClient } from './provider-client';
import { candidates, catalog } from './registry';

@Injectable()
export class MarketService {
  private readonly cache = new BoundedCache(24, 20000);
  private readonly histories = new BoundedCache(16, 300000);
  private readonly failures = new Map<string, { until: number; error: ApiError }>();
  readonly configured: boolean;
  private readonly coin: CoinReferenceAdapter;
  private readonly token: SolanaTokenAdapter;
  constructor(config: AppConfig, private readonly database: Database) {
    this.configured = Boolean(config.value.COINGECKO_PRO_API_KEY);
    const client = new ProviderClient({ key: config.value.COINGECKO_PRO_API_KEY });
    this.coin = new CoinReferenceAdapter(client); this.token = new SolanaTokenAdapter(client);
  }
  async registration(tx?: Transaction) {
    if (!this.configured) return catalog();
    if (tx) return catalog(await tx.select().from(instruments).orderBy(instruments.id).for('share'), true);
    try { return catalog(await this.database.requireDb().select().from(instruments), true); }
    catch { return catalog([], true); } // public browsing survives unavailable storage
  }
  async catalog() { return { contractVersion: '1', instruments: await this.registration(), attribution }; }
  private candidate(id: string) {
    const parsed: InstrumentId = instrumentId.parse(id);
    const candidate = candidates.find((v) => v.id === parsed);
    if (!candidate) throw new Error('Registry invariant');
    return candidate;
  }
  async price(id: string, registry?: ReturnType<typeof catalog>) {
    const candidate = this.candidate(id);
    const basis = practiceSource(candidate.id);
    const failure = this.failures.get(id);
    if (failure && Date.now() < failure.until) throw failure.error;
    const raw = await this.cache.get(`${id}:${basis?.sourceId ?? 'routed'}:USD`, async () => {
      try {
        return await (candidate.sourcePattern === 'coin-reference' ? this.coin.price(candidate) : basis ? this.token.aggregate(candidate) : this.token.price(candidate));
      } catch (error) {
        if (error instanceof ApiError) this.failures.set(id, { until: Date.now() + 15000, error });
        throw error;
      }
    });
    // For public/guest quotes read permissions after provider I/O. Signed-in
    // operations also re-read registrations inside their final transaction.
    const entry = (registry ?? await this.registration()).find(c => c.id === id)!;
    const snapshot: ReferenceSnapshot = basis && entry.valuationEnabled ? { ...raw, unitBasisVersion: basis.unitBasisVersion,
      validationStatus: 'validated', freshnessStatus: 'eligible', policyVersion: practicePolicy.freshness.version } : raw;
    const issue = entry.valuationEnabled ? snapshotEligibility(snapshot, Date.now(), practicePolicy) : null;
    if (issue) snapshot.freshnessStatus = 'ineligible';
    return { contractVersion: '1', snapshot, tradeEnabled: entry.tradeEnabled && !issue, valuationEnabled: entry.valuationEnabled && !issue,
      disabledReasons: issue ? [issue] : entry.disabledReasons, attribution };
  }
  async quotes(ids: InstrumentId[]) {
    const registry = await this.registration(), result: SnapshotSet = {};
    await Promise.all(ids.map(async id => {
      if (!registry.some(c => c.id === id && c.valuationEnabled)) return;
      try {
        const quote = await this.price(id, registry);
        if (quote.valuationEnabled) result[id] = quote.snapshot;
      } catch (error) { if (!(error instanceof ApiError) || error.status !== 503) throw error; }
    }));
    return result;
  }
  async history(id: string) {
    const candidate = this.candidate(id);
    const history = await this.histories.get(`${id}:${candidate.sourcePattern}:${candidate.unitBasis}:USD:history`, () => (candidate.sourcePattern === 'coin-reference' ? this.coin : this.token).history(candidate));
    return { contractVersion: '1', history, tradeEnabled: false, disabledReasons: ['HISTORICAL_ONLY'], attribution };
  }
  replayHistory(id: InstrumentId, source: ReplaySource, from: number, until: number) {
    const instrument = this.candidate(id);
    const start = from / 1000, end = until / 1000;
    return source.kind === 'coin-sample' ? this.coin.dailySamples(instrument, start, end)
      : this.token.dailyPool(instrument, source, end, (end - start) / 86400);
  }
}
