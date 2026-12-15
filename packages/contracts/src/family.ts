import { z } from 'zod';
import { instrumentId, marketCount, recordedLessonSchema, recordedPreviewSchema, replayAmount, replayLimit } from './market';

// Contact details stay out of the navigation summary except for the owner's
// sign-in address (used in Account and before disclosing it to a guardian).
const time = z.iso.datetime({ precision: 3 });
const count = z.number().int().nonnegative();
export const profileSchema = z.strictObject({
  accountId: z.uuid(), email: z.email(), hasParent: z.boolean(), linkedLearners: count,
  archivedLessons: count, openInvitations: count, nextExpiry: time.nullable(), lastLinkEndedAt: time.nullable()
});
export type Profile = z.infer<typeof profileSchema>;

const contact = z.strictObject({ accountId: z.uuid(), email: z.email() });
export const guidedTerms = z.strictObject({
  mode: z.literal('guided-v1'), startingCash: replayAmount, exceptions: z.boolean(),
  rules: z.strictObject({
    allowlist: z.array(instrumentId).max(marketCount).refine(ids => new Set(ids).size === ids.length),
    maxBuyUsd: replayAmount, maxAllocationPercent: z.string().regex(/^(?:100(?:\.0{1,2})?|(?:0|[1-9]\d?)(?:\.\d{1,2})?)$/).refine(v => /[1-9]/.test(v)),
    lossThresholdUsd: replayAmount.nullable()
  })
});
export type GuidedTerms = z.infer<typeof guidedTerms>;
export const guidedInvitation = z.strictObject({ terms: guidedTerms, upgradeLinkId: z.uuid().optional() });
const invitation = z.strictObject({ id: z.uuid(), createdAt: time, expiresAt: time, limitPercent: replayLimit,
  proposal: guidedInvitation.optional() });
export const familyCode = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const familyOffer = z.strictObject({
  invitation, guardian: contact,
  terms: z.strictObject({ lessonId: recordedLessonSchema.shape.lessonId, mode: z.literal('historical-replay'),
    startingCashUsd: z.literal('100'), openingBuyUsd: z.literal('20'), limitPercent: replayLimit }),
  visibility: z.strictObject({ learnerSeesGuardianEmail: z.literal(true), guardianSeesLearnerEmailAfterAcceptance: z.literal(true),
    sharedWithGuardian: z.array(z.string()).nonempty(), privateToLearner: z.array(z.string()).nonempty(), guardianCan: z.array(z.string()).nonempty() })
});
export const issuedOffer = familyOffer.extend({ token: familyCode });
export const issuedGuidance = z.strictObject({ invitation, guardian: contact, token: familyCode });
export const guidedOffer = z.strictObject({ invitation, guardian: contact, terms: guidedTerms,
  consent: z.string().regex(/^[a-f0-9]{64}$/),
  existing: z.strictObject({ startingCash: z.string(), cash: z.string(), paused: z.boolean(), positions: count }).nullable()
});
export type FamilyOffer = z.infer<typeof familyOffer>;
export const familyLink = z.strictObject({ id: z.uuid(), guardian: contact, learner: contact, limitPercent: replayLimit, createdAt: time, endedAt: time.nullable(),
  guided: z.strictObject({ revision: count, roundId: z.uuid(), legacy: z.boolean() }).optional() });
export type FamilyLink = z.infer<typeof familyLink>;
export const familyOverview = z.strictObject({ asLearner: z.array(familyLink).max(1), asGuardian: z.array(familyLink), archived: z.array(familyLink) });
export const acceptedOffer = z.strictObject({ link: familyLink });
export const cancelledOffer = z.strictObject({ invitationId: z.uuid(), cancelledAt: time });
export const endedLink = z.strictObject({ linkId: z.uuid(), endedAt: time });

const { before: portfolio, amountUsd, source, priceUsd } = recordedPreviewSchema.shape;
const request = z.strictObject({ id: z.uuid(), status: z.enum(['pending', 'approved', 'declined', 'cancelled', 'consumed']),
  maximumAmountUsd: amountUsd, resultingAllocationPercent: portfolio.shape.allocationPercent,
  sharedMessage: z.string().max(400).nullable(), guardianMessage: z.string().max(400).nullable() });
export const parentDashboard = z.strictObject({
  linkedLearners: z.array(familyLink.extend({ lessonVersion: count, portfolio, request: request.nullable(), outcomeType: z.enum(['paper-buy', 'kept-cash']).nullable() })),
  guidedLearners: z.array(familyLink.extend({ paused: z.boolean(), pending: count, historicalPending: z.boolean() })).optional(),
  openInvitations: z.array(invitation),
  pendingRequests: z.array(z.strictObject({ linkId: z.uuid(), learner: contact, limitPercent: replayLimit, request, projectedPortfolio: portfolio.nullable() }))
});
export type ParentDashboard = z.infer<typeof parentDashboard>;

const receipt = z.strictObject({ id: z.uuid(), action: z.literal('buy'), simulated: z.literal(true), modeledFeesAndSlippage: z.literal(false),
  amountUsd, unitsBought: portfolio.shape.units, roundingResidualUsd: portfolio.shape.cashUsd, confirmedAt: time,
  quote: z.strictObject({ instrumentId: z.literal('raydium'), date: recordedLessonSchema.shape.decisionDate, periodStart: time, periodEnd: time, source, priceUsd }),
  appliedExceptionId: z.uuid().nullable(), portfolio });
const lesson = z.strictObject({ lessonId: recordedLessonSchema.shape.lessonId, decisionDate: recordedLessonSchema.shape.decisionDate,
  linkId: z.uuid(), version: count, endedAt: time.nullable(), limitPercent: replayLimit, portfolio, request: request.nullable(),
  outcome: z.union([z.strictObject({ type: z.literal('paper-buy'), receipt }), z.strictObject({ type: z.literal('kept-cash') })]).nullable() });
export const privateBuyContentSchema = z.strictObject({ reason: z.enum(['learn', 'understand-business', 'diversify', 'other']), note: z.string().max(1000).optional() });
export const familyLesson = z.discriminatedUnion('role', [
  lesson.extend({ role: z.literal('guardian'), endedAt: z.null() }),
  lesson.extend({ role: z.literal('learner'), privateContent: privateBuyContentSchema.nullable() })
]);
export type FamilyLesson = z.infer<typeof familyLesson>;
