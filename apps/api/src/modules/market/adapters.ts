import { randomUUID } from 'node:crypto';
import Decimal from 'decimal.js';
import { historyPlan, positiveDecimal, snapshotSchema, type HistoryPlan, type HistoryRange, type HistoryWindow, type MarketHistoryPoint, type ReferenceSnapshot, type ReplaySource } from '@fledge/contracts';
import { ApiError } from '../../platform/errors';
import type { CandidateInstrument } from './registry';
import { replayPools } from './replay-source';
import { ProviderClient } from './provider-client';

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  return value as Record<string, unknown>;
}
function invalid() { return new ApiError(503, 'INVALID_PROVIDER_RESPONSE', 'The selected source did not return valid instrument data.'); }
function scalar(value: unknown): string {
  if (typeof value === 'string') return value;
  throw invalid();
}
function price(value: unknown): string {
  const raw = scalar(value);
  if (raw.length > 96 || !/^(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d{1,2})?$/.test(raw)) throw invalid();
  const exact = new Decimal(raw);
  if (!exact.isFinite() || exact.e > 29 || exact.e < -64) throw invalid();
  const result = positiveDecimal.safeParse(exact.toFixed());
  if (!result.success) throw invalid();
  return result.data;
}
function timestamp(value: unknown, milliseconds = false): string | null {
  if (value === null || value === undefined) return null;
  const raw = scalar(value);
  if (!/^\d{1,13}$/.test(raw)) throw invalid();
  // JS numbers are used only for bounded epoch/time metadata, never accounting.
  const epoch = Number(raw) * (milliseconds ? 1 : 1000);
  const date = new Date(epoch);
  if (!Number.isFinite(date.getTime()) || epoch <= 0 || epoch > 4102444800000) throw invalid();
  return date.toISOString();
}

export interface MarketHistory {
  instrumentId: CandidateInstrument['id']; sourceId: string; sourceKind: 'coin-reference' | 'solana-token';
  mint: string | null; network: string | null; pool: null; unitBasis: string; unitBasisVersion: 'unvalidated';
  currency: 'USD'; retrievedAt: string; priceSourceCompatibility: 'needs-manual-verification';
  coverage: { from: string | null; to: string | null; gaps: 'not-filled'; complete: false };
  points: MarketHistoryPoint[];
  window?: HistoryWindow;
}

abstract class Adapter {
  constructor(protected readonly client: ProviderClient, protected readonly now: () => Date = () => new Date()) {}
  // Coalesce simultaneous cache misses for the same endpoint. Each caller
  // reads its own exact-case key, so a missing or bad row fails in isolation.
  private readonly batches = new Map<string, { keys: Set<string>; response: Promise<Record<string, unknown>> }>();
  protected async simplePrice(endpoint: string, key: string) {
    let batch = this.batches.get(endpoint);
    if (!batch) {
      const keys = new Set<string>();
      const response = Promise.resolve().then(async () => {
        this.batches.delete(endpoint);
        const ids = [...keys].map(encodeURIComponent).join(',');
        return object(await this.client.get(`${endpoint}${ids}&vs_currencies=usd&include_last_updated_at=true&precision=full`));
      });
      batch = { keys, response };
      this.batches.set(endpoint, batch);
    }
    batch.keys.add(key);
    return object((await batch.response)[key]);
  }
  // For rolling samples use an elapsed lookback. For OHLC use N opening
  // slots including the currently forming interval. The upstream limit alone
  // is insufficient because days without swaps are omitted.
  windowed(history: MarketHistory, plan: HistoryPlan) {
    const end = Date.parse(history.retrievedAt), step = plan.intervalSeconds * 1000;
    const bars = plan.basis === 'candle-start';
    const start = bars ? Math.floor(end / step) * step - (plan.limit - 1) * step : end - plan.durationSeconds * 1000;
    if (history.points.some(p => Date.parse(p.at) > end || (bars && Date.parse(p.at) % step !== 0))) throw invalid();
    const points = history.points.filter(p => Date.parse(p.at) >= start);
    const window: HistoryWindow = { range: plan.range, basis: plan.basis, intervalSeconds: plan.intervalSeconds,
      requestedFrom: new Date(start).toISOString(), requestedTo: history.retrievedAt };
    return { ...history, window, points, coverage: { ...history.coverage, from: points[0]?.at ?? null, to: points.at(-1)?.at ?? null } };
  }
  protected snapshot(instrument: CandidateInstrument, decimalPrice: string, sourceId: string, providerUpdatedAt: string | null, lastTradeAt: string | null): ReferenceSnapshot {
    return snapshotSchema.parse({
      snapshotId: randomUUID(), instrumentId: instrument.id, sourceId, sourceKind: instrument.sourcePattern,
      network: instrument.network, mint: instrument.mint, pool: null,
      unitBasis: instrument.unitBasis, unitBasisVersion: 'unvalidated', currency: 'USD', decimalPrice,
      providerUpdatedAt, lastTradeAt, retrievedAt: this.now().toISOString(), validationStatus: 'unvalidated',
      freshnessStatus: 'not-evaluated', policyVersion: 'unapproved'
    });
  }
  protected historyResult(instrument: CandidateInstrument, sourceId: string, points: MarketHistory['points']): MarketHistory {
    points.sort((a, b) => a.at.localeCompare(b.at));
    if (new Set(points.map((p) => p.at)).size !== points.length) throw invalid();
    return {
      instrumentId: instrument.id, sourceId, sourceKind: instrument.sourcePattern, mint: instrument.mint,
      network: instrument.network, pool: null, unitBasis: instrument.unitBasis, unitBasisVersion: 'unvalidated',
      currency: 'USD', retrievedAt: this.now().toISOString(), priceSourceCompatibility: 'needs-manual-verification',
      coverage: { from: points[0]?.at ?? null, to: points.at(-1)?.at ?? null, gaps: 'not-filled', complete: false }, points
    };
  }
}

