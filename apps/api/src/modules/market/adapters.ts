import { randomUUID } from 'node:crypto';
import Decimal from 'decimal.js';
import { positiveDecimal, snapshotSchema, type ReferenceSnapshot } from '@fledge/contracts';
import { ApiError } from '../../platform/errors';
import type { CandidateInstrument } from './registry';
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
  points: { at: string; price: string; open?: string; high?: string; low?: string; volume?: string }[];
}

abstract class Adapter {
  constructor(protected readonly client: ProviderClient, protected readonly now: () => Date = () => new Date()) {}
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
    const raw = object(await this.client.get(`/simple/price?ids=${encodeURIComponent(instrument.id)}&vs_currencies=usd&include_last_updated_at=true&precision=full`));
    const data = object(raw[instrument.id]);
    return this.snapshot(instrument, price(data.usd), 'coingecko:coin-reference', timestamp(data.last_updated_at), null);
  }
  async history(instrument: CandidateInstrument) {
    if (instrument.sourcePattern !== 'coin-reference') throw invalid();
    const data = object(await this.client.get(`/coins/${encodeURIComponent(instrument.id)}/market_chart?vs_currency=usd&days=7&precision=full`));
    if (!Array.isArray(data.prices) || data.prices.length > 1000) throw invalid();
    const points = data.prices.map((row: unknown) => {
      if (!Array.isArray(row) || row.length !== 2) throw invalid();
      const at = timestamp(row[0], true);
      if (!at) throw invalid();
      return { at, price: price(row[1]) };
    });
    return this.historyResult(instrument, 'coingecko:coin-market-chart', points);
  }
}

export class SolanaTokenAdapter extends Adapter {
  async price(instrument: CandidateInstrument) {
    if (instrument.sourcePattern !== 'solana-token' || !instrument.mint || instrument.network !== 'solana') throw invalid();
    const data = object(await this.client.get(`/onchain/simple/networks/solana/token_price/${instrument.mint}`));
    const attrs = object(object(data.data).attributes);
    const prices = object(attrs.token_prices);
    const times = attrs.last_trade_timestamp === undefined ? {} : object(attrs.last_trade_timestamp);
    return this.snapshot(instrument, price(prices[instrument.mint]), 'coingecko:solana-provider-routed-token', null, timestamp(times[instrument.mint]));
  }
  async history(instrument: CandidateInstrument) {
    if (instrument.sourcePattern !== 'solana-token' || !instrument.mint) throw invalid();
    const data = object(await this.client.get(`/onchain/networks/solana/tokens/${instrument.mint}/ohlcv/day?aggregate=1&limit=30&currency=usd&include_empty_intervals=false`));
    const base = object(object(data.meta).base);
    if (base.address !== instrument.mint) throw invalid();
    const rows = object(object(data.data).attributes).ohlcv_list;
    if (!Array.isArray(rows) || rows.length > 30) throw invalid();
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
    return this.historyResult(instrument, 'coingecko:solana-most-liquid-pool-token-ohlcv', points);
  }
}

export async function checkIdentity(client: ProviderClient, instrument: CandidateInstrument) {
  const data = object(await client.get(`/coins/${instrument.id}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false`));
  if (data.id !== instrument.id) throw invalid();
  if (instrument.mint && object(data.platforms).solana !== instrument.mint) throw invalid();
  return { id: instrument.id, mint: instrument.mint };
}
