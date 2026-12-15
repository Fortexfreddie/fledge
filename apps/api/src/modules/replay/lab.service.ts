import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import {
  attribution, replayCatalogSchema, replayDays, replayHistorySchema, replayResultSchema,
  type InstrumentId, type ReplayDays, type ReplayHistory, type ReplayInstrument, type ReplayObservation,
  type ReplayScenario, type SimulationSnapshot
} from '@fledge/contracts';
import { noRules, type ExecutionPolicy } from '@fledge/simulation-core';
import { ApiError } from '../../platform/errors';
import { BoundedCache } from '../market/cache';
import { MarketService } from '../market/market.service';
import { candidates, type CandidateInstrument } from '../market/registry';
import { Clock } from '../trading/runtime';
import { rayReplaySource } from './ray-market';
import { singleAsset } from './single-asset';

const day = 86400000;
const isoDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const D = Decimal.clone({ precision: 160, rounding: Decimal.ROUND_HALF_EVEN });
const policy: ExecutionPolicy = {
  numeric: {
    scope: 'historical-replay', version: 'lab-usd-v1', usdScale: 2, priceScale: 64, percentScale: 0,
    unitScale: 12, basisScale: 76, calculationPrecision: D.precision, maxUsd: '1000000',
    maxPrice: '999999999.999999999999', maxUnits: '1e70'
  },
  freshness: { version: 'lab-daily-v1', maxProviderAgeMs: 0, maxRetrievalAgeMs: 0, previewValidityMs: 0 }
};
const pools: Partial<Record<InstrumentId, string>> = {
  raydium: rayReplaySource.pool,
  'jupiter-exchange-solana': 'Et6HnPjetV8AzmxNAfzKJ6ax5VM82ZB7phY465Ns5iZW'
};

function capability(candidate: CandidateInstrument): ReplayInstrument {
  const { id, symbol, name, network, mint, unitBasis } = candidate;
  const info = { id, name, symbol };
  const days = replayDays.options;
  if (candidate.classification === 'tokenized-equity-exposure') return {
    ...info, eligible: false, reason: 'UNIT_HISTORY_UNVERIFIED',
    explanation: `${symbol} is tokenized exposure, not shares. We can’t yet match past raw token prices to the dated balance adjustments for splits, dividends and rebases.`
  };
  if (candidate.sourcePattern === 'coin-reference' && !mint && unitBasis !== 'raw-token') {
    return { ...info, eligible: true, days, source: {
      kind: 'coin-sample', sourceId: 'coingecko:coin-market-chart:daily', network, mint: null, pool: null, unitBasis
    } };
  }
  const pool = pools[id];
  if (pool && mint && network === 'solana' && unitBasis === 'raw-token') return {
    ...info, eligible: true, days, source: {
      kind: 'pool-close', sourceId: `geckoterminal:solana:${pool}:usd-daily-close`, network, mint, pool, unitBasis,
      quoteMint: rayReplaySource.quoteMint, quoteSymbol: rayReplaySource.quoteSymbol
    }
  };
  return { ...info, eligible: false, reason: 'SOURCE_UNAVAILABLE', explanation: 'No compatible historical source is registered.' };
}

const catalog = replayCatalogSchema.parse({ contractVersion: '1', instruments: candidates.map(capability), attribution });

