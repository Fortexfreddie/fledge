import Decimal from 'decimal.js';
import { matchesPracticeSource, practicePolicy } from './practice';
export * from './practice';
export * from './study';
export * from './portfolio-activities';
import {
  decimalString, historicalReplaySnapshotSchema, historicalSampleSchema, positiveDecimal, rulesSchema, snapshotSchema, tradeCommandSchema,
  type InstrumentId, type Rules, type SimulationSnapshot, type SnapshotSet, type TradeCommand
} from '@fledge/contracts';

export class SimulationError extends Error {
  constructor(public readonly code: string, message: string, public readonly details?: Record<string, unknown>) { super(message); }
}

export interface NumericPolicy {
  version: string;
  scope: 'test-only-fixture' | 'approved-live' | 'historical-replay';
  usdScale: number;
  priceScale: number;
  percentScale: number;
  unitScale: number;
  basisScale: number;
  calculationPrecision: number;
  maxUsd: string;
  maxPrice: string;
  maxUnits: string;
  closeSettlement?: 'exact';
}
export interface ExecutionPolicy {
  numeric: NumericPolicy;
  freshness: { version: string; maxProviderAgeMs: number; maxRetrievalAgeMs: number; previewValidityMs: number };
}
export interface Position {
  instrumentId: InstrumentId;
  units: string;
  remainingBasisUsd: string;
  realizedPnlUsd: string;
  unitBasisVersion: string;
}
export interface Portfolio {
  startingCash: string;
  cash: string;
  positions: Position[];
  paused: boolean;
}
export const noRules: Rules = { allowlist: null, maxBuyUsd: null, maxAllocationPercent: null, lossThresholdUsd: null };

function arithmetic(policy: NumericPolicy) {
  // Never mutate decimal.js global settings (browser and server may coexist).
  return Decimal.clone({ precision: policy.calculationPrecision, rounding: Decimal.ROUND_HALF_EVEN, toExpNeg: -100, toExpPos: 100 });
}
export function validateAmount(value: string, policy: NumericPolicy): string {
  const parsed = positiveDecimal.safeParse(value);
  if (!parsed.success) throw new SimulationError('INVALID_AMOUNT', 'Use a bounded positive decimal string.');
  const D = arithmetic(policy);
  const amount = new D(value);
  if ((value.split('.')[1]?.length ?? 0) > policy.usdScale || amount.gt(policy.maxUsd)) throw new SimulationError('INVALID_AMOUNT', 'Amount exceeds the selected policy precision or bound.');
  return amount.toFixed();
}
export function validateRules(rules: Rules, policy: NumericPolicy): Rules {
  const parsed = rulesSchema.parse(rules);
  if (parsed.maxBuyUsd) validateAmount(parsed.maxBuyUsd, policy);
  if (parsed.lossThresholdUsd) validateAmount(parsed.lossThresholdUsd, policy);
  if (parsed.maxAllocationPercent) {
    const limit = new (arithmetic(policy))(parsed.maxAllocationPercent);
    if (limit.gt(100) || (parsed.maxAllocationPercent.split('.')[1]?.length ?? 0) > policy.percentScale) throw new SimulationError('INVALID_RULE', 'Allocation exceeds the selected policy precision or 100%.');
  }
  return parsed;
}
export function snapshotEligibility(snapshot: SimulationSnapshot | undefined, nowMs: number, policy: ExecutionPolicy): string | null {
  if (!snapshot) return 'PRICE_UNAVAILABLE';
  const sample = snapshot.sourceKind === 'historical-sample';
  const replay = sample || snapshot.sourceKind === 'historical-replay';
  if (replay !== (policy.numeric.scope === 'historical-replay')) return 'SOURCE_NOT_VALIDATED';
  const schema = sample ? historicalSampleSchema : replay ? historicalReplaySnapshotSchema : snapshotSchema;
  if (!schema.safeParse(snapshot).success) return 'PRICE_UNAVAILABLE';
  const D = arithmetic(policy.numeric);
  if (new D(snapshot.decimalPrice).gt(policy.numeric.maxPrice) || new D(snapshot.decimalPrice).decimalPlaces() > policy.numeric.priceScale) return 'PRICE_UNAVAILABLE';
  if (snapshot.policyVersion !== policy.freshness.version) return 'SOURCE_NOT_VALIDATED';
  if (sample) return Date.parse(snapshot.observedAt) === nowMs ? null : 'PRICE_STALE';
  if (snapshot.sourceKind === 'historical-replay') {
    // A replay is evaluated at its own completed candle's boundary. Capturing
    // the historical source later does not turn the close into a live quote.
    return Date.parse(snapshot.periodEnd) === nowMs ? null : 'PRICE_STALE';
  }
  const expectedStatus = policy.numeric.scope === 'approved-live' ? 'validated' : 'test-only-fixture';
  if (snapshot.validationStatus !== expectedStatus || (snapshot.sourceKind === 'fixture') !== (policy.numeric.scope === 'test-only-fixture')) return 'SOURCE_NOT_VALIDATED';
  const live = policy.numeric.scope === 'approved-live';
  if (live && (!matchesPracticeSource(snapshot) || policy.numeric.version !== practicePolicy.numeric.version || snapshot.freshnessStatus !== 'eligible' || snapshot.lastTradeAt !== null)) return 'SOURCE_NOT_VALIDATED';
  const providerTime = snapshot.providerUpdatedAt ?? (live ? null : snapshot.lastTradeAt);
  if (!providerTime || !Number.isFinite(nowMs)) return 'PRICE_UNAVAILABLE';
  const providerAge = nowMs - Date.parse(providerTime);
  const retrievalAge = nowMs - Date.parse(snapshot.retrievedAt);
  if (providerAge < retrievalAge || retrievalAge < 0 || providerAge >= policy.freshness.maxProviderAgeMs || retrievalAge >= policy.freshness.maxRetrievalAgeMs) return 'PRICE_STALE';
  return null;
}
export function requireSnapshot<T extends SimulationSnapshot>(snapshot: T | undefined, nowMs: number, policy: ExecutionPolicy): T {
  const error = snapshotEligibility(snapshot, nowMs, policy);
  if (error || !snapshot) throw new SimulationError(error ?? 'PRICE_UNAVAILABLE', 'An eligible reference price is required.');
  return snapshot;
}

