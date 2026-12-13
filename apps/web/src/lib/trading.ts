/**
 * Practice-trading client. Shapes mirror `packages/contracts` (Phase 0);
 * the web app does not import the workspace package at runtime (see
 * audit/API_CAPABILITY.md §0.5). All amounts are decimal strings exactly
 * as the server returns them.
 */
import { ApiError as TradeApiError, isOpaqueId, isRecord, requestJson, type AccountScope } from './api.ts';

export { TradeApiError };

export interface TradePreview {
  previewId: string;
  roundId?: string;
  instrumentId: string;
  action: 'buy' | 'sell';
  amountUsd: string;
  units?: string;
  acceptedPrice?: string;
  [key: string]: unknown;
}

export interface FinancialReceipt {
  contractVersion: '1';
  receiptId: string;
  previewId: string;
  roundId: string;
  instrumentId: string;
  action: 'buy' | 'sell';
  amountUsd: string;
  units: string;
  acceptedPrice: string;
  roundingResidualUsd: string;
  resultingCash: string;
  filledAt: string;
  simulated: true;
  [key: string]: unknown;
}

export interface ServerPosition {
  instrumentId: string;
  units: string;
  remainingBasisUsd: string;
  averageCostUsd?: string | null;
  realizedPnlUsd: string;
}

export interface ServerPortfolio {
  contractVersion: '1';
  roundId: string;
  startingCash: string;
  cash: string;
  status: string;
  paused: boolean;
  positions: ServerPosition[];
  valuation?: { status: string; totalValue: string | null; roundPnlUsd: string | null; returnPercent: string | null };
}

export type BuyReason = 'learn' | 'understand-business' | 'diversify' | 'other';

export interface TradeCommandInput {
  instrumentId: string;
  action: 'buy' | 'sell';
  amountUsd: string;
  closePosition?: boolean;
  reason?: BuyReason;
}

/** Plain-language translations for the server's disabled-reason codes. */
export const disabledReasonText: Record<string, string> = {
  'OPEN-01_SOURCE_COVERAGE':
    'We do not have reliable enough price coverage for this asset yet.',
  'OPEN-02_UNIT_VALIDATION':
    'We have not finished checking exactly what one unit of this asset means.',
  'OPEN-03_FRESHNESS_POLICY':
    'We have not agreed how fresh a price must be before it can be used.',
  'OPEN-05_NUMERIC_POLICY':
    'We have not finished agreeing the exact rounding rules for practice trades.'
};

export function describeDisabledReasons(reasons: string[]): string[] {
  if (!reasons.length) {
    return ['Practice trading is not available for this asset yet.'];
  }
  return reasons.map(
    code => disabledReasonText[code] ?? 'Practice trading is not available for this asset yet.'
  );
}

