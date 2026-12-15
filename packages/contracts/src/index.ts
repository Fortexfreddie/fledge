import { z } from 'zod';
import { attribution, historicalSampleId, instrumentId, marketCount, type InstrumentId } from './market';
import { guidedTerms, privateBuyContentSchema } from './family';

export * from './learning';
export * from './market';
export * from './family';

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
  allowlist: z.array(instrumentId).max(marketCount).refine((v) => new Set(v).size === v.length).nullable(),
  maxBuyUsd: positiveDecimal.nullable(),
  maxAllocationPercent: positiveDecimal.nullable(),
  lossThresholdUsd: positiveDecimal.nullable()
});
export type Rules = z.infer<typeof rulesSchema>;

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
  // For sell-all the engine quotes the whole notional, including sub-cent dust.
  // A supplied amount is always a constraint, never silently replaced.
  amountUsd: positiveDecimal.optional(),
  closePosition: z.boolean().default(false),
  approvalId: opaqueId.optional(),
  privateContent: privateBuyContentSchema.optional()
}).superRefine((v, ctx) => {
  if (!v.closePosition && !v.amountUsd) ctx.addIssue({ code: 'custom', path: ['amountUsd'], message: 'Enter a USD amount' });
  if (v.action === 'buy' && !v.privateContent) ctx.addIssue({ code: 'custom', path: ['privateContent'], message: 'A buy reason is required' });
  if (v.action === 'buy' && v.closePosition) ctx.addIssue({ code: 'custom', path: ['closePosition'], message: 'Close-out is sell-only' });
  if (v.action === 'sell' && v.privateContent) ctx.addIssue({ code: 'custom', path: ['privateContent'], message: 'Buy content is buy-only' });
  if (v.action === 'sell' && v.approvalId) ctx.addIssue({ code: 'custom', path: ['approvalId'], message: 'Exceptions are buy-only' });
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
export const financialHistoryQuerySchema = historyQuerySchema.extend({ order: z.enum(['oldest', 'newest']).default('oldest') });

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
  freshnessStatus: z.enum(['not-evaluated', 'test-only-fixture', 'eligible', 'ineligible']),
  policyVersion: z.string().min(1).max(100)
});
export type ReferenceSnapshot = z.infer<typeof snapshotSchema>;
export const practiceQuotesSchema = z.strictObject({ contractVersion: z.literal(CONTRACT_VERSION),
  snapshots: z.array(snapshotSchema).max(marketCount), attribution: z.strictObject({ label: z.literal(attribution.label), url: z.literal(attribution.url) })
}).refine(({ snapshots }) => new Set(snapshots.map(s => s.instrumentId)).size === snapshots.length);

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
  sourceKind: z.literal('historical-sample'), instrumentId: historicalSampleId,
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
  approvalId: opaqueId.optional(),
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

export const practicePositionSchema = z.strictObject({
  instrumentId, units: decimalString, remainingBasisUsd: decimalString, realizedPnlUsd: signedDecimalString,
  unitBasisVersion: z.string(), averageCostUsd: decimalString.nullable().optional()
});
export const practiceRoundSchema = z.strictObject({
  guidedLinkId: opaqueId.optional(),
  roundId: opaqueId, startingCash: positiveDecimal, cash: decimalString, status: z.enum(['active', 'archived']),
  paused: z.boolean(), pauseReason: z.enum(['loss', 'manual']).nullable(), stateVersion: stateVersionSchema,
  ruleVersion: stateVersionSchema, rules: rulesSchema, policyVersion: z.string(), createdAt: instant, archivedAt: instant.nullable()
});
export type PracticeRound = z.infer<typeof practiceRoundSchema>;
export const practicePreviewSchema = financialReceiptSchema.omit({ receiptId: true, filledAt: true }).extend({
  expiresAt: instant, closePosition: z.boolean(), position: practicePositionSchema, rules: rulesSchema,
  stateVersion: stateVersionSchema, ruleOutcomes: z.array(z.string()), resultingAllocationPercent: decimalString.nullable()
});
export type PracticePreview = z.infer<typeof practicePreviewSchema>;
const marked = z.strictObject({ instrumentId, valueUsd: decimalString, unrealizedPnlUsd: signedDecimalString });
export const practiceValuationSchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('complete'), cash: decimalString, holdingsValue: decimalString, totalValue: decimalString,
    unrealizedPnlUsd: signedDecimalString, realizedPnlUsd: signedDecimalString, roundPnlUsd: signedDecimalString,
    returnPercent: signedDecimalString, holdings: z.array(marked.extend({ allocationPercent: decimalString })) }),
  z.strictObject({ status: z.literal('incomplete'), cash: decimalString, realizedPnlUsd: signedDecimalString,
    totalValue: z.null(), roundPnlUsd: z.null(), returnPercent: z.null(), missingInstruments: z.array(instrumentId),
    holdings: z.array(marked.extend({ allocationPercent: z.null() })) })
]);
export const practiceObservationSchema = z.strictObject({ observationId: opaqueId, roundId: opaqueId, roundVersion: stateVersionSchema,
  policyVersion: z.string(), observedAt: instant, valuation: practiceValuationSchema, snapshots: z.array(snapshotSchema).max(marketCount) });
