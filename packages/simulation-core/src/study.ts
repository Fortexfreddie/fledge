import Decimal from 'decimal.js';
import type { MarketHistoryPoint } from '@fledge/contracts';

const D = Decimal.clone({ precision: 160, rounding: Decimal.ROUND_HALF_EVEN });

/** A market observation affects only the asset units held; cash remains cash. */
export function portfolioMarketMovement(input: { cashUsd: string; units: string; firstPriceUsd: string; laterPriceUsd: string }) {
  const cash = new D(input.cashUsd), units = new D(input.units);
  const firstPrice = new D(input.firstPriceUsd), laterPrice = new D(input.laterPriceUsd);
  if ([cash, units, firstPrice, laterPrice].some(v => !v.isFinite() || v.lt(0)) || firstPrice.isZero()) throw new Error('Invalid learning evidence.');
  const firstHolding = units.times(firstPrice), laterHolding = units.times(laterPrice);
  const startTotal = cash.plus(firstHolding), endTotal = cash.plus(laterHolding);
  return {
    firstHoldingUsd: firstHolding.toFixed(), laterHoldingUsd: laterHolding.toFixed(),
    startTotalUsd: startTotal.toFixed(), endTotalUsd: endTotal.toFixed(),
    assetChangePercent: firstPrice.isZero() ? '0' : laterPrice.minus(firstPrice).times(100).div(firstPrice).toSignificantDigits(64).toFixed(),
    portfolioChangePercent: startTotal.isZero() ? '0' : endTotal.minus(startTotal).times(100).div(startTotal).toSignificantDigits(64).toFixed(),
    portfolioChangeUsd: endTotal.minus(startTotal).toFixed()
  };
}

/** Unscored allocation exploration. Does not mutate or settle an actual portfolio. */
export function hypotheticalPortfolioMove(startingUsd: string, exposureUsd: string, movePercent: string) {
  const total = new D(startingUsd), exposure = new D(exposureUsd), move = new D(movePercent);
  if ([total, exposure, move].some(v => !v.isFinite()) || total.lte(0) || exposure.lt(0) || exposure.gt(total)) throw new Error('Invalid hypothetical allocation.');
  const cash = total.minus(exposure), changedHolding = exposure.times(new D(1).plus(move.div(100)));
  if (changedHolding.lt(0)) throw new Error('The example price cannot be negative.');
  const result = cash.plus(changedHolding);
  return { cashUsd: cash.toFixed(), holdingUsd: changedHolding.toFixed(), totalUsd: result.toFixed(), changeUsd: result.minus(total).toFixed(), changePercent: result.minus(total).times(100).div(total).toSignificantDigits(64).toFixed() };
}

/** Exact extrema over the displayed observation series. All tied indices are returned. */
export function chartExtrema(points: MarketHistoryPoint[], field: 'price' | 'high' | 'low' = 'price') {
  const eligible = points.map((point, index) => ({ index, raw: field === 'price' ? point.price : point[field] })).filter((item): item is { index: number; raw: string } => item.raw !== undefined && new D(item.raw).isFinite());
  if (!eligible.length) return { high: [] as number[], low: [] as number[] };
  let high = new D(eligible[0]!.raw), low = high;
  for (const item of eligible.slice(1)) { const value = new D(item.raw); if (value.gt(high)) high = value; if (value.lt(low)) low = value; }
  return { high: eligible.filter(item => new D(item.raw).eq(high)).map(item => item.index), low: eligible.filter(item => new D(item.raw).eq(low)).map(item => item.index) };
}

export function observedPercentageChange(start: string, end: string) {
  const a = new D(start), b = new D(end);
  if (!a.isFinite() || !b.isFinite() || a.lte(0) || b.lt(0)) throw new Error('Invalid market observations.');
  return { absoluteUsd: b.minus(a).toFixed(), percent: b.minus(a).times(100).div(a).toSignificantDigits(64).toFixed() };
}