/** Calm, blame-free mapping from API failures to learner-facing copy. */
export function mapTradeError(error: unknown): { title: string; message: string } {
  if (error instanceof TradeApiError) {
    if (error.uncertain) {
      return { title: 'We couldn’t confirm the result.', message: 'Check your practice account before starting another trade.' };
    }
    if (error.code === 'NETWORK' || error.code === 'TIMEOUT') {
      return { title: 'We could not reach the practice service.', message: 'Check your connection, then try again.' };
    }
    switch (error.code) {
      case 'LIVE_TRADING_DISABLED':
        return {
          title: 'Practice trading is not switched on yet.',
          message: 'The practice market is still being checked. You can keep exploring prices and lessons meanwhile.'
        };
      case 'RATE_LIMITED':
      case 'UPSTREAM_RATE_LIMITED':
        return {
          title: 'Too many tries at once.',
          message: 'Wait a moment, then try again. Nothing has been changed.'
        };
      case 'AUTH_REQUIRED':
      case 'SESSION_EXPIRED':
      case 'UNAUTHORIZED':
        return {
          title: 'Your sign-in has run out.',
          message: 'Sign in again, then come back to this asset. Nothing has been changed.'
        };
      case 'INSUFFICIENT_CASH':
      case 'INSUFFICIENT_FUNDS':
        return {
          title: 'Not enough practice cash for that amount.',
          message: 'Try a smaller amount. Your practice cash has not changed.'
        };
      case 'INSUFFICIENT_UNITS':
      case 'INSUFFICIENT_POSITION':
        return {
          title: 'That is more than this practice portfolio holds.',
          message: 'Try a smaller amount, or choose “sell everything” if you meant to close the position.'
        };
      case 'PRICE_STALE':
      case 'STALE_PRICE':
        return {
          title: 'That price is too old to use.',
          message: 'Prices here are checked for freshness before any practice trade. Try again in a moment.'
        };
      case 'PROVIDER_NOT_CONFIGURED':
      case 'PROVIDER_UNAVAILABLE':
      case 'MARKET_UNAVAILABLE':
        return {
          title: 'Market data is taking a breather.',
          message: 'We could not reach the price service. Your practice portfolio is safe.'
        };
      case 'IDEMPOTENCY_CONFLICT':
        return {
          title: 'That confirmation was already used.',
          message: 'Start again from the amount step. Nothing extra has been traded.'
        };
      case 'REFRESH_REQUIRED':
        return {
          title: 'Things changed while you were reviewing.',
          message: 'Please review the latest numbers, then confirm again.'
        };
      default:
        return {
          title: 'That did not go through.',
          message: 'Nothing has been changed. You can try again, or come back later.'
        };
    }
  }
  if (error instanceof TypeError) {
    return {
      title: 'We could not reach the practice service.',
      message: 'Check your connection, then try again. Nothing has been changed.'
    };
  }
  return {
    title: 'That did not go through.',
    message: 'Nothing has been changed. You can try again, or come back later.'
  };
}

