import { z } from 'zod';
import { instrumentId, type InstrumentId } from './market';

export * from './learning';
export * from './market';

export const CONTRACT_VERSION = '1' as const;
// Bounds apply before decimal parsing. No exponent notation, JS numbers, NaN,
// infinity, signed zero, whitespace, or unbounded numeric payloads.
export const decimalString = z.string().max(96).regex(/^(0|[1-9]\d{0,29})(\.\d{1,64})?$/);
export const signedDecimalString = z.string().max(97).regex(/^-?(0|[1-9]\d{0,29})(\.\d{1,64})?$/);
export const positiveDecimal = decimalString.refine((v) => /[1-9]/.test(v), 'Must be positive');
export const opaqueId = z.uuid();
export const instant = z.iso.datetime({ offset: true });
export const accountRoleSchema = z.enum(['teen', 'parent']);
export type AccountRole = z.infer<typeof accountRoleSchema>;
export const changeAccountRoleSchema = z.strictObject({ role: accountRoleSchema });
export const accountStateSchema = z.strictObject({
  contractVersion: z.literal(CONTRACT_VERSION), accountId: opaqueId, activeRoundId: opaqueId.nullable(), role: accountRoleSchema
});
export type AccountState = z.infer<typeof accountStateSchema>;

export const rulesSchema = z.strictObject({
  allowlist: z.array(instrumentId).max(8).refine((v) => new Set(v).size === v.length).nullable(),
  maxBuyUsd: positiveDecimal.nullable(),
  maxAllocationPercent: positiveDecimal.nullable(),
  lossThresholdUsd: positiveDecimal.nullable()
});
export type Rules = z.infer<typeof rulesSchema>;

export const privateBuyContentSchema = z.strictObject({
  reason: z.enum(['learn', 'understand-business', 'diversify', 'other']),
  note: z.string().max(1000).optional()
});
export type PrivateBuyContent = z.infer<typeof privateBuyContentSchema>;
export const createRoundSchema = z.strictObject({
  contractVersion: z.literal(CONTRACT_VERSION),
  startingCash: positiveDecimal,
  rules: rulesSchema.optional()
});
export const tradeCommandSchema = z.strictObject({
  contractVersion: z.literal(CONTRACT_VERSION),
  instrumentId,
  action: z.enum(['buy', 'sell']),
  amountUsd: positiveDecimal,
  // An explicit USD-denominated close-out: the amount must equal the current
  // held notional rounded DOWN to cents under the injected numeric policy.
  closePosition: z.boolean().default(false),
  privateContent: privateBuyContentSchema.optional()
}).superRefine((v, ctx) => {
  if (v.action === 'buy' && !v.privateContent) ctx.addIssue({ code: 'custom', path: ['privateContent'], message: 'A buy reason is required' });
  if (v.action === 'buy' && v.closePosition) ctx.addIssue({ code: 'custom', path: ['closePosition'], message: 'Close-out is sell-only' });
  if (v.action === 'sell' && v.privateContent) ctx.addIssue({ code: 'custom', path: ['privateContent'], message: 'Buy content is buy-only' });
});
export type TradeCommand = z.infer<typeof tradeCommandSchema>;
export const confirmSchema = z.strictObject({ contractVersion: z.literal(CONTRACT_VERSION) });
export const stateVersionSchema = z.number().int().min(0).max(2147483647);
const roundMutationFields = { contractVersion: z.literal(CONTRACT_VERSION), expectedStateVersion: stateVersionSchema };
export const observeRoundSchema = z.strictObject(roundMutationFields);
export const pauseRoundSchema = z.strictObject({ ...roundMutationFields, confirmed: z.literal(true) });
export const archiveRoundSchema = pauseRoundSchema;
export const reviseRulesSchema = z.strictObject({ ...roundMutationFields, rules: rulesSchema });
export const resumeRoundSchema = z.strictObject({ ...roundMutationFields, confirmed: z.literal(true), rules: rulesSchema });
export const resetRoundSchema = z.strictObject({ ...roundMutationFields, confirmed: z.literal(true), startingCash: positiveDecimal, rules: rulesSchema.optional() });
export const roundListQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.uuid().optional()
});
export const idempotencyKeySchema = z.string().min(8).max(128).regex(/^[A-Za-z0-9_.:-]+$/);
const historyCursor = z.string().regex(/^\d{1,20}$/, { abort: true })
  .refine((value) => BigInt(value) <= 9_223_372_036_854_775_807n, 'Cursor exceeds the PostgreSQL bigint range');
