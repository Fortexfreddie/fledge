import { z } from 'zod';

const id = z.string().min(1).max(100).regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/);
const instant = z.iso.datetime({ offset: true });
const localDate = z.iso.date();
const version = z.number().int().min(0).max(2147483647);
const text = z.string().min(1).max(6000);
const envelope = { contractVersion: z.literal('1') };

export const learningIdSchema = id;
export const learningVersionSchema = id;
export const learningTimeZoneSchema = z.string().min(1).max(100).refine((value) => {
  if (value !== 'UTC' && !/^[A-Za-z_+-]+(?:\/[A-Za-z0-9_+-]+)+$/.test(value)) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; }
}, 'Use a supported IANA time zone, such as Africa/Lagos, or UTC.');
export const learningSourceSchema = z.strictObject({ label: text, url: z.url().refine((value) => new URL(value).protocol === 'https:') });
export const learningQuestionSchema = z.strictObject({
  id, kind: z.literal('single-choice'), prompt: text, choices: z.array(z.strictObject({ id, text })).min(2).max(8), xp: z.literal(10)
});
export const learningDiscoverySchema = z.strictObject({ id, title: text, note: text, sources: z.array(learningSourceSchema).min(1).max(8) });
export const learningCardSchema = learningDiscoverySchema.extend({
  story: text, historicalDate: localDate.nullable(), question: learningQuestionSchema,
  discoveries: z.array(learningDiscoverySchema).max(8)
});
export const learningMissionSchema = z.strictObject({ id, title: text, invitation: text, cards: z.array(learningCardSchema).min(1).max(4) });
export const learningResourceSchema = z.strictObject({
  kind: z.literal('ray-replay'), lessonPath: z.literal('/api/v1/replay/lesson'), previewPath: z.literal('/api/v1/replay/preview'),
  attribution: learningSourceSchema, network: z.literal('solana'), pool: text, currency: z.literal('USD'),
  dates: z.tuple([localDate, localDate]), executesTrade: z.literal(false)
});
export const learningChallengeSchema = z.strictObject({
  id, title: text, description: text, questions: z.array(learningQuestionSchema).min(1).max(4),
  sources: z.array(learningSourceSchema).min(1).max(8), resource: learningResourceSchema.nullable()
});
export const learningCourseResponseSchema = z.strictObject({
  ...envelope, courseId: id, contentVersion: id, title: text, coreXpAvailable: z.literal(120), sampleCardId: id,
  missions: z.array(learningMissionSchema).length(6), challenges: z.array(learningChallengeSchema).max(8)
});
export const learningCourseQuerySchema = z.strictObject({ contentVersion: id.optional() });
export const learningSampleCheckSchema = z.strictObject({ ...envelope, contentVersion: id, questionId: id, choiceId: id });
export const learningSampleResponseSchema = z.strictObject({
  ...envelope, contentVersion: id, questionId: id, correct: z.boolean(), feedback: text, xpAwarded: z.literal(0),
  persistent: z.literal(false), nextCardId: id.nullable()
});
export const learningPreferencesSchema = z.strictObject({ ...envelope, timeZone: learningTimeZoneSchema });
export const learningPreferencesResponseSchema = z.strictObject({ ...envelope, timeZone: z.string(), timeZoneLocked: z.boolean() });
export const startLearningAttemptSchema = z.discriminatedUnion('kind', [
  z.strictObject({ ...envelope, kind: z.literal('mission'), missionId: id }),
  z.strictObject({ ...envelope, kind: z.literal('challenge'), challengeId: id }),
  z.strictObject({ ...envelope, kind: z.literal('review'), missionId: id }),
  z.strictObject({ ...envelope, kind: z.literal('quick') }),
  z.strictObject({ ...envelope, kind: z.literal('practice'), cardId: id })
]);
export const learningAttemptActionSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...envelope, type: z.literal('answer'), expectedVersion: version, questionId: id, choiceId: id }),
  z.strictObject({ ...envelope, type: z.literal('hint'), expectedVersion: version, questionId: id })
]);
export const learningQuestionProgressSchema = z.strictObject({
  questionId: id, answers: version, hintUsed: z.boolean(), firstTryCorrect: z.boolean().nullable(),
  completedAt: instant.nullable(), lastChoiceId: id.nullable(), feedback: text.nullable()
});
export const learningAttemptResponseSchema = z.strictObject({
  ...envelope, attemptId: z.uuid(), kind: z.enum(['mission', 'challenge', 'review', 'quick', 'practice']),
  activityId: id, missionId: id.nullable(), courseId: id, contentVersion: id, title: text, version,
  createdAt: instant, completedAt: instant.nullable(), eligibleLocalDate: localDate.nullable(),
  cards: z.array(learningCardSchema).max(4), questions: z.array(learningQuestionSchema).min(1).max(4),
  sources: z.array(learningSourceSchema).max(8), resource: learningResourceSchema.nullable(),
  progress: z.array(learningQuestionProgressSchema).max(4), nextQuestionId: id.nullable(),
  totalXp: z.number().int().nonnegative(), nextReviewLocalDate: localDate.nullable()
});
export const learningActionResponseSchema = z.strictObject({
  ...envelope, type: z.enum(['answer', 'hint']), questionId: id, correct: z.boolean().nullable(), feedback: text,
  xpAwarded: z.union([z.literal(0), z.literal(10)]), dailyCreditAwarded: z.boolean(), attempt: learningAttemptResponseSchema
});
export const learningNotebookQuerySchema = z.strictObject({ limit: z.coerce.number().int().min(1).max(100).default(25), cursor: id.optional() });
export const learningNotebookActionSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...envelope, type: z.literal('save'), itemId: id, contentVersion: id, note: z.string().trim().max(1000), expectedVersion: version }),
  z.strictObject({ ...envelope, type: z.literal('remove'), itemId: id, expectedVersion: version })
]);
export const learningNotebookEntrySchema = z.strictObject({
  itemId: id, contentVersion: id, title: text, note: z.string().max(1000), authoredNote: text,
  sources: z.array(learningSourceSchema).min(1).max(8), missionId: id, cardId: id, version,
  createdAt: instant, updatedAt: instant
});
export const learningNotebookResponseSchema = z.strictObject({ ...envelope, entries: z.array(learningNotebookEntrySchema).max(100), nextCursor: id.nullable() });
export const learningNotebookActionResponseSchema = z.strictObject({
  ...envelope, type: z.enum(['save', 'remove']), itemId: id, version, entry: learningNotebookEntrySchema.nullable(), xpAwarded: z.literal(0)
});
const resume = z.strictObject({ attemptId: z.uuid(), kind: learningAttemptResponseSchema.shape.kind, activityId: id, missionId: id.nullable(), nextQuestionId: id.nullable() });
export const learningHomeResponseSchema = z.strictObject({
  ...envelope, courseId: id, contentVersion: id, timeZone: z.string(), timeZoneLocked: z.boolean(), todayLocalDate: localDate,
  totalXp: z.number().int().nonnegative(), coreXpEarned: z.number().int().min(0).max(120), coreXpAvailable: z.literal(120),
  completedMissionIds: z.array(id).max(6), completedChallengeIds: z.array(id).max(8), correctCoreQuestionIds: z.array(id).max(12),
  firstTry: z.strictObject({ answered: z.number().int().nonnegative(), correct: z.number().int().nonnegative(), correctWithoutHint: z.number().int().nonnegative() }),
  todayStory: z.strictObject({ missionId: id, cardId: id, invitation: text }).nullable(), continueAttempt: resume.nullable(), notebookCount: z.number().int().nonnegative(),
  dueReviews: z.array(z.strictObject({ missionId: id, stage: z.union([z.literal(1), z.literal(2)]), dueLocalDate: localDate })).max(6),
  quickChallengeAvailable: z.boolean(), streak: z.strictObject({ current: z.number().int().nonnegative(), best: z.number().int().nonnegative(), creditedToday: z.boolean(), week: z.array(z.strictObject({ date: localDate, credited: z.boolean() })).length(7) }),
  timeline: z.array(z.strictObject({ missionId: id, title: text, historicalDate: localDate.nullable(), unlocked: z.boolean(), completedAt: instant.nullable() })).max(6),
  wins: z.array(z.strictObject({ id, title: text, earnedAt: instant })).max(8)
});

export type LearningQuestion = z.infer<typeof learningQuestionSchema>;
export type LearningCard = z.infer<typeof learningCardSchema>;
export type LearningMission = z.infer<typeof learningMissionSchema>;
export type LearningChallenge = z.infer<typeof learningChallengeSchema>;
export type LearningResource = z.infer<typeof learningResourceSchema>;
export type LearningSource = z.infer<typeof learningSourceSchema>;
export type LearningCourse = z.infer<typeof learningCourseResponseSchema>;
export type StartLearningAttempt = z.infer<typeof startLearningAttemptSchema>;
export type LearningAttemptAction = z.infer<typeof learningAttemptActionSchema>;
export type LearningAttemptView = z.infer<typeof learningAttemptResponseSchema>;
export type LearningActionResult = z.infer<typeof learningActionResponseSchema>;
export type LearningNotebookAction = z.infer<typeof learningNotebookActionSchema>;
export type LearningNotebookEntry = z.infer<typeof learningNotebookEntrySchema>;
export type LearningNotebookResult = z.infer<typeof learningNotebookActionResponseSchema>;
export type LearningHome = z.infer<typeof learningHomeResponseSchema>;