export class CoinReferenceAdapter extends Adapter {
  async price(instrument: CandidateInstrument) {
    if (instrument.sourcePattern !== 'coin-reference' || instrument.mint !== null) throw invalid();
    const data = await this.simplePrice('/simple/price?ids=', instrument.id);
    return this.snapshot(instrument, price(data.usd), 'coingecko:coin-reference', timestamp(data.last_updated_at), null);
  }
  async history(instrument: CandidateInstrument, range?: HistoryRange, ohlc = false) {
    if (instrument.sourcePattern !== 'coin-reference') throw invalid();
    const plan = historyPlan(instrument.sourcePattern, range, ohlc);
    if (!plan) throw invalid();
    return this.windowed(await this.historySeries(instrument, plan, ohlc), plan);
  }
  async historySeries(instrument: CandidateInstrument, plan: HistoryPlan, ohlc = plan.basis === 'candle-end') {
    if (instrument.sourcePattern !== 'coin-reference') throw invalid();
    if (ohlc) {
      const interval = plan.sourceDays === '90' ? '&interval=daily' : '';
      const rows = await this.client.get(`/coins/${instrument.id}/ohlc?vs_currency=usd&days=${plan.sourceDays}${interval}&precision=full`);
      if (!Array.isArray(rows) || rows.length > plan.sourceLimit) throw invalid();
      const points = rows.map((row: unknown) => {
        if (!Array.isArray(row) || row.length !== 5) throw invalid();
        const at = timestamp(row[0], true);
        const open = price(row[1]), high = price(row[2]), low = price(row[3]), close = price(row[4]);
        if (!at || new Decimal(high).lt(open) || new Decimal(high).lt(close) || new Decimal(low).gt(open) || new Decimal(low).gt(close)) throw invalid();
        return { at, open, high, low, price: close };
      });
      return this.historyResult(instrument, 'coingecko:coin-ohlc', points);
    }
    const interval = plan.sourceDays === '90' || plan.sourceDays === '365' ? '&interval=daily' : '';
    const data = object(await this.client.get(`/coins/${encodeURIComponent(instrument.id)}/market_chart?vs_currency=usd&days=${plan.sourceDays}${interval}&precision=full`));
    return this.samples(instrument, data, 'coingecko:coin-market-chart');
  }
  async dailySamples(instrument: CandidateInstrument, from: number, until: number) {
    if (instrument.sourcePattern !== 'coin-reference' || instrument.mint !== null) throw invalid();
    const data = object(await this.client.get(`/coins/${instrument.id}/market_chart/range?vs_currency=usd&from=${from}&to=${until - 1}&interval=daily&precision=full`));
    return this.samples(instrument, data, 'coingecko:coin-market-chart:daily');
  }
  private samples(instrument: CandidateInstrument, data: Record<string, unknown>, sourceId: string) {
    if (!Array.isArray(data.prices) || data.prices.length > 1000) throw invalid();
    const points = data.prices.map((row: unknown) => {
      if (!Array.isArray(row) || row.length !== 2) throw invalid();
      const at = timestamp(row[0], true);
      if (!at) throw invalid();
      return { at, price: price(row[1]) };
    });
    return this.historyResult(instrument, sourceId, points);
  }
}

