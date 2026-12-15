import { marketIdentity, type InstrumentId, type ReferenceSnapshot } from '@fledge/contracts';
import type { ExecutionPolicy, NumericPolicy } from './index';

/** Approved virtual USD math. Its existence never authorizes a market or a round. */
export const practiceNumeric = Object.freeze({
  version: 'paper-usd-exact-close-v1', scope: 'approved-live', usdScale: 2, percentScale: 2,
  priceScale: 30, unitScale: 18, basisScale: 48, calculationPrecision: 160,
  maxUsd: '1000000', maxPrice: '1000000', maxUnits: '10000000000', closeSettlement: 'exact'
} satisfies NumericPolicy);

export const practicePolicy: ExecutionPolicy = Object.freeze({ numeric: practiceNumeric, freshness: Object.freeze({
  version: 'cg-aggregate-usd-v1', maxProviderAgeMs: 90000, maxRetrievalAgeMs: 60000, previewValidityMs: 30000
}) });
export const originalPracticeMarkets = ['bitcoin', 'ethereum', 'solana', 'jupiter-exchange-solana', 'raydium'] as const;
// Only the explicitly reviewed aggregate feeds can be registered. Having a
// chart or a fixed-pool replay never adds a market to this list.
export const phase9PracticeMarkets = [
  'jito-governance-token', 'orca', 'kamino', 'pyth-network', 'render-token', 'helium', 'wormhole', 'grass', 'io',
  'meteora', 'pump-fun', 'debridge', 'metaplex', 'nosana', 'tensor', 'marinade', 'magic-eden',
  'star-atlas', 'star-atlas-dao', 'parcl', 'access-protocol', 'audius', 'chainlink', 'dogecoin'
] as const satisfies readonly InstrumentId[];
export const practiceMarkets = [...originalPracticeMarkets, ...phase9PracticeMarkets] as const;

export function practiceSource(id: InstrumentId) {
  if (!practiceMarkets.some(asset => asset === id)) return null;
  const mint = marketIdentity[id][2] ?? null;
  return {
    sourceId: mint ? 'coingecko:solana-mint-aggregate' : 'coingecko:coin-reference',
    sourceKind: mint ? 'solana-token' : 'coin-reference', network: mint || id === 'solana' ? 'solana' : null, mint, pool: null,
    unitBasis: mint ? 'raw-token' : id === 'solana' ? 'native-SOL' : 'coin', unitBasisVersion: `${id}:usd-unit-v1`
  } as const;
}

export function matchesPracticeSource(s: ReferenceSnapshot) {
  const source = practiceSource(s.instrumentId);
  return source !== null && s.sourceId === source.sourceId && s.sourceKind === source.sourceKind && s.network === source.network
    && s.mint === source.mint && s.pool === null && s.unitBasis === source.unitBasis && s.unitBasisVersion === source.unitBasisVersion
    && s.currency === 'USD' && s.policyVersion === practicePolicy.freshness.version;
}

export function eligibleUntil(s: ReferenceSnapshot, policy: ExecutionPolicy) {
  const market = s.providerUpdatedAt ?? (policy.numeric.scope === 'test-only-fixture' ? s.lastTradeAt : null);
  return market ? Math.min(Date.parse(market) + policy.freshness.maxProviderAgeMs, Date.parse(s.retrievedAt) + policy.freshness.maxRetrievalAgeMs) : 0;
}

export function previewDeadline(s: ReferenceSnapshot, now: number, policy: ExecutionPolicy) {
  return Math.min(now + policy.freshness.previewValidityMs, eligibleUntil(s, policy));
}
