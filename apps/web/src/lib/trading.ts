/**
 * Practice-trading client. Shapes mirror `packages/contracts` (Phase 0);
 * the web app does not import the workspace package at runtime (see
 * audit/API_CAPABILITY.md §0.5). All amounts are decimal strings exactly
 * as the server returns them.
 */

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

export class TradeApiError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.code = code;
    this.status = status;
  }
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

async function requestJson<T>(path: string, init: RequestInit): Promise<T> {
  const base = import.meta.env?.VITE_API_BASE_URL?.trim().replace(/\/$/, '') ?? '';
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      credentials: 'include',
      headers: { accept: 'application/json', ...(init.body ? { 'content-type': 'application/json' } : {}), ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(12000),
      ...init
    });
  } catch {
    throw new TypeError('network');
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const err = (body && typeof body === 'object' ? body : {}) as { code?: unknown; message?: unknown };
    throw new TradeApiError(
      response.status,
      typeof err.code === 'string' ? err.code : 'UNKNOWN',
      typeof err.message === 'string' ? err.message : 'Request failed.'
    );
  }
  return body as T;
}

export function newIdempotencyKey(): string {
  return `web-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
}

export async function fetchSession(): Promise<boolean> {
  try {
    const base = import.meta.env?.VITE_API_BASE_URL?.trim().replace(/\/$/, '') ?? '';
    const response = await fetch(`${base}/api/v1/auth/me`, { credentials: 'include', signal: AbortSignal.timeout(8000) });
    return response.ok;
  } catch {
    return false;
  }
}

export async function fetchActiveRound(): Promise<{ roundId: string } | null> {
  try {
    const body = await requestJson<{ activeRoundId?: string | null; rounds?: { id: string }[] }>(
      '/api/v1/rounds?limit=1',
      { method: 'GET' }
    );
    const roundId = body.activeRoundId ?? body.rounds?.[0]?.id;
    return roundId ? { roundId } : null;
  } catch {
    return null;
  }
}

export async function createRound(startingCash: string, idempotencyKey: string) {
  return requestJson<unknown>('/api/v1/rounds', {
    method: 'POST',
    headers: { 'idempotency-key': idempotencyKey },
    body: JSON.stringify({ contractVersion: '1', startingCash })
  });
}

export async function createTradePreview(roundId: string, input: TradeCommandInput): Promise<TradePreview> {
  const body: Record<string, unknown> = {
    contractVersion: '1',
    instrumentId: input.instrumentId,
    action: input.action,
    amountUsd: input.amountUsd,
    closePosition: input.closePosition ?? false
  };
  if (input.action === 'buy') body.privateContent = { reason: input.reason ?? 'learn' };
  return requestJson<TradePreview>(`/api/v1/rounds/${encodeURIComponent(roundId)}/trade-previews`, {
    method: 'POST',
    body: JSON.stringify(body)
  });
}

export async function confirmTrade(previewId: string, idempotencyKey: string): Promise<FinancialReceipt> {
  return requestJson<FinancialReceipt>(`/api/v1/trade-previews/${encodeURIComponent(previewId)}/confirm`, {
    method: 'POST',
    headers: { 'idempotency-key': idempotencyKey },
    body: JSON.stringify({ contractVersion: '1' })
  });
}

export async function fetchServerPortfolio(roundId: string): Promise<ServerPortfolio> {
  return requestJson<ServerPortfolio>(`/api/v1/rounds/${encodeURIComponent(roundId)}/portfolio`, { method: 'GET' });
}

/** Review-step sentence built from the *preview* the server returned. */
export function reviewSentence(input: TradeCommandInput, assetName: string, priceEstimate: string | null, unitsEstimate: string | null, symbol: string): string {
  const verb = input.action === 'buy' ? 'practice-buy' : 'practice-sell';
  const pricePart = priceEstimate ? ` at about ${priceEstimate}` : '';
  const unitsPart = unitsEstimate ? `. You'd get about ${unitsEstimate} ${symbol}` : '';
  return `You're about to ${verb} $${input.amountUsd} of ${assetName}${pricePart}${unitsPart}. Practice money only.`;
}
