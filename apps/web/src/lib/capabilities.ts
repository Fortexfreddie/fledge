import type { CatalogInstrument } from './market';

/**
 * Capability flags derived from Phase 0 (`audit/API_CAPABILITY.md`).
 *
 * Two kinds of truth live here:
 *  1. Per-instrument live flags (`canTrade`) — computed from fields the API
 *     actually returns on every catalog response, so the UI lights up the
 *     moment the server flips them. Never hard-coded to `true`.
 *  2. Endpoint-presence flags — routes that exist in the deployed contract
 *     today. Presence does NOT mean reachable: every trading/rounds route
 *     sits behind OwnerGuard (session cookie) and, for valuation/preview,
 *     behind `TradingRuntime.policy()` which currently throws
 *     `LIVE_TRADING_DISABLED` for every instrument.
 *
 * Phase 3 UI must read these flags and nothing else for enablement.
 */
export interface ApiCapabilities {
  /** Per-instrument: server says trading is enabled AND validated. */
  canTrade: (instrument: CatalogInstrument) => boolean;
  /** All trading/rounds routes require a session cookie (OwnerGuard). */
  requiresAuthForTrading: true;
  /** POST /api/v1/rounds + trade-preview/confirm flow exists in contract. */
  hasTradeEndpoints: true;
  /** GET /api/v1/rounds/:id/portfolio exists (cash, positions, valuation). */
  hasPortfolioEndpoint: true;
  /** Positions carry server-computed averageCostUsd (non-archived policy path). */
  hasAverageCost: true;
  /** GET /api/v1/rounds/:id/history + receipts exist (ledger of fills). */
  hasLedger: true;
  /** Public replay lesson/preview exist without an account (observed 200). */
  hasPublicReplayPreview: true;
  /** Replay sessions exist, but need learner/guardian role tokens. */
  hasReplaySessions: true;
  /**
   * Live-reference execution policy approved server-side. Source-derived:
   * `TradingRuntime.policy()` throws unconditionally (runtime.ts:15).
   * There is no API field exposing this; re-check on every API release.
   */
  tradingPolicyEnabled: false;
}

export const capabilities: ApiCapabilities = {
  // Widened through `unknown`: today's parsed type is the literal `false`
  // (the parser in lib/market.ts only accepts the disabled state), but the
  // check must turn true the moment the server returns enabled/validated.
  canTrade: instrument => {
    const enabled: unknown = instrument.tradeEnabled;
    return enabled === true && (instrument.validationStatus as string) === 'validated';
  },
  requiresAuthForTrading: true,
  hasTradeEndpoints: true,
  hasPortfolioEndpoint: true,
  hasAverageCost: true,
  hasLedger: true,
  hasPublicReplayPreview: true,
  hasReplaySessions: true,
  tradingPolicyEnabled: false
};
