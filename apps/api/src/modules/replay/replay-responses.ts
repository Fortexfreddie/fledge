import { decimalString, instant, opaqueId, positiveDecimal, privateBuyContentSchema, stateVersionSchema } from '@fledge/contracts';
import { z } from 'zod';
import { tokenSchema } from '../auth/security';
import { lessonAllocationLimitSchema, replayTerms, type ReplayBuyQuote, type ReplayPortfolio } from './lesson-math';
import { getRayReplayQuote, rayReplayDates, rayReplaySource as recorded, type RayReplayCandle } from './ray-market';
import type { ReplaySourceResult } from './replay-source.service';
import { decisionDate, lessonId, type ReplayState } from './replay-workflow';

const date = z.enum(rayReplayDates);
const amount = z.string().regex(/^(0|[1-9]\d*)\.\d{2}$/);
// The engine retains up to 80 significant digits when it divides to obtain percentages.
const percentage = z.string().regex(/^(0|[1-9]\d*)(\.\d+)?$/);
const portfolio = z.strictObject({
  cashUsd: decimalString, holdingValueUsd: decimalString, portfolioValueUsd: positiveDecimal,
  allocationPercent: percentage, units: decimalString
}) satisfies z.ZodType<ReplayPortfolio>;

const source = z.strictObject({
  mode: z.literal(recorded.mode), provider: z.literal(recorded.provider),
  attribution: z.strictObject({ label: z.literal(recorded.attribution.label), url: z.literal(recorded.attribution.url) }),
  network: z.literal(recorded.network), instrumentId: z.literal(recorded.instrumentId), symbol: z.literal(recorded.symbol),
  mint: z.literal(recorded.mint), pool: z.literal(recorded.pool), quoteSymbol: z.literal(recorded.quoteSymbol),
  quoteMint: z.literal(recorded.quoteMint), currency: z.literal(recorded.currency), priceBasis: z.literal(recorded.priceBasis),
  retrievedOn: z.literal(recorded.retrievedOn), evidenceUrl: z.literal(recorded.evidenceUrl)
});
const acceptedQuote = getRayReplayQuote(decisionDate);
const quote = z.strictObject({
  instrumentId: source.shape.instrumentId, date: z.literal(acceptedQuote.date), periodStart: z.literal(acceptedQuote.periodStart),
  periodEnd: z.literal(acceptedQuote.periodEnd), priceUsd: z.literal(acceptedQuote.priceUsd), source
});
const candle = z.strictObject({
  date, periodStart: instant, periodEnd: instant, openUsd: positiveDecimal, highUsd: positiveDecimal,
  lowUsd: positiveDecimal, closeUsd: positiveDecimal, volumeUsd: decimalString
}) satisfies z.ZodType<RayReplayCandle>;

const marketData = z.discriminatedUnion('verification', [
  z.strictObject({ delivery: z.literal('coingecko-pro'), verification: z.literal('matched'), checkedAt: instant }),
  z.strictObject({ delivery: z.literal('recorded'), verification: z.literal('not-configured'), checkedAt: z.null() }),
  z.strictObject({ delivery: z.literal('recorded'), verification: z.enum(['source-mismatch', 'unavailable']), checkedAt: instant })
]) satisfies z.ZodType<Omit<ReplaySourceResult, 'candles'>>;

export const replayLessonResponse = z.strictObject({
  lessonId: z.literal(lessonId), mode: source.shape.mode, title: z.string(), decisionDate: z.literal(decisionDate),
  terms: z.strictObject({
    startingCashUsd: z.literal(replayTerms.startingCashUsd), openingBuyUsd: z.literal(replayTerms.openingBuyUsd), limitPercent: z.literal(replayTerms.limitPercent)
  }),
  suggestedBuyUsd: amount, modeledFeesAndSlippage: z.literal(false), source, marketData,
  observations: z.array(candle.extend({ portfolio })).length(rayReplayDates.length)
});

function previewResponse(limitPercent: z.ZodType<string>) {
  const preview = z.strictObject({
    date, periodEnd: instant, source, priceUsd: positiveDecimal, amountUsd: amount,
    limitPercent, maxAllowedBuyUsd: amount, before: portfolio
  });
  const affordable = preview.extend({ after: portfolio, unitsBought: positiveDecimal, roundingResidualUsd: decimalString });
  return z.discriminatedUnion('reason', [
    affordable.extend({ allowed: z.literal(true), reason: z.null() }),
    affordable.extend({ allowed: z.literal(false), reason: z.literal('MAX_ALLOCATION') }),
    preview.extend({ allowed: z.literal(false), reason: z.literal('INSUFFICIENT_CASH'), after: z.null(), unitsBought: z.null(), roundingResidualUsd: z.null() })
  ]) satisfies z.ZodType<ReplayBuyQuote>;
}
export const replayPreviewResponse = previewResponse(z.literal(replayTerms.limitPercent));
export const guidedPreviewResponse = previewResponse(lessonAllocationLimitSchema);

const request = z.strictObject({
  id: opaqueId, status: z.enum(['pending', 'approved', 'declined', 'cancelled', 'consumed']), maximumAmountUsd: amount,
  resultingAllocationPercent: percentage, sharedMessage: z.string().max(400).nullable(), guardianMessage: z.string().max(400).nullable()
}) satisfies z.ZodType<NonNullable<ReplayState['request']>>;
const receipt = z.strictObject({
  id: opaqueId, simulated: z.literal(true), modeledFeesAndSlippage: z.literal(false), action: z.literal('buy'),
  amountUsd: amount, unitsBought: positiveDecimal, roundingResidualUsd: decimalString, quote,
  confirmedAt: instant, appliedExceptionId: opaqueId.nullable(), portfolio
});
const outcome = z.union([
  z.strictObject({ type: z.literal('kept-cash') }), z.strictObject({ type: z.literal('paper-buy'), receipt }), z.null()
]) satisfies z.ZodType<ReplayState['outcome']>;

const lesson = z.strictObject({
  lessonId: z.literal(lessonId), version: stateVersionSchema,
  decisionDate: z.literal(decisionDate), portfolio, request: request.nullable(), outcome
});
const learnerFields = { role: z.literal('learner'), privateContent: privateBuyContentSchema.nullable() };
const guardianFields = { role: z.literal('guardian') };
const session = lesson.extend({ id: opaqueId, expiresAt: instant });
const learner = session.extend(learnerFields);
export const replaySessionResponse = z.discriminatedUnion('role', [learner, session.extend(guardianFields)]);
export type ReplaySessionView = z.infer<typeof replaySessionResponse>;
const guided = lesson.extend({ linkId: opaqueId, limitPercent: lessonAllocationLimitSchema, endedAt: instant.nullable() });
export const guidedLessonResponse = z.discriminatedUnion('role', [guided.extend(learnerFields), guided.extend(guardianFields)]);
export type GuidedLessonView = z.infer<typeof guidedLessonResponse>;
export const replayCreatedResponse = z.strictObject({
  session: learner.extend({ version: z.literal(0), request: z.null(), outcome: z.null(), privateContent: z.null() }),
  learnerToken: tokenSchema, guardianToken: tokenSchema
});
