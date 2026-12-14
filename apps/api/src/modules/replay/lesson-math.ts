import Decimal from 'decimal.js';
import { z } from 'zod';
import { positiveDecimal, type HistoricalReplaySnapshot, type Rules } from '@fledge/contracts';
import { noRules, type ExecutionPolicy } from '@fledge/simulation-core';
import { singleAsset } from './single-asset';
import { getRayReplayQuote, rayReplayDates, type RayReplayDate } from './ray-market';

export const replayTerms = Object.freeze({ startingCashUsd: '100', openingBuyUsd: '20', limitPercent: '25' });
export const lessonAllocationLimitSchema = z.string().regex(/^(?:[1-9]\d?|100)$/, 'Use a whole percentage from 1 through 100.');
// These precision choices apply only to the hypothetical ledger in this lesson.
// The paper ledger carries fractional RAY to 12 places and retains the USD residual.
const replayPolicy: ExecutionPolicy = {
  numeric: {
    scope: 'historical-replay', version: 'ray-daily-close-paper-usd-v1', usdScale: 2,
    priceScale: 24, percentScale: 2, unitScale: 12, basisScale: 40, calculationPrecision: 80,
    maxUsd: '1000000', maxPrice: '1000000', maxUnits: '1000000000'
  },
  freshness: {
    version: 'ray-completed-candle-v1', maxProviderAgeMs: 0, maxRetrievalAgeMs: 0, previewValidityMs: 0
  }
};

export const replayBuyAmountSchema = positiveDecimal.pipe(z.string()
  .regex(/^\d+(?:\.\d{1,2})?$/, 'Enter a dollar amount in whole cents.')
  .refine((amount) => new Decimal(amount).lte(replayPolicy.numeric.maxUsd), 'Amount exceeds the lesson limit.'));

export interface ReplayPortfolio {
  cashUsd: string;
  holdingValueUsd: string;
  portfolioValueUsd: string;
  allocationPercent: string;
  units: string;
}

export interface ReplayBuyQuote {
  date: RayReplayDate;
  periodEnd: string;
  source: ReturnType<typeof getRayReplayQuote>['source'];
  priceUsd: string;
  amountUsd: string;
  limitPercent: string;
  maxAllowedBuyUsd: string;
  before: ReplayPortfolio;
  after: ReplayPortfolio | null;
  unitsBought: string | null;
  roundingResidualUsd: string | null;
  allowed: boolean;
  reason: 'MAX_ALLOCATION' | 'INSUFFICIENT_CASH' | null;
}

// A repeat visit to the same candle refers to the same recorded price observation.
const snapshotIds: Record<RayReplayDate, string> = {
  '2026-12-05': 'c626d092-e8e1-44df-906a-26d77680a517',
  '2026-12-06': 'f1173d2b-6f92-4bb6-b653-43c1b33edb60'
};

function snapshotFor(date: RayReplayDate): HistoricalReplaySnapshot {
  const { source, priceUsd, periodStart, periodEnd } = getRayReplayQuote(date);
  return {
    snapshotId: snapshotIds[date], instrumentId: source.instrumentId, sourceKind: 'historical-replay',
    sourceId: `geckoterminal:solana:${source.pool}:usd-daily-close`, network: source.network,
    mint: source.mint, pool: source.pool, currency: source.currency, unitBasis: 'raw-token',
    unitBasisVersion: 'ray-paper-units-v1', decimalPrice: priceUsd, providerUpdatedAt: null, lastTradeAt: null,
    periodStart, periodEnd, retrievedOn: source.retrievedOn, validationStatus: 'historical-replay',
    freshnessStatus: 'completed-candle', policyVersion: replayPolicy.freshness.version
  };
}

const lesson = singleAsset(replayPolicy, replayTerms.startingCashUsd, replayTerms.openingBuyUsd, snapshotFor(rayReplayDates[0]));

// There are two supported candles and 100 integer caps. Only validated pairs enter this cache.
const maximumBuys = new Map<string, string>();
function maximumBuy(snapshot: HistoricalReplaySnapshot, cap: Rules) {
  const key = `${snapshot.snapshotId}:${cap.maxAllocationPercent}`;
  const cached = maximumBuys.get(key);
  if (cached !== undefined) return cached;
  const maximum = lesson.maximum(snapshot, cap);
  maximumBuys.set(key, maximum);
  return maximum;
}

export function replayPortfolio(date: RayReplayDate): ReplayPortfolio {
  return lesson.describe(snapshotFor(date));
}

export function quoteReplayBuy(date: RayReplayDate, input: string, limitPercent: string = replayTerms.limitPercent): ReplayBuyQuote {
  const amountUsd = new Decimal(replayBuyAmountSchema.parse(input)).toFixed(2);
  const cap: Rules = { ...noRules, maxAllocationPercent: lessonAllocationLimitSchema.parse(limitPercent) };
  const snapshot = snapshotFor(date);
  const market = getRayReplayQuote(date);
  const base = {
    date, periodEnd: market.periodEnd, priceUsd: market.priceUsd, source: market.source,
    amountUsd, limitPercent, maxAllowedBuyUsd: maximumBuy(snapshot, cap), before: lesson.describe(snapshot)
  };
  return { ...base, ...lesson.preview(snapshot, amountUsd, cap) };
}
