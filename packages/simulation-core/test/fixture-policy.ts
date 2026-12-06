import type { ExecutionPolicy } from '../src';

/** TEST ONLY. All numeric/freshness fixture values live here, not in runtime.
 * USD settlement is the accepted cent amount. Buy units round down; sell units
 * round up (never rounding into the learner's favor). Record signed
 * amount - units*price as an explicit non-spendable rounding residual.
 * Basis uses 40 places, partial removal down, exact remaining basis on close.
 * Explicit close-out consumes all units for the notional rounded down to cents.
 * These choices DO NOT close OPEN-03 or OPEN-05.
 */
export const TEST_ONLY_FIXTURE_POLICY: ExecutionPolicy = {
  numeric: {
    version: 'TEST-ONLY-numeric-v1', scope: 'test-only-fixture', usdScale: 2, priceScale: 24, percentScale: 2,
    unitScale: 24, basisScale: 40, calculationPrecision: 100,
    maxUsd: '1000000', maxPrice: '1000000000', maxUnits: '1000000000000000000'
  },
  freshness: {
    version: 'TEST-ONLY-freshness-v1', maxProviderAgeMs: 120000,
    maxRetrievalAgeMs: 120000, previewValidityMs: 30000
  }
};