export const historyQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: historyCursor.optional()
});

export const snapshotSchema = z.strictObject({
  snapshotId: opaqueId,
  instrumentId,
  sourceId: z.string().min(1).max(100),
  sourceKind: z.enum(['coin-reference', 'solana-token', 'fixture']),
  network: z.string().max(30).nullable(),
  mint: z.string().max(64).nullable(),
  pool: z.string().max(100).nullable(),
  unitBasis: z.string().min(1).max(100),
  unitBasisVersion: z.string().min(1).max(100),
  currency: z.literal('USD'),
  decimalPrice: positiveDecimal,
  providerUpdatedAt: instant.nullable(),
  lastTradeAt: instant.nullable(),
  retrievedAt: instant,
  validationStatus: z.enum(['unvalidated', 'validated', 'test-only-fixture']),
  freshnessStatus: z.enum(['not-evaluated', 'test-only-fixture']),
  policyVersion: z.string().min(1).max(100)
});
export type ReferenceSnapshot = z.infer<typeof snapshotSchema>;

// A recorded candle supplies a completed interval. It need not identify the
// last trade's precise time or the instant when the provider was queried.
export const historicalReplaySnapshotSchema = snapshotSchema.omit({ retrievedAt: true }).extend({
  sourceKind: z.literal('historical-replay'),
  network: z.string().min(1).max(30),
  mint: z.string().min(1).max(64),
  pool: z.string().min(1).max(100),
  providerUpdatedAt: z.null(),
  lastTradeAt: z.null(),
  periodStart: instant,
  periodEnd: instant,
  retrievedOn: z.iso.date(),
  validationStatus: z.literal('historical-replay'),
  freshnessStatus: z.literal('completed-candle')
}).refine((snapshot) => {
  const end = Date.parse(snapshot.periodEnd);
  return Date.parse(snapshot.periodStart) < end && new Date(end).toISOString().slice(0, 10) <= snapshot.retrievedOn;
}, 'The recorded candle must have ended by its retrieval date.');
export type HistoricalReplaySnapshot = z.infer<typeof historicalReplaySnapshotSchema>;
// A coin-wide observation is an instant, not a candle, pool or exchange pair.
export const historicalSampleSchema = snapshotSchema.extend({
  sourceKind: z.literal('historical-sample'), instrumentId: z.enum(['bitcoin', 'ethereum', 'solana']),
  sourceId: z.literal('coingecko:coin-market-chart:daily'), mint: z.null(), pool: z.null(),
  providerUpdatedAt: z.null(), lastTradeAt: z.null(), observedAt: instant,
  validationStatus: z.literal('historical-replay'), freshnessStatus: z.literal('observed')
}).refine(s => Date.parse(s.observedAt) <= Date.parse(s.retrievedAt) && (s.instrumentId === 'solana'
  ? s.network === 'solana' && s.unitBasis === 'native-SOL' : s.network === null && s.unitBasis === 'coin'));
export type SimulationSnapshot = ReferenceSnapshot | HistoricalReplaySnapshot | z.infer<typeof historicalSampleSchema>;
export type SnapshotSet<T extends SimulationSnapshot = ReferenceSnapshot> = Partial<Record<InstrumentId, T>>;

// Deliberately separate from learner-owned private content. Strict response
// schemas fail if a private field accidentally enters a financial projection.
export const financialReceiptSchema = z.strictObject({
  contractVersion: z.literal(CONTRACT_VERSION),
  receiptId: opaqueId,
  previewId: opaqueId,
  roundId: opaqueId,
  instrumentId,
  action: z.enum(['buy', 'sell']),
  amountUsd: positiveDecimal,
  units: positiveDecimal,
  acceptedPrice: positiveDecimal,
  roundingResidualUsd: signedDecimalString,
  basisRemovedUsd: decimalString,
  realizedPnlUsd: signedDecimalString,
  resultingCash: decimalString,
  snapshot: snapshotSchema,
  filledAt: instant,
  policyVersion: z.string(),
  simulated: z.literal(true),
  modeledFeesAndSlippage: z.literal(false)
});
export type FinancialReceipt = z.infer<typeof financialReceiptSchema>;
export const apiErrorSchema = z.strictObject({
  code: z.string(), message: z.string(), requestId: z.string(), details: z.record(z.string(), z.unknown()).optional()
});