export function newIdempotencyKey(): string {
  return `web-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
}

function isDecimal(value: unknown, signed = false): value is string {
  return typeof value === 'string' && (signed || !value.startsWith('-')) && /^-?(0|[1-9]\d{0,29})(\.\d{1,64})?$/.test(value);
}

export function createRound(startingCash: string, idempotencyKey: string, scope: AccountScope) {
  return requestJson('/api/v1/rounds', value => {
    if (!isRecord(value) || value.contractVersion !== '1' || !isRecord(value.result) || !isRecord(value.result.round) ||
        !isOpaqueId(value.result.round.roundId) || !isDecimal(value.result.round.cash)) throw new Error();
    return { roundId: value.result.round.roundId, cash: value.result.round.cash };
  }, { method: 'POST', idempotencyKey, body: { contractVersion: '1', startingCash }, scope });
}

function parseTrade(value: unknown): TradePreview {
  if (!isRecord(value) || value.contractVersion !== '1' || value.simulated !== true ||
      !isOpaqueId(value.previewId) || typeof value.instrumentId !== 'string' || !isOpaqueId(value.roundId) ||
      (value.action !== 'buy' && value.action !== 'sell') || !isDecimal(value.amountUsd) ||
      !isDecimal(value.units) || !isDecimal(value.acceptedPrice)) throw new Error();
  return { previewId: value.previewId, instrumentId: value.instrumentId, roundId: value.roundId, action: value.action,
    amountUsd: value.amountUsd, units: value.units, acceptedPrice: value.acceptedPrice };
}

export async function createTradePreview(roundId: string, input: TradeCommandInput, scope: AccountScope): Promise<TradePreview> {
  const body: Record<string, unknown> = {
    contractVersion: '1',
    instrumentId: input.instrumentId,
    action: input.action,
    amountUsd: input.amountUsd,
    closePosition: input.closePosition ?? false
  };
  if (input.action === 'buy') body.privateContent = { reason: input.reason ?? 'learn' };
  return requestJson(`/api/v1/rounds/${encodeURIComponent(roundId)}/trade-previews`, value => {
    const preview = parseTrade(value);
    if (preview.roundId !== roundId || preview.instrumentId !== input.instrumentId || preview.action !== input.action) throw new Error();
    return preview;
  }, { method: 'POST', body, scope });
}

export async function confirmTrade(previewId: string, idempotencyKey: string, scope: AccountScope): Promise<FinancialReceipt> {
  return requestJson<FinancialReceipt>(`/api/v1/trade-previews/${encodeURIComponent(previewId)}/confirm`, value => {
    const trade = parseTrade(value);
    if (!isRecord(value) || trade.previewId !== previewId || !isOpaqueId(value.receiptId) || !trade.roundId ||
        !trade.units || !trade.acceptedPrice || !isDecimal(value.resultingCash) || !isDecimal(value.roundingResidualUsd, true) ||
        typeof value.filledAt !== 'string' || !Number.isFinite(Date.parse(value.filledAt))) throw new Error();
    return { ...trade, contractVersion: '1', simulated: true, roundId: trade.roundId, units: trade.units, acceptedPrice: trade.acceptedPrice,
      receiptId: value.receiptId, resultingCash: value.resultingCash, roundingResidualUsd: value.roundingResidualUsd, filledAt: value.filledAt };
  }, { method: 'POST', idempotencyKey, body: { contractVersion: '1' }, scope });
}

function parsePosition(value: unknown): ServerPosition {
  if (!isRecord(value) || typeof value.instrumentId !== 'string' || !value.instrumentId || !isDecimal(value.units) ||
      !isDecimal(value.remainingBasisUsd) || !isDecimal(value.realizedPnlUsd, true) ||
      (value.averageCostUsd != null && !isDecimal(value.averageCostUsd))) throw new Error();
  return {
    instrumentId: value.instrumentId, units: value.units, remainingBasisUsd: value.remainingBasisUsd,
    realizedPnlUsd: value.realizedPnlUsd, ...(value.averageCostUsd !== undefined && { averageCostUsd: value.averageCostUsd })
  };
}

function parseValuation(value: unknown): NonNullable<ServerPortfolio['valuation']> {
  if (!isRecord(value)) throw new Error();
  const { status, totalValue, roundPnlUsd, returnPercent } = value;
  if (status === 'complete' && isDecimal(totalValue) && isDecimal(roundPnlUsd, true) && isDecimal(returnPercent, true)) {
    return { status, totalValue, roundPnlUsd, returnPercent };
  }
  if ((status === 'incomplete' || status === 'archived') && totalValue === null && roundPnlUsd === null && returnPercent === null) {
    return { status, totalValue, roundPnlUsd, returnPercent };
  }
  throw new Error();
}

export function fetchServerPortfolio(roundId: string, scope: AccountScope): Promise<ServerPortfolio> {
  return requestJson<ServerPortfolio>(`/api/v1/rounds/${encodeURIComponent(roundId)}/portfolio`, value => {
    if (!isRecord(value) || value.contractVersion !== '1' || value.roundId !== roundId || value.simulated !== true ||
        !isDecimal(value.startingCash) || !isDecimal(value.cash) || typeof value.paused !== 'boolean' ||
        (value.status !== 'active' && value.status !== 'archived') || !Array.isArray(value.positions)) throw new Error();
    const valuation = parseValuation(value.valuation);
    if ((value.status === 'archived') !== (valuation.status === 'archived')) throw new Error();
    return {
      contractVersion: '1', roundId, cash: value.cash, startingCash: value.startingCash, status: value.status,
      paused: value.paused, positions: value.positions.map(parsePosition), valuation
    };
  }, { scope });
}

/** Review-step sentence built from the *preview* the server returned. */
export function reviewSentence(input: TradeCommandInput, assetName: string, priceEstimate: string | null, unitsEstimate: string | null, symbol: string): string {
  const verb = input.action === 'buy' ? 'practice-buy' : 'practice-sell';
  const pricePart = priceEstimate ? ` at about ${priceEstimate}` : '';
  const unitsPart = unitsEstimate ? `. You'd get about ${unitsEstimate} ${symbol}` : '';
  return `You're about to ${verb} $${input.amountUsd} of ${assetName}${pricePart}${unitsPart}. Practice money only.`;
}