export class SolanaTokenAdapter extends Adapter {
  // Explicit aggregate USD reference by exact Solana mint. This is not the
  // routed GeckoTerminal price, the chart's pool or a fallback for either.
  async aggregate(instrument: CandidateInstrument) {
    if (instrument.classification !== 'solana-protocol-token' || !instrument.mint || instrument.network !== 'solana') throw invalid();
    const data = await this.simplePrice('/simple/token_price/solana?contract_addresses=', instrument.mint);
    return this.snapshot(instrument, price(data.usd), 'coingecko:solana-mint-aggregate', timestamp(data.last_updated_at), null);
  }
  async price(instrument: CandidateInstrument) {
    if (instrument.sourcePattern !== 'solana-token' || !instrument.mint || instrument.network !== 'solana') throw invalid();
    const data = object(await this.client.get(`/onchain/simple/networks/solana/token_price/${instrument.mint}?include_last_trade_timestamp=true`));
    const attrs = object(object(data.data).attributes);
    const prices = object(attrs.token_prices);
    const times = object(attrs.last_trade_timestamp ?? {});
    return this.snapshot(instrument, price(prices[instrument.mint]), 'coingecko:solana-provider-routed-token', null, timestamp(times[instrument.mint]));
  }
  async history(instrument: CandidateInstrument, range?: HistoryRange) {
    if (instrument.sourcePattern !== 'solana-token' || !instrument.mint) throw invalid();
    const plan = historyPlan(instrument.sourcePattern, range);
    if (!plan) throw invalid();
    return this.windowed(await this.historySeries(instrument, plan), plan);
  }
  async historySeries(instrument: CandidateInstrument, plan: HistoryPlan) {
    if (instrument.sourcePattern !== 'solana-token' || !instrument.mint || !plan.sourceFrame || !plan.sourceAggregate) throw invalid();
    const frame = `${plan.sourceFrame}?aggregate=${plan.sourceAggregate}`;
    const data = object(await this.client.get(`/onchain/networks/solana/tokens/${instrument.mint}/ohlcv/${frame}&limit=${plan.sourceLimit}&currency=usd&include_empty_intervals=false`));
    const base = object(object(data.meta).base);
    if (base.address !== instrument.mint) throw invalid();
    return this.candles(instrument, data, 'coingecko:solana-most-liquid-pool-token-ohlcv', plan.sourceLimit);
  }
  async dailyPool(instrument: CandidateInstrument, source: Extract<ReplaySource, { kind: 'pool-close' }>, until: number, limit: number) {
    if (instrument.network !== 'solana' || instrument.mint !== source.mint || instrument.classification !== 'solana-protocol-token'
      || replayPools[instrument.id] !== source.pool) throw invalid();
    const data = object(await this.client.get(`/onchain/networks/solana/pools/${source.pool}/ohlcv/day?aggregate=1&before_timestamp=${until - 1}&limit=${limit}&currency=usd&token=base&include_empty_intervals=false`));
    const meta = object(data.meta), base = object(meta.base), quote = object(meta.quote);
    if (base.address !== instrument.mint || base.symbol !== instrument.symbol || base.coingecko_coin_id !== instrument.id
      || quote.address !== source.quoteMint || quote.symbol !== source.quoteSymbol || quote.coingecko_coin_id !== 'usd-coin') throw invalid();
    const history = this.candles(instrument, data, source.sourceId, limit);
    return { ...history, pool: source.pool };
  }
  private candles(instrument: CandidateInstrument, data: Record<string, unknown>, sourceId: string, limit: number) {
    const rows = object(object(data.data).attributes).ohlcv_list;
    if (!Array.isArray(rows) || rows.length > limit) throw invalid();
    const points = rows.map((row: unknown) => {
      if (!Array.isArray(row) || row.length !== 6) throw invalid();
      const at = timestamp(row[0]);
      if (!at) throw invalid();
      const open = price(row[1]), high = price(row[2]), low = price(row[3]), close = price(row[4]);
      const volume = scalar(row[5]);
      if (!/^(0|[1-9]\d{0,29})(\.\d{1,64})?$/.test(volume)) throw invalid();
      if (new Decimal(high).lt(open) || new Decimal(high).lt(close) || new Decimal(low).gt(open) || new Decimal(low).gt(close) || new Decimal(low).gt(high)) throw invalid();
      return { at, price: close, open, high, low, volume };
    });
    return this.historyResult(instrument, sourceId, points);
  }
}

export async function checkIdentity(client: ProviderClient, instrument: CandidateInstrument) {
  const data = object(await client.get(`/coins/${instrument.id}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false`));
  if (data.id !== instrument.id) throw invalid();
  if (instrument.mint && object(data.platforms).solana !== instrument.mint) throw invalid();
  return { id: instrument.id, mint: instrument.mint };
}