// UUIDv8 content address. Re-fetching identical data keeps the reference, but
// changing a source, unit policy, time or price invalidates it even after restart.
function observationId(key: unknown) {
  const bytes = createHash('sha256').update(JSON.stringify(key)).digest();
  bytes[6] = (bytes[6]! & 15) | 128;
  bytes[8] = (bytes[8]! & 63) | 128;
  const hex = bytes.toString('hex', 0, 16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

type Evidence = Pick<ReplayHistory, 'instrument' | 'retrievedAt'>;
function snapshot({ instrument, retrievedAt }: Evidence, point: ReplayObservation): Extract<SimulationSnapshot, { validationStatus: 'historical-replay' }> {
  const { id, source } = instrument;
  const common = {
    instrumentId: id, snapshotId: point.id, decimalPrice: point.priceUsd, currency: 'USD',
    unitBasis: source.unitBasis, unitBasisVersion: `${id}:${policy.numeric.version}`,
    providerUpdatedAt: null, lastTradeAt: null, validationStatus: 'historical-replay', policyVersion: policy.freshness.version
  } as const;
  if (source.kind === 'pool-close' && point.periodEnd) return {
    ...common, sourceKind: 'historical-replay', sourceId: source.sourceId, network: source.network, mint: source.mint, pool: source.pool,
    periodStart: point.at, periodEnd: point.periodEnd, freshnessStatus: 'completed-candle', retrievedOn: retrievedAt.slice(0, 10)
  };
  if (source.kind === 'coin-sample' && (id === 'bitcoin' || id === 'ethereum' || id === 'solana')) return {
    ...common, instrumentId: id, sourceKind: 'historical-sample', sourceId: source.sourceId, network: source.network, mint: null, pool: null,
    observedAt: point.at, retrievedAt, freshnessStatus: 'observed'
  };
  throw new ApiError(503, 'INVALID_PROVIDER_RESPONSE', 'Source and observation are incompatible.');
}

@Injectable()
export class LabService {
  private readonly cache = new BoundedCache(32, 15 * 60 * 1000, () => this.clock.now().getTime());
  private readonly failures = new Map<string, { until: number; error: ApiError }>();
  constructor(private readonly market: MarketService, private readonly clock: Clock) {}

  catalog() { return catalog; }

  async history(id: InstrumentId, days: ReplayDays): Promise<ReplayHistory> {
    const instrument = catalog.instruments.find(i => i.id === id);
    if (!instrument?.eligible) throw new ApiError(422, 'REPLAY_UNSUPPORTED', instrument?.explanation ?? 'Unknown instrument.');
    const { source } = instrument;
    const now = this.clock.now().getTime();
    const until = Math.floor(now / day) * day, from = until - Number(days) * day;
    const key = JSON.stringify([id, source, 'USD', 'daily', from, until]);
    const failure = this.failures.get(key);
    if (failure && failure.until > now) throw failure.error;
    return this.cache.get(key, async () => {
      const raw = await this.market.replayHistory(id, source, from, until).catch(error => {
        if (error instanceof ApiError) {
          for (const [k, f] of this.failures) if (f.until <= now) this.failures.delete(k);
          this.failures.set(key, { until: now + 15000, error });
        }
        throw error;
      });
      if (raw.instrumentId !== id || raw.sourceId !== source.sourceId || raw.mint !== source.mint || raw.network !== source.network
        || raw.pool !== source.pool || raw.unitBasis !== source.unitBasis || raw.currency !== 'USD') {
        throw new ApiError(503, 'INVALID_PROVIDER_RESPONSE', 'Incompatible market history.');
      }
      const observations: ReplayObservation[] = [];
      for (const { at, price } of raw.points) {
        const time = Date.parse(at);
        if (time < from || time >= until || time % day !== 0) continue;
        const close = source.kind === 'pool-close';
        const end = close ? time + day : time;
        if (end > Date.parse(raw.retrievedAt) || new D(price).gt(policy.numeric.maxPrice)) continue;
        observations.push({
          id: observationId([policy.numeric.version, id, source, 'USD', at, end, price]), date: isoDate(time), at,
          priceUsd: price, periodEnd: close ? new Date(end).toISOString() : null, completed: close ? true : null
        });
      }
      const present = new Set(observations.map(p => p.date));
      const missing = Array.from({ length: Number(days) }, (_, i) => isoDate(from + i * day)).filter(d => !present.has(d));
      const result = replayHistorySchema.safeParse({
        contractVersion: '1', instrument, observations, attribution, resolution: 'daily', currency: 'USD', retrievedAt: raw.retrievedAt,
        coverage: {
          days, requestedFrom: isoDate(from), requestedTo: isoDate(until - day), from: observations[0]?.date ?? null,
          to: observations.at(-1)?.date ?? null, missing, status: observations.length < 2 ? 'insufficient' : missing.length ? 'partial' : 'complete'
        }
      });
      if (!result.success) throw new ApiError(503, 'INVALID_PROVIDER_RESPONSE', 'Invalid historical observations.');
      return result.data;
    });
  }

  async preview(scenario: ReplayScenario) {
    const history = await this.history(scenario.instrumentId, scenario.days);
    const opening = history.observations.find(o => o.id === scenario.openingId);
    const comparison = history.observations.find(o => o.id === scenario.comparisonId);
    if (!opening || !comparison) throw new ApiError(409, 'REPLAY_OBSERVATION_CHANGED', 'Reload history and select two available observations.');
    if (opening.date >= comparison.date) throw new ApiError(400, 'VALIDATION_ERROR', 'The comparison must be later than the opening.');
    return replayResultSchema.parse({ scenario, opening, comparison, ...evaluateReplay(history, opening, comparison, scenario) });
  }
}

export const replayPolicyVersion = policy.numeric.version;

/** A change of policy, source, dates or decimal closes must never silently reprice a published lesson. */
export function recordedPair(id: InstrumentId, retrievedAt: string, prices: readonly [string, string], ids: readonly [string, string]) {
  const instrument = catalog.instruments.find(i => i.id === id);
  if (!instrument?.eligible || instrument.source.kind !== 'pool-close') throw new Error('Unknown recorded market');
  const { source } = instrument;
  function point(index: 0 | 1): ReplayObservation {
    const start = Date.UTC(2026, 11, 5 + index), end = start + day, at = new Date(start).toISOString();
    const priceUsd = prices[index];
    if (Date.parse(retrievedAt) < end || observationId([policy.numeric.version, id, source, 'USD', at, end, priceUsd]) !== ids[index]) {
      throw new Error('Recorded observation identity changed');
    }
    return { id: ids[index], date: isoDate(start), at, priceUsd, periodEnd: new Date(end).toISOString(), completed: true };
  }
  return { instrument, retrievedAt, opening: point(0), comparison: point(1) };
}

export function evaluateReplay(history: Evidence, opening: ReplayObservation, comparison: ReplayObservation,
  scenario: Pick<ReplayScenario, 'startingCashUsd' | 'openingBuyUsd' | 'limitPercent' | 'amountUsd'>) {
    const ledger = singleAsset(policy, scenario.startingCashUsd, scenario.openingBuyUsd, snapshot(history, opening));
    const mark = snapshot(history, comparison);
    const initial = ledger.describe(snapshot(history, opening)), before = ledger.describe(mark);
    const cap = { ...noRules, maxAllocationPercent: scenario.limitPercent };
    const room = new D(scenario.limitPercent).minus(before.allocationPercent);
    return {
      initial, before, openingResidualUsd: ledger.openingResidualUsd,
      priceChangePercent: new D(comparison.priceUsd).minus(opening.priceUsd).times(100).div(opening.priceUsd).toFixed(),
      portfolioChangeUsd: new D(before.portfolioValueUsd).minus(initial.portfolioValueUsd).toFixed(),
      alreadyOverLimit: room.lt(0), availableAllocationPercent: D.max(room, 0).toFixed(), maxAllowedBuyUsd: ledger.maximum(mark, cap),
      purchase: scenario.amountUsd ? ledger.preview(mark, scenario.amountUsd, cap) : null,
      unitScale: policy.numeric.unitScale, modeledFeesAndSlippage: false, attribution
    };
}
