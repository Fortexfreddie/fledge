import { Injectable } from '@nestjs/common';
import { attribution, historyPlan, instrumentId, type HistoryRange, type InstrumentId, type MarketBatch, type ReplaySource, type ReferenceSnapshot, type SnapshotSet } from '@fledge/contracts';
import { practicePolicy, practiceSource, snapshotEligibility } from '@fledge/simulation-core';
import { Database, type Transaction } from '../../platform/database';
import { instruments } from '../../platform/schema';
import { ApiError } from '../../platform/errors';
import { AppConfig } from '../../platform/config';
import { BoundedCache } from './cache';
import { CoinReferenceAdapter, SolanaTokenAdapter } from './adapters';
import { ProviderClient } from './provider-client';
import { candidates, catalog } from './registry';
import { ChartStudies } from '../learning/chart-study';

@Injectable()
export class MarketService {
  readonly studies = new ChartStudies();
  private readonly cache = new BoundedCache(candidates.length, 20000);
  private readonly histories = new BoundedCache(40, 300000);
  private readonly historySources = new BoundedCache(candidates.length, 300000);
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
  // Same cache keys, source checks and per-quote permissions as detail reads.
  // One missing market must not invalidate its neighbours or trigger a fallback.
  async rows({ ids, field }: MarketBatch) {
    const rows = await Promise.all(ids.map(async id => {
      try {
        return { id, data: field === 'price' ? await this.price(id) : await this.history(id) };
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 503) throw error;
        return { id, data: null, code: error.code };
      }
    }));
    return { contractVersion: '1', field, rows };
  }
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
    const entry = (registry ?? (basis ? await this.registration() : catalog())).find(c => c.id === id)!;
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
    // Registrations and freshness may change while another feed is pending.
    if (Object.keys(result).length) {
      const current = await this.registration(), now = Date.now();
      for (const id of ids) {
        if (!current.some(c => c.id === id && c.valuationEnabled) || snapshotEligibility(result[id], now, practicePolicy)) delete result[id];
      }
    }
    return result;
  }
  async history(id: string, range?: HistoryRange, ohlc = false) {
    const candidate = this.candidate(id);
    const plan = historyPlan(candidate.sourcePattern, range, ohlc);
    if (!plan) throw new ApiError(400, 'UNSUPPORTED_HISTORY_PERIOD', 'Choose a shorter period for this source.');
    const sourceKey = `${id}:${candidate.sourcePattern}:${candidate.mint}:${candidate.unitBasis}:USD:${plan.sourceKey}`;
    const key = `${sourceKey}:${plan.range}:${plan.basis}:${plan.intervalSeconds}`;
    const failure = this.failures.get(sourceKey);
    if (failure && Date.now() < failure.until) throw failure.error;
    const history = await this.histories.get(key, async () => {
      const adapter = candidate.sourcePattern === 'coin-reference' ? this.coin : this.token;
      try {
        const source = await this.historySources.get(sourceKey, async () => {
          const cachedFailure = this.failures.get(sourceKey);
          if (cachedFailure && Date.now() < cachedFailure.until) throw cachedFailure.error;
          return candidate.sourcePattern === 'coin-reference'
            ? this.coin.historySeries(candidate, plan, ohlc)
            : this.token.historySeries(candidate, plan);
        });
        return adapter.windowed(source, plan);
      } catch (error) {
        if (error instanceof ApiError) this.failures.set(sourceKey, { until: Date.now() + 15000, error });
        throw error;
      }
    });
    return { contractVersion: '1', history, tradeEnabled: false, disabledReasons: ['HISTORICAL_ONLY'], attribution,
      lessons: { line: this.studies.open(history, false), candles: this.studies.open(history, true) } };
  }
  replayHistory(id: InstrumentId, source: ReplaySource, from: number, until: number) {
    const instrument = this.candidate(id);
    const start = from / 1000, end = until / 1000;
    return source.kind === 'coin-sample' ? this.coin.dailySamples(instrument, start, end)
      : this.token.dailyPool(instrument, source, end, (end - start) / 86400);
  }
}
