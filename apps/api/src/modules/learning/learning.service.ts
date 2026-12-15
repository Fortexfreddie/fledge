import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gt, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import {
  idempotencyKeySchema, learningActionResponseSchema, learningAttemptActionSchema, learningAttemptResponseSchema,
  learningHomeResponseSchema, learningNotebookActionResponseSchema, learningNotebookActionSchema,
  learningNotebookQuerySchema, learningPreferencesSchema, startLearningAttemptSchema,
  type LearningAttemptView, type LearningHome, type LearningNotebookEntry
} from '@fledge/contracts';
import { Database, type Transaction } from '../../platform/database';
import { commandDigest } from '../../platform/command-digest';
import { ApiError } from '../../platform/errors';
import {
  learningAttempts, learningAwards, learningCommands, learningDays, learningEvents, learningNotebook,
  learningProfiles, learningReviews
} from '../../platform/schema';
import { Clock } from '../trading/runtime';
import {
  challengeActivity, coreQuestionIds, publishedMissions, catalog, missionActivity,
  notebookItem, pinnedActivitySchema, practiceActivity, publicActivity, quickQuestionId, recallActivity,
  type PinnedLearningActivity
} from './content';
import { addLearningDays, learningStreak, localLearningDate } from './calendar';
import { applyLearningAction, initialLearningProgress } from './workflow';
import { isPortfolioTopic, portfolioNotebookItem } from '@fledge/simulation-core';
import { personalActivity, portfolioLearning } from './portfolio-study';
import { chartNotebookItem } from './chart-study';

type Profile = typeof learningProfiles.$inferSelect;
type Attempt = typeof learningAttempts.$inferSelect;

@Injectable()
export class LearningService {
  constructor(private readonly database: Database, private readonly clock: Clock) {}

  // Every learning write serializes on its own profile, not a trading/family
  // row. This lock also serializes award, day, notebook and idempotency checks.
  private async profile(tx: Transaction, accountId: string, lock = true) {
    await tx.insert(learningProfiles).values({ accountId, createdAt: this.clock.now() }).onConflictDoNothing();
    const query = tx.select().from(learningProfiles).where(eq(learningProfiles.accountId, accountId));
    const [profile] = lock ? await query.for('update') : await query;
    if (!profile) throw new Error('Learning profile unavailable');
    return profile;
  }
  private async readTimeZone(tx: Transaction, accountId: string) {
    const [profile] = await tx.select({ timeZone: learningProfiles.timeZone, timeZoneLocked: learningProfiles.timeZoneLocked })
      .from(learningProfiles).where(eq(learningProfiles.accountId, accountId));
    return profile ?? { timeZone: 'UTC', timeZoneLocked: false };
  }
  private async command<T extends object>(accountId: string, operation: string, input: unknown, rawKey: string,
    work: (tx: Transaction, profile: Profile, now: Date) => Promise<T>): Promise<T> {
    const key = idempotencyKeySchema.parse(rawKey), digest = commandDigest(input);
    return this.database.requireDb().transaction(async tx => {
      const profile = await this.profile(tx, accountId);
      const [previous] = await tx.select().from(learningCommands).where(and(eq(learningCommands.accountId, accountId), eq(learningCommands.operation, operation), eq(learningCommands.key, key)));
      if (previous) {
        if (previous.digest !== digest) throw new ApiError(409, 'IDEMPOTENCY_CONFLICT', 'This key was used for another learning request.');
        if (operation === 'notebook') {
          const [current] = await tx.select().from(learningNotebook).where(and(eq(learningNotebook.accountId, accountId), eq(learningNotebook.itemId, String(previous.result.itemId))));
          // Do not keep private note copies in the command journal or revive an
          // entry after removal. Notebook retries return its current projection.
          return { ...previous.result, version: current?.version ?? previous.result.version, entry: current && !current.removedAt ? current.entry : null } as T;
        }
        return previous.result as T;
      }
      const now = this.clock.now(); // after any lock wait, including midnight
      const result = await work(tx, profile, now);
      const storedResult = operation === 'notebook' ? { ...result, entry: null } : result;
      await tx.insert(learningCommands).values({ accountId, operation, key, digest, result: storedResult as Record<string, unknown>, createdAt: now });
      return result;
    }, { isolationLevel: 'read committed' });
  }
  private async owned(tx: Transaction, accountId: string, attemptId: string) {
    const [attempt] = await tx.select().from(learningAttempts).where(and(eq(learningAttempts.id, attemptId), eq(learningAttempts.accountId, accountId)));
    if (!attempt) throw new ApiError(404, 'LEARNING_ATTEMPT_NOT_FOUND', 'Learning attempt not found.');
    return attempt;
  }
  private async view(tx: Transaction, attempt: Attempt): Promise<LearningAttemptView> {
    const activity = pinnedActivitySchema.parse(attempt.activity);
    const awards = await tx.select().from(learningAwards).where(eq(learningAwards.accountId, attempt.accountId));
    const [review] = attempt.missionId ? await tx.select().from(learningReviews).where(and(eq(learningReviews.accountId, attempt.accountId), eq(learningReviews.missionId, attempt.missionId))) : [];
    return learningAttemptResponseSchema.parse({
      contractVersion: '1', attemptId: attempt.id, kind: attempt.kind, activityId: attempt.activityId,
      missionId: attempt.missionId, courseId: activity.courseId, contentVersion: attempt.contentVersion, title: activity.title,
      version: attempt.version, createdAt: attempt.createdAt.toISOString(), completedAt: attempt.completedAt?.toISOString() ?? null,
      eligibleLocalDate: attempt.eligibleLocalDate, ...publicActivity(activity), progress: attempt.progress,
      nextQuestionId: attempt.progress.find(item => item.completedAt === null)?.questionId ?? null,
      totalXp: awards.reduce((sum, award) => sum + award.xp, 0), nextReviewLocalDate: review?.dueLocalDate ?? null
    });
  }

