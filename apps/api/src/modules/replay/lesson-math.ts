import Decimal from 'decimal.js';
import { z } from 'zod';
import { positiveDecimal, type HistoricalReplaySnapshot, type Rules } from '@fledge/contracts';
import {
  calculateTrade, noRules, SimulationError, valuePortfolio,
  type ExecutionPolicy, type Portfolio, type TradeCalculation
} from '@fledge/simulation-core';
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

function buy(portfolio: Portfolio, amountUsd: string, snapshot: HistoricalReplaySnapshot, rules: Rules) {
  return calculateTrade(portfolio, {
    contractVersion: '1', instrumentId: 'raydium', action: 'buy', amountUsd,
    closePosition: false, privateContent: { reason: 'learn' }
  }, snapshot, { raydium: snapshot }, rules, Date.parse(snapshot.periodEnd), replayPolicy);
}

function afterRayBuy(portfolio: Portfolio, buyResult: TradeCalculation): Portfolio {
  return { ...portfolio, cash: buyResult.resultingCash, positions: [buyResult.position] };
}

const startingPortfolio: Portfolio = { startingCash: replayTerms.startingCashUsd, cash: replayTerms.startingCashUsd, positions: [], paused: false };
// The historical opening position predates a family's chosen practice limit.
const openingPortfolio = afterRayBuy(startingPortfolio, buy(startingPortfolio, replayTerms.openingBuyUsd, snapshotFor(rayReplayDates[0]), noRules));

function describePortfolio(portfolio: Portfolio, snapshot: HistoricalReplaySnapshot): ReplayPortfolio {
  const valuation = valuePortfolio(portfolio, { raydium: snapshot }, Date.parse(snapshot.periodEnd), replayPolicy);
  if (valuation.status !== 'complete') throw new Error('The recorded RAY position requires a complete valuation.');
  return {
    cashUsd: valuation.cash, holdingValueUsd: valuation.holdingsValue, portfolioValueUsd: valuation.totalValue,
    allocationPercent: valuation.holdings[0]?.allocationPercent ?? '0', units: portfolio.positions[0]?.units ?? '0'
  };
}

function dollars(cents: bigint) { return new Decimal(cents.toString()).div(100).toFixed(2); }

// There are two supported candles and 100 integer caps. Only validated pairs enter this cache.
const maximumBuys = new Map<string, string>();
function maximumBuy(snapshot: HistoricalReplaySnapshot, cap: Rules) {
  const key = `${snapshot.snapshotId}:${cap.maxAllocationPercent}`;
  const cached = maximumBuys.get(key);
  if (cached !== undefined) return cached;
  // On a single-asset buy at one price, concentration is monotone. Search
  // whole cents using the actual rule and fractional-unit rounding at each step.
  let low = 0n;
  let high = BigInt(new Decimal(openingPortfolio.cash).times(100).toFixed(0));
  while (low < high) {
    const middle = (low + high + 1n) / 2n;
    try {
      buy(openingPortfolio, dollars(middle), snapshot, cap);
      low = middle;
    } catch (error) {
      if (!(error instanceof SimulationError) || error.code !== 'RULE_BLOCKED') throw error;
      high = middle - 1n;
    }
  }
  const maximum = dollars(low);
  maximumBuys.set(key, maximum);
  return maximum;
}

export function replayPortfolio(date: RayReplayDate): ReplayPortfolio {
  return describePortfolio(openingPortfolio, snapshotFor(date));
}

export function quoteReplayBuy(date: RayReplayDate, input: string, limitPercent: string = replayTerms.limitPercent): ReplayBuyQuote {
  const amountUsd = new Decimal(replayBuyAmountSchema.parse(input)).toFixed(2);
  const cap: Rules = { ...noRules, maxAllocationPercent: lessonAllocationLimitSchema.parse(limitPercent) };
  const snapshot = snapshotFor(date);
  const market = getRayReplayQuote(date);
  const base = {
    date, periodEnd: market.periodEnd, priceUsd: market.priceUsd, source: market.source,
    amountUsd, limitPercent, maxAllowedBuyUsd: maximumBuy(snapshot, cap), before: describePortfolio(openingPortfolio, snapshot)
  };
  let result: TradeCalculation;
  let reason: ReplayBuyQuote['reason'] = null;
  try {
    result = buy(openingPortfolio, amountUsd, snapshot, cap);
  } catch (error) {
    if (!(error instanceof SimulationError)) throw error;
    if (error.code === 'INSUFFICIENT_CASH') {
      return { ...base, after: null, unitsBought: null, roundingResidualUsd: null, allowed: false, reason: 'INSUFFICIENT_CASH' };
    }
    if (error.code !== 'RULE_BLOCKED') throw error;
    // Preview the counterfactual ledger for a discussion or a scoped exception.
    result = buy(openingPortfolio, amountUsd, snapshot, noRules);
    reason = 'MAX_ALLOCATION';
  }
  return {
    ...base, after: describePortfolio(afterRayBuy(openingPortfolio, result), snapshot), unitsBought: result.units,
    roundingResidualUsd: result.roundingResidualUsd, allowed: reason === null, reason
  };
}