export type PracticeObservation = z.infer<typeof practiceObservationSchema>;
export const practiceReadSchema = z.object({ round: practiceRoundSchema, positions: z.array(practicePositionSchema).max(marketCount), observation: practiceObservationSchema.optional() });
export type PracticeRead = z.infer<typeof practiceReadSchema>;
export const practiceListSchema = z.strictObject({ contractVersion: z.literal('1'), activeRoundId: opaqueId.nullable(), rounds: z.array(practiceRoundSchema), nextCursor: opaqueId.nullable() });
export const practiceHistorySchema = z.strictObject({ contractVersion: z.literal('1'), receipts: z.array(financialReceiptSchema), nextCursor: historyCursor.nullable() });
// Only history may carry the earlier, less detailed projection. Do not
// synthesize missing per-position P&L or reinterpret old observations.
const historicalRatio = z.string().max(260).regex(/^-?(0|[1-9]\d*)(\.\d+)?$/);
const earlierObservation = practiceObservationSchema.extend({
  policyVersion: z.string().refine(v => v !== 'paper-usd-exact-close-v1'),
  valuation: z.discriminatedUnion('status', [
    z.strictObject({ status: z.literal('complete'), cash: decimalString, holdingsValue: decimalString, totalValue: decimalString,
      unrealizedPnlUsd: signedDecimalString, realizedPnlUsd: signedDecimalString, roundPnlUsd: signedDecimalString, returnPercent: historicalRatio,
      holdings: z.array(z.strictObject({ instrumentId, valueUsd: decimalString, allocationPercent: historicalRatio })) }),
    z.strictObject({ status: z.literal('incomplete'), cash: decimalString, totalValue: z.null(), roundPnlUsd: z.null(), returnPercent: z.null(), missingInstruments: z.array(instrumentId) })
  ])
});
export const observationHistorySchema = z.strictObject({ contractVersion: z.literal('1'), observations: z.array(z.union([practiceObservationSchema, earlierObservation])), nextCursor: historyCursor.nullable() });
export const apiErrorSchema = z.strictObject({
  code: z.string(), message: z.string(), requestId: z.string(), details: z.record(z.string(), z.unknown()).optional()
});

const breach = z.enum(['MAX_BUY', 'MAX_ALLOCATION', 'ASSET_ALLOWLIST']);
export const restrictionSchema = z.strictObject({
  breaches: z.array(breach).nonempty(), instrumentId, amountUsd: positiveDecimal,
  roundId: opaqueId, stateVersion: stateVersionSchema, ruleVersion: stateVersionSchema,
  rules: rulesSchema, heldUsd: decimalString, totalValue: decimalString, allocationPercent: decimalString,
  resultingAllocationPercent: decimalString, resultingCash: decimalString, resultingUnits: decimalString,
  cash: decimalString, price: snapshotSchema, overByUsd: decimalString, maxAllowedBuyUsd: decimalString,
  canRequest: z.boolean(), availableApprovalId: opaqueId.nullable(), outstanding: z.boolean()
});
export type Restriction = z.infer<typeof restrictionSchema>;
export const requestException = restrictionSchema.pick({ instrumentId: true, amountUsd: true, breaches: true, roundId: true,
  stateVersion: true, ruleVersion: true }).extend({ sharedMessage: z.string().trim().max(400).optional() });
export const guidedRequest = z.strictObject({
  id: opaqueId, revision: stateVersionSchema, impact: restrictionSchema,
  status: z.enum(['pending', 'approved', 'declined', 'cancelled', 'expired', 'invalidated', 'used']),
  createdAt: instant, expiresAt: instant, decidedAt: instant.nullable(),
  sharedMessage: z.string().max(400).nullable(), guardianMessage: z.string().max(400).nullable()
});
export type GuidedRequest = z.infer<typeof guidedRequest>;
export const guidedScope = z.strictObject({ roundId: opaqueId, revision: stateVersionSchema });
const control = guidedScope.extend({ expectedStateVersion: stateVersionSchema, confirmed: z.literal(true) });
export const guidedAction = z.discriminatedUnion('type', [
  control.extend({ type: z.literal('rules'), terms: guidedTerms }),
  control.extend({ type: z.enum(['pause','resume','reset']) }),
  guidedScope.extend({ type: z.literal('decide'), requestId: opaqueId, decision: z.enum(['approve','decline']), guardianMessage: z.string().trim().max(400).optional() }),
  guidedScope.extend({ type: z.literal('cancel'), requestId: opaqueId })
]);
export type GuidedAction = z.infer<typeof guidedAction>;
export const guidedPractice = guidedScope.extend({ linkId: opaqueId, terms: guidedTerms,
  updatedAt: instant, refreshedAt: instant, role: z.enum(['guardian','learner']),
  round: practiceRoundSchema, positions: z.array(practicePositionSchema), observation: practiceObservationSchema.optional(),
  requests: z.array(guidedRequest), receipts: z.array(financialReceiptSchema),
  revisions: z.array(z.strictObject({ revision: stateVersionSchema, changedAt: instant, terms: guidedTerms, roundId: opaqueId }))
});
export type GuidedPractice = z.infer<typeof guidedPractice>;