type Mark = { instrumentId: InstrumentId; valueUsd: string; unrealizedPnlUsd: string };
export type Valuation =
  | { status: 'complete'; cash: string; holdingsValue: string; totalValue: string; unrealizedPnlUsd: string; realizedPnlUsd: string; roundPnlUsd: string; returnPercent: string; holdings: (Mark & { allocationPercent: string })[] }
  | { status: 'incomplete'; cash: string; missingInstruments: InstrumentId[]; totalValue: null; roundPnlUsd: null; returnPercent: null; realizedPnlUsd: string; holdings: (Mark & { allocationPercent: null })[] };

// Ratios can repeat indefinitely. Only bound projections, never rule comparisons,
// stored cash, quantities or basis. Replay has its own wider wire contract.
function ratio(value: Decimal, policy: NumericPolicy) {
  return policy.scope === 'historical-replay' ? value.toFixed() : value.toDP(64, Decimal.ROUND_HALF_EVEN).toFixed();
}

export function heldInstruments(held: Position[], extra?: InstrumentId) {
  return [...new Set([...held.filter(p => !new Decimal(p.units).isZero()).map(p => p.instrumentId), ...(extra ? [extra] : [])])];
}

export function valuePortfolio(portfolio: Portfolio, snapshots: SnapshotSet<SimulationSnapshot>, nowMs: number, policy: ExecutionPolicy): Valuation {
  const D = arithmetic(policy.numeric);
  const missing: InstrumentId[] = [];
  let holdingValue = new D(0), basis = new D(0), realized = new D(0);
  const holdingValues: Mark[] = [];
  for (const position of portfolio.positions) {
    realized = realized.plus(position.realizedPnlUsd);
    if (new D(position.units).isZero()) continue;
    const snapshot = snapshots[position.instrumentId];
    if (snapshotEligibility(snapshot, nowMs, policy) || !snapshot || snapshot.unitBasisVersion !== position.unitBasisVersion || snapshot.instrumentId !== position.instrumentId) {
      missing.push(position.instrumentId);
      continue;
    }
    const value = new D(position.units).times(snapshot.decimalPrice);
    holdingValue = holdingValue.plus(value);
    basis = basis.plus(position.remainingBasisUsd);
    holdingValues.push({ instrumentId: position.instrumentId, valueUsd: value.toFixed(), unrealizedPnlUsd: value.minus(position.remainingBasisUsd).toFixed() });
  }
  if (missing.length) return { status: 'incomplete', cash: portfolio.cash, missingInstruments: missing, totalValue: null, roundPnlUsd: null, returnPercent: null,
    realizedPnlUsd: realized.toFixed(), holdings: holdingValues.map(h => ({ ...h, allocationPercent: null })) };
  const total = holdingValue.plus(portfolio.cash), pnl = total.minus(portfolio.startingCash);
  return {
    status: 'complete', cash: portfolio.cash, holdingsValue: holdingValue.toFixed(), totalValue: total.toFixed(),
    unrealizedPnlUsd: holdingValue.minus(basis).toFixed(), realizedPnlUsd: realized.toFixed(), roundPnlUsd: pnl.toFixed(),
    returnPercent: ratio(pnl.times(100).div(portfolio.startingCash), policy.numeric),
    holdings: holdingValues.map((h) => ({ ...h, allocationPercent: total.isZero() ? '0' : ratio(new D(h.valueUsd).times(100).div(total), policy.numeric) }))
  };
}

