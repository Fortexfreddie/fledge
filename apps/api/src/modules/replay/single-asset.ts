import Decimal from 'decimal.js';
import type { ReplayDecision, ReplayValuation, Rules, SimulationSnapshot } from '@fledge/contracts';
import { calculateTrade, noRules, SimulationError, valuePortfolio, type ExecutionPolicy, type Portfolio, type TradeCalculation } from '@fledge/simulation-core';

type Observation = Extract<SimulationSnapshot, { validationStatus: 'historical-replay' }>;
const time = (s: Observation) => Date.parse(s.sourceKind === 'historical-sample' ? s.observedAt : s.periodEnd);
const dollars = (cents: bigint) => `${cents / 100n}.${(cents % 100n).toString().padStart(2, '0')}`;

/** One hypothetical holding. Its opening purchase precedes the prospective cap. */
export function singleAsset(policy: ExecutionPolicy, startingCash: string, openingBuy: string, opening: Observation) {
  function buy(portfolio: Portfolio, amountUsd: string, snapshot: Observation, rules: Rules) {
    const { instrumentId } = snapshot;
    return calculateTrade(portfolio, {
      contractVersion: '1', instrumentId, action: 'buy', amountUsd, closePosition: false, privateContent: { reason: 'learn' }
    }, snapshot, { [instrumentId]: snapshot }, rules, time(snapshot), policy);
  }
  function ledger(trade: TradeCalculation): Portfolio {
    return { startingCash, cash: trade.resultingCash, positions: [trade.position], paused: false };
  }
  const initial = buy({ startingCash, cash: startingCash, positions: [], paused: false }, openingBuy, opening, noRules);
  const position = ledger(initial);

  function describe(snapshot: Observation, portfolio = position): ReplayValuation {
    if (snapshot.sourceId !== opening.sourceId || snapshot.instrumentId !== opening.instrumentId
      || snapshot.mint !== opening.mint || snapshot.pool !== opening.pool || snapshot.unitBasis !== opening.unitBasis) {
      throw new SimulationError('SOURCE_MISMATCH', 'Both observations must describe the same instrument and source.');
    }
    const v = valuePortfolio(portfolio, { [snapshot.instrumentId]: snapshot }, time(snapshot), policy);
    if (v.status !== 'complete' || !v.holdings[0] || !portfolio.positions[0]) throw new SimulationError('VALUATION_INCOMPLETE', 'The holding could not be valued.');
    return { cashUsd: v.cash, holdingValueUsd: v.holdingsValue, portfolioValueUsd: v.totalValue,
      allocationPercent: v.holdings[0].allocationPercent, units: portfolio.positions[0].units };
  }

  // Buying at a single mark is monotone. Check each cent boundary with the
  // engine's actual truncated units and unrounded allocation cross-products.
  function maximum(snapshot: Observation, cap: Rules) {
    let low = 0n, high = BigInt(new Decimal(position.cash).times(100).toFixed(0));
    while (low < high) {
      const middle = (low + high + 1n) / 2n;
      try {
        buy(position, dollars(middle), snapshot, cap);
        low = middle;
      } catch (error) {
        if (!(error instanceof SimulationError) || error.code !== 'RULE_BLOCKED') throw error;
        high = middle - 1n;
      }
    }
    return dollars(low);
  }

  function preview(snapshot: Observation, amount: string, cap: Rules): ReplayDecision {
    let result: TradeCalculation;
    let blocked = false;
    try { result = buy(position, amount, snapshot, cap); }
    catch (error) {
      if (!(error instanceof SimulationError)) throw error;
      if (error.code === 'INSUFFICIENT_CASH') {
        return { after: null, unitsBought: null, roundingResidualUsd: null, allowed: false, reason: 'INSUFFICIENT_CASH' };
      }
      if (error.code !== 'RULE_BLOCKED') throw error;
      result = buy(position, amount, snapshot, noRules);
      blocked = true;
    }
    const terms = { after: describe(snapshot, ledger(result)), unitsBought: result.units, roundingResidualUsd: result.roundingResidualUsd };
    return blocked ? { ...terms, allowed: false, reason: 'MAX_ALLOCATION' } : { ...terms, allowed: true, reason: null };
  }
  return { describe, maximum, preview, openingResidualUsd: initial.roundingResidualUsd };
}