  preferences(accountId: string, rawInput: unknown, key: string) {
    const input = learningPreferencesSchema.parse(rawInput);
    return this.command(accountId, 'preferences', input, key, async (tx, profile) => {
      const timeZone = new Intl.DateTimeFormat('en', { timeZone: input.timeZone }).resolvedOptions().timeZone;
      if (profile.timeZoneLocked && timeZone !== profile.timeZone) throw new ApiError(409, 'LEARNING_TIME_ZONE_LOCKED', 'The learning time zone is fixed after the first credited day in this release.');
      await tx.update(learningProfiles).set({ timeZone }).where(eq(learningProfiles.accountId, accountId));
      return { contractVersion: '1' as const, timeZone, timeZoneLocked: profile.timeZoneLocked };
    });
  }

  portfolio(accountId: string) {
    return this.database.requireDb().transaction(tx => portfolioLearning(tx, accountId, this.clock.now()), { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }

  start(accountId: string, rawInput: unknown, key: string) {
    const input = startLearningAttemptSchema.parse(rawInput);
    return this.command(accountId, 'attempt:start', input, key, async (tx, profile, now) => {
      const today = localLearningDate(now, profile.timeZone);
      let activity: PinnedLearningActivity, reviewStage: number | null = null;
      if (input.kind === 'mission') activity = missionActivity(input.missionId);
      else if (input.kind === 'challenge') activity = challengeActivity(input.challengeId);
      else if (input.kind === 'practice' && isPortfolioTopic(input.cardId)) {
        const [open] = await tx.select().from(learningAttempts).where(and(eq(learningAttempts.accountId, accountId),
          eq(learningAttempts.kind, 'practice'), eq(learningAttempts.activityId, input.cardId), isNull(learningAttempts.completedAt)));
        if (open) return this.view(tx, open);
        activity = await personalActivity(tx, accountId, input.cardId);
      } else if (input.kind === 'practice') activity = practiceActivity(input.cardId);
      else if (input.kind === 'review') {
        const [review] = await tx.select().from(learningReviews).where(and(eq(learningReviews.accountId, accountId), eq(learningReviews.missionId, input.missionId)));
        if (!review?.dueLocalDate || review.dueLocalDate > today || (review.stage !== 1 && review.stage !== 2)) throw new ApiError(409, 'LEARNING_REVIEW_NOT_DUE', 'This mission has no review due today.');
        reviewStage = review.stage;
        activity = recallActivity(input.missionId, 'review', review.stage);
      } else {
        const due = await tx.select().from(learningReviews).where(and(eq(learningReviews.accountId, accountId), lte(learningReviews.dueLocalDate, today))).limit(1);
        if (due.length) throw new ApiError(409, 'LEARNING_REVIEW_DUE', 'A due review is available. Complete that recall before a quick challenge.');
        const attempts = await tx.select().from(learningAttempts).where(and(eq(learningAttempts.accountId, accountId), inArray(learningAttempts.kind, ['mission', 'quick']))).orderBy(asc(learningAttempts.createdAt));
        const existing = attempts.find(item => item.kind === 'quick' && item.eligibleLocalDate === today);
        if (existing) return this.view(tx, existing);
        const awards = new Set((await tx.select().from(learningAwards).where(eq(learningAwards.accountId, accountId))).map(item => item.questionId));
        const completed = new Set(attempts.filter(item => item.kind === 'mission' && item.completedAt !== null).map(item => item.missionId));
        const mission = publishedMissions.find(item => completed.has(item.id) && !awards.has(quickQuestionId(item.id)));
        if (!mission) throw new ApiError(409, 'LEARNING_NO_QUICK_CHALLENGE', 'There is no fresh authored quick challenge for a completed mission. Browse a story or revisit your notebook.');
        activity = recallActivity(mission.id, 'quick');
      }
      const candidates = await tx.select().from(learningAttempts).where(and(eq(learningAttempts.accountId, accountId), eq(learningAttempts.kind, input.kind), eq(learningAttempts.activityId, activity.activityId)))
        .orderBy(asc(sql`case when ${learningAttempts.completedAt} is null then 0 else 1 end`), desc(learningAttempts.createdAt)).limit(1);
      const existing = candidates.find(item => item.completedAt === null) ?? (input.kind === 'practice' ? undefined : candidates[0]);
      // Missions/challenges keep their completion. Notebook practice can be
      // repeated for recall, but never grants duplicate XP or daily credit.
      if (existing) {
        if (input.kind === 'quick' && existing.eligibleLocalDate !== today) {
          await tx.update(learningAttempts).set({ eligibleLocalDate: today, updatedAt: now }).where(eq(learningAttempts.id, existing.id));
          return this.view(tx, { ...existing, eligibleLocalDate: today, updatedAt: now });
        }
        return this.view(tx, existing);
      }
      const [attempt] = await tx.insert(learningAttempts).values({
        id: randomUUID(), accountId, kind: input.kind, activityId: activity.activityId, missionId: activity.missionId,
        contentVersion: activity.contentVersion, activity, progress: initialLearningProgress(activity), reviewStage,
        eligibleLocalDate: input.kind === 'quick' ? today : null, createdAt: now, updatedAt: now
      }).returning();
      if (!attempt) throw new Error('Learning attempt could not be created');
      return this.view(tx, attempt);
    });
  }

  read(accountId: string, attemptId: string) {
    return this.database.requireDb().transaction(async tx => {
      return this.view(tx, await this.owned(tx, accountId, attemptId));
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }

  act(accountId: string, attemptId: string, rawInput: unknown, key: string) {
    const input = learningAttemptActionSchema.parse(rawInput);
    return this.command(accountId, 'attempt:action', { attemptId, input }, key, async (tx, profile, now) => {
      const attempt = await this.owned(tx, accountId, attemptId);
      if (attempt.version !== input.expectedVersion) throw new ApiError(409, 'LEARNING_ATTEMPT_CHANGED', 'Refresh this attempt before another action.', { currentVersion: attempt.version });
      if (attempt.version >= 2147483647) throw new ApiError(409, 'LEARNING_ATTEMPT_COMPLETE', 'This attempt has reached its action limit.');
      const today = localLearningDate(now, profile.timeZone);
      if (attempt.kind === 'quick' && attempt.eligibleLocalDate !== today) throw new ApiError(409, 'LEARNING_QUICK_EXPIRED', 'Start today’s quick challenge before answering this older one.');
      const activity = pinnedActivitySchema.parse(attempt.activity);
      const changed = applyLearningAction(activity, attempt.progress, input, now);
      const version = attempt.version + 1;
      const completedAt = changed.complete ? now : null;
      await tx.update(learningAttempts).set({ progress: changed.progress, version, completedAt, updatedAt: now }).where(eq(learningAttempts.id, attemptId));
      const [priorAnswer] = await tx.select({ id: learningEvents.id }).from(learningEvents).where(and(
        eq(learningEvents.accountId, accountId), eq(learningEvents.questionId, input.questionId), eq(learningEvents.type, 'answer')
      )).limit(1);
      const [priorHint] = priorAnswer ? [] : await tx.select({ id: learningEvents.id }).from(learningEvents).where(and(
        eq(learningEvents.accountId, accountId), eq(learningEvents.questionId, input.questionId), eq(learningEvents.type, 'hint')
      )).limit(1);
      const firstForLearner = !priorAnswer;
      await tx.insert(learningEvents).values({
        id: randomUUID(), accountId, attemptId, questionId: input.questionId, type: input.type,
        choiceId: input.type === 'answer' ? input.choiceId : null, correct: changed.correct,
        firstAnswer: input.type === 'answer' && firstForLearner,
        withoutHint: input.type === 'answer' && firstForLearner && !priorHint && changed.firstTryWithoutHint, createdAt: now
      });
      let xpAwarded = 0;
      if (changed.correct && activity.questions.some(q => q.question.id === input.questionId && q.question.xp === 10)) {
        const awarded = await tx.insert(learningAwards).values({ accountId, questionId: input.questionId, attemptId, xp: 10, createdAt: now }).onConflictDoNothing().returning();
        xpAwarded = awarded.length ? 10 : 0;
      }
      let dailyCreditAwarded = false;
      if (changed.complete && attempt.kind !== 'practice') {
        const credited = await tx.insert(learningDays).values({ accountId, localDate: today, timeZone: profile.timeZone, attemptId, createdAt: now }).onConflictDoNothing().returning();
        dailyCreditAwarded = credited.length > 0;
        await tx.update(learningProfiles).set({ timeZoneLocked: true }).where(eq(learningProfiles.accountId, accountId));
        if (attempt.kind === 'mission' && attempt.missionId) {
          await tx.insert(learningReviews).values({ accountId, missionId: attempt.missionId, stage: 1, dueLocalDate: addLearningDays(today, 1) }).onConflictDoNothing();
        } else if (attempt.kind === 'review' && attempt.missionId) {
          const [review] = await tx.select().from(learningReviews).where(and(eq(learningReviews.accountId, accountId), eq(learningReviews.missionId, attempt.missionId)));
          if (!review || review.stage !== attempt.reviewStage || !review.dueLocalDate || review.dueLocalDate > today) throw new ApiError(409, 'LEARNING_REVIEW_CHANGED', 'Refresh the due review before completing it.');
          await tx.update(learningReviews).set(review.stage === 1 ? { stage: 2, dueLocalDate: addLearningDays(today, 3) } : { stage: 3, dueLocalDate: null, completedAt: now }).where(and(eq(learningReviews.accountId, accountId), eq(learningReviews.missionId, attempt.missionId)));
        }
      }
      return learningActionResponseSchema.parse({
        contractVersion: '1', type: input.type, questionId: input.questionId, correct: changed.correct, feedback: changed.feedback,
        xpAwarded, dailyCreditAwarded, attempt: await this.view(tx, { ...attempt, progress: changed.progress, version, completedAt, updatedAt: now })
      });
    });
  }

  notebook(accountId: string, rawQuery: unknown) {
    const query = learningNotebookQuerySchema.parse(rawQuery);
    return this.database.requireDb().transaction(async tx => {
      const entries = await tx.select().from(learningNotebook).where(and(eq(learningNotebook.accountId, accountId), isNull(learningNotebook.removedAt), query.cursor ? gt(learningNotebook.itemId, query.cursor) : undefined)).orderBy(asc(learningNotebook.itemId)).limit(query.limit + 1);
      return { contractVersion: '1' as const, entries: entries.slice(0, query.limit).map(item => item.entry), nextCursor: entries.length > query.limit ? entries[query.limit - 1]!.itemId : null };
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }
  notebookAction(accountId: string, rawInput: unknown, key: string) {
    const input = learningNotebookActionSchema.parse(rawInput);
    return this.command(accountId, 'notebook', input, key, async (tx, _profile, now) => {
      const [previous] = await tx.select().from(learningNotebook).where(and(eq(learningNotebook.accountId, accountId), eq(learningNotebook.itemId, input.itemId)));
      const currentVersion = previous?.version ?? 0;
      if (currentVersion !== input.expectedVersion) throw new ApiError(409, 'LEARNING_NOTEBOOK_CHANGED', 'Refresh the notebook entry before changing it.', { currentVersion });
      if (currentVersion >= 2147483647) throw new ApiError(409, 'LEARNING_NOTEBOOK_CHANGED', 'This entry has reached its revision limit.');
      const version = currentVersion + 1;
      if (input.type === 'remove') {
        if (!previous) throw new ApiError(404, 'LEARNING_NOTEBOOK_NOT_FOUND', 'Notebook entry not found.');
        // Retain only a tombstone version and public authored context so an
        // older tab cannot resurrect a removed note with an old save command.
        const entry = { ...previous.entry, note: '', version, updatedAt: now.toISOString() };
        await tx.update(learningNotebook).set({ entry, version, removedAt: now }).where(and(eq(learningNotebook.accountId, accountId), eq(learningNotebook.itemId, input.itemId)));
        return learningNotebookActionResponseSchema.parse({ contractVersion: '1', type: 'remove', itemId: input.itemId, version, entry: null, xpAwarded: 0 });
      }
      const authored = portfolioNotebookItem(input.itemId, input.contentVersion) ?? chartNotebookItem(input.itemId, input.contentVersion) ?? notebookItem(input.itemId, input.contentVersion);
      const entry: LearningNotebookEntry = { ...authored, note: input.note, version, createdAt: previous?.entry.createdAt ?? now.toISOString(), updatedAt: now.toISOString() };
      await tx.insert(learningNotebook).values({ accountId, itemId: input.itemId, entry, version }).onConflictDoUpdate({ target: [learningNotebook.accountId, learningNotebook.itemId], set: { entry, version, removedAt: null } });
      return learningNotebookActionResponseSchema.parse({ contractVersion: '1', type: 'save', itemId: input.itemId, version, entry, xpAwarded: 0 });
    });
  }

  home(accountId: string): Promise<LearningHome> {
    return this.database.requireDb().transaction(async tx => {
      const profile = await this.readTimeZone(tx, accountId);
      const today = localLearningDate(this.clock.now(), profile.timeZone);
      // Repeated notebook practice may accumulate history. The home projection
      // needs only its open attempts, never every past practice attempt/event.
      const attempts = await tx.select().from(learningAttempts).where(and(eq(learningAttempts.accountId, accountId), or(ne(learningAttempts.kind, 'practice'), isNull(learningAttempts.completedAt)))).orderBy(desc(learningAttempts.updatedAt));
      const awards = await tx.select().from(learningAwards).where(eq(learningAwards.accountId, accountId));
      const days = await tx.select().from(learningDays).where(eq(learningDays.accountId, accountId));
      const reviews = await tx.select().from(learningReviews).where(eq(learningReviews.accountId, accountId));
      const notebook = await tx.select({ itemId: learningNotebook.itemId }).from(learningNotebook).where(and(eq(learningNotebook.accountId, accountId), isNull(learningNotebook.removedAt)));
      const events = await tx.select().from(learningEvents)
        .where(and(eq(learningEvents.accountId, accountId), eq(learningEvents.type, 'answer'), eq(learningEvents.firstAnswer, true)))
        .orderBy(asc(learningEvents.sequence));
      const coreIds = new Set(coreQuestionIds());
      const correctCoreQuestionIds = awards.filter(item => coreIds.has(item.questionId)).map(item => item.questionId);
      const completedMissionIds = [...new Set(attempts.filter(item => item.kind === 'mission' && item.completedAt).map(item => item.missionId!))];
      const completedChallengeIds = [...new Set(attempts.filter(item => item.kind === 'challenge' && item.completedAt).map(item => item.activityId))];
      const first = events.filter(event => !event.questionId.startsWith('study-'));
      const active = attempts.find(item => item.contentVersion !== 'portfolio-learning-v1' && item.completedAt === null && (item.kind !== 'quick' || item.eligibleLocalDate === today));
      const nextMission = publishedMissions.find(mission => !completedMissionIds.includes(mission.id));
      const current = catalog.courses.find(course => course.missions.some(m => m.id === (active?.missionId ?? nextMission?.id))
        || course.challenges.some(c => c.id === active?.activityId)) ?? catalog.courses[0]!;
      const dueReviews = reviews.filter(item => item.dueLocalDate && item.dueLocalDate <= today && (item.stage === 1 || item.stage === 2)).map(item => ({ missionId: item.missionId, stage: item.stage, dueLocalDate: item.dueLocalDate! }));
      const awardIds = new Set(awards.map(item => item.questionId));
      const todaysQuick = attempts.find(item => item.kind === 'quick' && item.eligibleLocalDate === today);
      const quickChallengeAvailable = !dueReviews.length && !todaysQuick?.completedAt && publishedMissions.some(mission => completedMissionIds.includes(mission.id) && !awardIds.has(quickQuestionId(mission.id)));
      const detective = attempts.find(item => item.kind === 'challenge' && item.activityId === 'market-detective' && item.completedAt && item.progress.every(item => item.firstTryCorrect === true && !item.hintUsed));
      return learningHomeResponseSchema.parse({
        contractVersion: '1', courseId: current.courseId, contentVersion: current.contentVersion, timeZone: profile.timeZone, timeZoneLocked: profile.timeZoneLocked,
        todayLocalDate: today, totalXp: awards.reduce((sum, item) => sum + item.xp, 0), coreXpEarned: awards.reduce((sum, item) => sum + (coreIds.has(item.questionId) ? item.xp : 0), 0),
        coreXpAvailable: catalog.courses.reduce((sum, c) => sum + c.coreXpAvailable, 0), correctCoreQuestionIds, completedMissionIds, completedChallengeIds,
        firstTry: { answered: first.length, correct: first.filter(item => item.correct).length, correctWithoutHint: first.filter(item => item.withoutHint).length },
        todayStory: nextMission ? (() => {
          const activeMission = attempts.find(item => item.kind === 'mission' && item.missionId === nextMission.id && item.completedAt === null);
          const nextQuestionId = activeMission?.progress.find(item => item.completedAt === null)?.questionId;
          const currentCard = nextQuestionId ? nextMission.cards.find(item => item.question.id === nextQuestionId) : undefined;
          return { missionId: nextMission.id, cardId: currentCard?.id ?? nextMission.cards.find(item => !awardIds.has(item.question.id))?.id ?? nextMission.cards[0]!.id, invitation: nextMission.invitation };
        })() : null,
        continueAttempt: active ? { attemptId: active.id, kind: active.kind, activityId: active.activityId, missionId: active.missionId, nextQuestionId: active.progress.find(item => item.completedAt === null)?.questionId ?? null } : null,
        notebookCount: notebook.length, dueReviews, quickChallengeAvailable, streak: learningStreak(days.map(item => item.localDate), today),
        timeline: publishedMissions.map(mission => {
          const completed = attempts.find(item => item.kind === 'mission' && item.missionId === mission.id && item.completedAt);
          return { missionId: mission.id, title: mission.title, historicalDate: mission.cards.find(item => item.historicalDate)?.historicalDate ?? null, unlocked: !!completed, completedAt: completed?.completedAt?.toISOString() ?? null };
        }), wins: detective ? [{ id: 'market-detective', title: 'Market detective', earnedAt: detective.completedAt!.toISOString() }] : []
      });
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }
}