export function shouldLatchPause(portfolio: Portfolio, valuation: Valuation, rules: Rules, policy: NumericPolicy): boolean {
  if (portfolio.paused) return true;
  if (!rules.lossThresholdUsd || valuation.status !== 'complete') return false;
  const D = arithmetic(policy);
  return new D(portfolio.startingCash).minus(valuation.totalValue).gte(rules.lossThresholdUsd);
}

export interface TradeCalculation {
  amountUsd: string; units: string; acceptedPrice: string; roundingResidualUsd: string;
  resultingCash: string; position: Position; basisRemovedUsd: string; realizedPnlUsd: string;
  resultingAllocationPercent: string | null; rulesChecked: string[]; pauseAfterFill: boolean;
}

export function afterTrade(portfolio: Portfolio, trade: Pick<TradeCalculation, 'position' | 'resultingCash'>): Portfolio {
  return { ...portfolio, cash: trade.resultingCash, positions: [...portfolio.positions.filter(p => p.instrumentId !== trade.position.instrumentId), trade.position] };
}

export function calculateTrade(portfolio: Portfolio, command: TradeCommand, accepted: SimulationSnapshot, valuationSnapshots: SnapshotSet<SimulationSnapshot>, rules: Rules, nowMs: number, policy: ExecutionPolicy): TradeCalculation {
  tradeCommandSchema.parse(command);
  validateRules(rules, policy.numeric);
  const priceSnapshot = requireSnapshot(accepted, nowMs, policy);
  if (priceSnapshot.instrumentId !== command.instrumentId) throw new SimulationError('SOURCE_MISMATCH', 'Instrument identity does not match.');
  const targetReference = valuationSnapshots[command.instrumentId] ?? accepted;
  if (targetReference.instrumentId !== command.instrumentId || targetReference.sourceId !== accepted.sourceId || targetReference.sourceKind !== accepted.sourceKind
    || targetReference.network !== accepted.network || targetReference.mint !== accepted.mint || targetReference.pool !== accepted.pool
    || targetReference.currency !== accepted.currency || targetReference.unitBasis !== accepted.unitBasis || targetReference.unitBasisVersion !== accepted.unitBasisVersion) {
    throw new SimulationError('SOURCE_MISMATCH', 'Valuation and accepted source/unit identity must match.');
  }
  requireSnapshot(targetReference, nowMs, policy);
  const D = arithmetic(policy.numeric), price = new D(priceSnapshot.decimalPrice);
  const current = portfolio.positions.find((p) => p.instrumentId === command.instrumentId) ?? {
    instrumentId: command.instrumentId, units: '0', remainingBasisUsd: '0', realizedPnlUsd: '0', unitBasisVersion: accepted.unitBasisVersion
  };
  const held = new D(current.units);
  if (!held.isZero() && current.unitBasisVersion !== accepted.unitBasisVersion) throw new SimulationError('UNIT_BASIS_UNVALIDATED', 'Unit adjustment handling is not validated.');
  const exactClose = command.closePosition && policy.numeric.closeSettlement === 'exact';
  if (command.closePosition && held.isZero()) throw new SimulationError('INSUFFICIENT_UNITS', 'There are no held units to close.');
  const amount = exactClose && !command.amountUsd ? held.times(price).toFixed() : validateAmount(command.amountUsd ?? '', policy.numeric);
  const usd = new D(amount);
  const valuation = valuePortfolio(portfolio, valuationSnapshots, nowMs, policy);
  if (command.action === 'buy') {
    if (usd.gt(portfolio.cash)) throw new SimulationError('INSUFFICIENT_CASH', 'Not enough practice cash.');
    if (shouldLatchPause(portfolio, valuation, rules, policy.numeric)) throw new SimulationError('LOSS_PAUSED', 'New buys are paused for review.');
    if (valuation.status !== 'complete') throw new SimulationError('VALUATION_INCOMPLETE', 'A complete eligible valuation is required for a buy.');
  }
  let units = usd.div(price).toDecimalPlaces(policy.numeric.unitScale, command.action === 'buy' ? Decimal.ROUND_DOWN : Decimal.ROUND_UP);
  if (command.action === 'sell' && command.closePosition) {
    const closeAmount = exactClose ? held.times(price) : held.times(price).toDecimalPlaces(policy.numeric.usdScale, Decimal.ROUND_DOWN);
    if (!closeAmount.eq(usd) || held.isZero()) throw new SimulationError('CLOSE_AMOUNT_MISMATCH', 'Confirm the exact USD close-out amount.');
    units = held;
  }
  if (units.isZero()) throw new SimulationError('AMOUNT_TOO_SMALL', 'Amount cannot represent any units under this policy.');
  if (units.gt(policy.numeric.maxUnits)) throw new SimulationError('INVALID_AMOUNT', 'Units exceed the selected numeric policy bound.');
  if (command.action === 'sell' && units.gt(held)) throw new SimulationError('INSUFFICIENT_UNITS', 'Not enough held units.');
  const residual = usd.minus(units.times(price));
  const newUnits = command.action === 'buy' ? held.plus(units) : held.minus(units);
  if (newUnits.gt(policy.numeric.maxUnits)) throw new SimulationError('INVALID_AMOUNT', 'Position exceeds the selected numeric policy bound.');
  const basisRemoved = command.action === 'buy' ? new D(0) : units.eq(held) ? new D(current.remainingBasisUsd) : new D(current.remainingBasisUsd).times(units).div(held).toDecimalPlaces(policy.numeric.basisScale, Decimal.ROUND_DOWN);
  const realized = command.action === 'buy' ? new D(0) : usd.minus(basisRemoved);
  const resultingCash = command.action === 'buy' ? new D(portfolio.cash).minus(usd) : new D(portfolio.cash).plus(usd);
  const position: Position = {
    instrumentId: command.instrumentId, unitBasisVersion: accepted.unitBasisVersion, units: newUnits.toFixed(),
    remainingBasisUsd: command.action === 'buy' ? new D(current.remainingBasisUsd).plus(usd).toFixed() : new D(current.remainingBasisUsd).minus(basisRemoved).toFixed(),
    realizedPnlUsd: new D(current.realizedPnlUsd).plus(realized).toFixed()
  };
  // The immutable execution price determines units. Current marks determine
  // concentration and whether the completed fill itself crosses a loss limit.
  const next = afterTrade(portfolio, { resultingCash: resultingCash.toFixed(), position });
  const after = valuePortfolio(next, { ...valuationSnapshots, [command.instrumentId]: targetReference }, nowMs, policy);
  const mark = after.holdings.find(h => h.instrumentId === command.instrumentId);
  const allocation = after.status === 'complete' ? mark?.allocationPercent ?? '0' : null;
  if (command.action === 'buy' && valuation.status === 'complete') {
    if (after.status !== 'complete') throw new SimulationError('VALUATION_INCOMPLETE', 'Post-buy allocation requires a complete eligible valuation.');
    const targetValue = mark?.valueUsd;
    if (!targetValue) throw new SimulationError('VALUATION_INCOMPLETE', 'Target valuation is missing.');
    const breaches: string[] = [];
    if (rules.allowlist !== null && !rules.allowlist.includes(command.instrumentId)) breaches.push('ASSET_ALLOWLIST');
    if (rules.maxBuyUsd && usd.gt(rules.maxBuyUsd)) breaches.push('MAX_BUY');
    // Compare exact cross-products, not a display-rounded percentage.
    if (rules.maxAllocationPercent && new D(targetValue).times(100).gt(new D(after.totalValue).times(rules.maxAllocationPercent))) breaches.push('MAX_ALLOCATION');
    if (breaches.length) throw new SimulationError('RULE_BLOCKED', 'This buy exceeds your practice rules.', { breaches, resultingAllocationPercent: allocation });
  }
  return {
    amountUsd: amount, units: units.toFixed(), acceptedPrice: price.toFixed(), roundingResidualUsd: residual.toFixed(),
    resultingCash: resultingCash.toFixed(), position, basisRemovedUsd: basisRemoved.toFixed(), realizedPnlUsd: realized.toFixed(),
    pauseAfterFill: shouldLatchPause(portfolio, valuation, rules, policy.numeric) || shouldLatchPause(next, after, rules, policy.numeric),
    resultingAllocationPercent: allocation, rulesChecked: command.action === 'buy' ? ['ASSET_ALLOWLIST', 'MAX_BUY', 'MAX_ALLOCATION', 'LOSS_PAUSE'] : []
  };
}

export function averageCost(position: Position, policy: NumericPolicy): string | null {
  decimalString.parse(position.units);
  const D = arithmetic(policy);
  return new D(position.units).isZero() ? null : ratio(new D(position.remainingBasisUsd).div(position.units), policy);
}
