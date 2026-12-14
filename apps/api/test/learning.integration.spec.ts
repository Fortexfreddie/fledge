import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import type { LearningAttemptView } from '@fledge/contracts';
import { LearningService } from '../src/modules/learning/learning.service';
import { challengeActivity, contentVersion, coreMissionIds, missionActivity } from '../src/modules/learning/content';
import { Clock } from '../src/modules/trading/runtime';
import { Database } from '../src/platform/database';
import { fills, learningAttempts, learningAwards, learningCommands, learningDays, learningEvents, learningNotebook, learningProfiles } from '../src/platform/schema';
import { isolatedPostgres, type IsolatedPostgres } from './support/postgres';

class LearningClock extends Clock {
  value = new Date('2026-12-12T12:00:00Z');
  override now() { return new Date(this.value); }
}
const base = { contractVersion: '1' as const };

describe('private daily learning transactions in isolated PostgreSQL', () => {
  let pg: IsolatedPostgres, second: Database, learning: LearningService, anotherInstance: LearningService, clock: LearningClock;
  beforeAll(async () => {
    pg = await isolatedPostgres();
    second = new Database(pg.config);
    clock = new LearningClock();
    learning = new LearningService(pg.database, clock);
    anotherInstance = new LearningService(second, clock);
  });
  beforeEach(() => { clock.value = new Date('2026-12-12T12:00:00Z'); });
  afterAll(async () => { await second?.onModuleDestroy(); await pg?.close(); });

  async function answer(accountId: string, attempt: LearningAttemptView, choiceId: string, service = learning, key: string = randomUUID()) {
    return service.act(accountId, attempt.attemptId, { ...base, type: 'answer', expectedVersion: attempt.version, questionId: attempt.nextQuestionId, choiceId }, key);
  }
  async function completeMission(accountId: string, missionId = 'satoshi') {
    let attempt = await learning.start(accountId, { ...base, kind: 'mission', missionId }, randomUUID());
    for (const item of missionActivity(missionId).questions) attempt = (await answer(accountId, attempt, item.correctChoiceId)).attempt;
    return attempt;
  }

  test('wrong, hint, retry and restored attempt preserve private progress and award ten once', async () => {
    const accountId = await pg.actor();
    const empty = await learning.home(accountId);
    expect(empty).toMatchObject({ totalXp: 0, notebookCount: 0, completedMissionIds: [], streak: { current: 0, best: 0 } });
    let attempt = await learning.start(accountId, { ...base, kind: 'mission', missionId: 'satoshi' }, randomUUID());
    const wrong = await answer(accountId, attempt, 'option-1');
    expect(wrong).toMatchObject({ correct: false, xpAwarded: 0, dailyCreditAwarded: false });
    const hint = await learning.act(accountId, attempt.attemptId, { ...base, type: 'hint', expectedVersion: wrong.attempt.version, questionId: wrong.attempt.nextQuestionId }, randomUUID());
    const right = await answer(accountId, hint.attempt, 'option-2');
    expect(right).toMatchObject({ correct: true, xpAwarded: 10, dailyCreditAwarded: false });
    expect(right.attempt.progress[0]).toMatchObject({ answers: 2, firstTryCorrect: false, hintUsed: true });
    const actionKey = randomUUID();
    const input = { ...base, type: 'answer', expectedVersion: right.attempt.version, questionId: right.attempt.nextQuestionId, choiceId: 'option-2' };
    const finished = await learning.act(accountId, attempt.attemptId, input, actionKey);
    const replayed = await anotherInstance.act(accountId, attempt.attemptId, input, actionKey);
    expect(replayed).toEqual(finished);
    expect(finished).toMatchObject({ xpAwarded: 10, dailyCreditAwarded: true, attempt: { totalXp: 20, nextQuestionId: null, nextReviewLocalDate: '2026-12-13' } });
    expect(await anotherInstance.read(accountId, attempt.attemptId)).toEqual(finished.attempt);
    expect(JSON.stringify(finished)).not.toContain('correctChoiceId');
    attempt = await learning.start(accountId, { ...base, kind: 'mission', missionId: 'satoshi' }, randomUUID());
    expect(attempt.attemptId).toBe(finished.attempt.attemptId);
    expect((await learning.home(accountId)).firstTry).toEqual({ answered: 2, correct: 1, correctWithoutHint: 1 });
    expect(await pg.db.select().from(learningAwards).where(eq(learningAwards.accountId, accountId))).toHaveLength(2);
    expect(await pg.db.select().from(learningDays).where(eq(learningDays.accountId, accountId))).toHaveLength(1);
    await expect(learning.act(accountId, attempt.attemptId, { ...input, choiceId: 'signed' }, actionKey)).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
  });

  test('simultaneous starts/actions from two API instances cannot duplicate awards or daily credit', async () => {
    const accountId = await pg.actor();
    const starts = await Promise.all([learning, anotherInstance].map(service => service.start(accountId, { ...base, kind: 'mission', missionId: 'satoshi' }, randomUUID())));
    expect(starts[0]!.attemptId).toBe(starts[1]!.attemptId);
    const first = starts[0]!;
    const results = await Promise.allSettled([learning, anotherInstance].map(service => answer(accountId, first, 'option-2', service)));
    expect(results.filter(item => item.status === 'fulfilled')).toHaveLength(1);
    expect(results.find(item => item.status === 'rejected')).toMatchObject({ reason: { code: 'LEARNING_ATTEMPT_CHANGED' } });
    const next = await learning.read(accountId, first.attemptId);
    const key = randomUUID();
    const input = { ...base, type: 'answer', expectedVersion: next.version, questionId: next.nextQuestionId, choiceId: 'option-2' };
    const identical = await Promise.all([learning, anotherInstance].map(service => service.act(accountId, first.attemptId, input, key)));
    expect(identical[0]).toEqual(identical[1]);
    expect(await pg.db.select().from(learningAwards).where(eq(learningAwards.accountId, accountId))).toHaveLength(2);
    expect(await pg.db.select().from(learningDays).where(eq(learningDays.accountId, accountId))).toHaveLength(1);
    const practice = await learning.start(accountId, { ...base, kind: 'practice', cardId: 'before-bitcoin' }, randomUUID());
    expect(practice.nextQuestionId).toBe('bmoney-before-paper');
    expect(await answer(accountId, practice, 'option-2')).toMatchObject({ xpAwarded: 0, dailyCreditAwarded: false, attempt: { totalXp: 20 } });
  });

  test('a late command-journal failure rolls back answer, XP, day, review and zone lock together', async () => {
    const accountId = await pg.actor();
    const initial = await learning.start(accountId, { ...base, kind: 'mission', missionId: 'satoshi' }, randomUUID());
    const attempt = (await answer(accountId, initial, 'option-2')).attempt;
    const pool = pg.database.pool!;
    await pool.query(`CREATE FUNCTION reject_learning_command() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.key = 'force-rollback-key' THEN RAISE EXCEPTION 'test rollback'; END IF; RETURN NEW; END $$`);
    await pool.query(`CREATE TRIGGER test_learning_rollback BEFORE INSERT ON learning_commands FOR EACH ROW EXECUTE FUNCTION reject_learning_command()`);
    try {
      await expect(answer(accountId, attempt, 'option-2', learning, 'force-rollback-key')).rejects.toThrow();
      expect((await learning.read(accountId, attempt.attemptId)).version).toBe(1);
      expect(await pg.db.select().from(learningAwards).where(eq(learningAwards.accountId, accountId))).toHaveLength(1);
      expect(await pg.db.select().from(learningEvents).where(eq(learningEvents.accountId, accountId))).toHaveLength(1);
      expect(await pg.db.select().from(learningDays).where(eq(learningDays.accountId, accountId))).toHaveLength(0);
      expect((await learning.home(accountId)).timeZoneLocked).toBe(false);
      expect((await learning.home(accountId)).dueReviews).toEqual([]);
    } finally {
      await pool.query('DROP TRIGGER test_learning_rollback ON learning_commands');
      await pool.query('DROP FUNCTION reject_learning_command()');
    }
    expect(await answer(accountId, attempt, 'option-2')).toMatchObject({ xpAwarded: 10, dailyCreditAwarded: true });
  });

  test('attempt content is pinned, while version changes never create another award', async () => {
    const accountId = await pg.actor();
    const attempt = await learning.start(accountId, { ...base, kind: 'practice', cardId: 'paper-arrives' }, randomUUID());
    const [row] = await pg.db.select().from(learningAttempts).where(eq(learningAttempts.id, attempt.attemptId));
    const pinned = structuredClone(row!.activity);
    pinned.contentVersion = 'crypto-history-preserved-v0';
    pinned.questions[0]!.feedback['option-2'] = 'Feedback from the preserved content, not the current registry.';
    await pg.db.update(learningAttempts).set({ activity: pinned, contentVersion: pinned.contentVersion }).where(eq(learningAttempts.id, attempt.attemptId));
    const result = await answer(accountId, attempt, 'option-2');
    expect(result).toMatchObject({ feedback: 'Feedback from the preserved content, not the current registry.', xpAwarded: 10, attempt: { contentVersion: pinned.contentVersion } });
    const mission = await learning.start(accountId, { ...base, kind: 'mission', missionId: 'satoshi' }, randomUUID());
    const first = await answer(accountId, mission, 'option-2');
    expect(await answer(accountId, first.attempt, 'option-2')).toMatchObject({ xpAwarded: 0, attempt: { totalXp: 20 } });
  });

  test('notebook is private, versioned, paginated, XP-free and removed notes cannot be resurrected by retries', async () => {
    const [accountId, other] = await Promise.all([pg.actor(), pg.actor()]);
    const input = { ...base, type: 'save', itemId: 'paper-arrives', contentVersion, note: 'Only my private sentence.', expectedVersion: 0 };
    const key = randomUUID();
    const saved = await learning.notebookAction(accountId, input, key);
    expect(saved).toMatchObject({ version: 1, xpAwarded: 0, entry: { note: input.note, cardId: 'paper-arrives' } });
    expect(await anotherInstance.notebookAction(accountId, input, key)).toEqual(saved);
    expect((await learning.notebook(other, {})).entries).toEqual([]);
    const commands = await pg.db.select().from(learningCommands).where(and(eq(learningCommands.accountId, accountId), eq(learningCommands.operation, 'notebook')));
    expect(JSON.stringify(commands)).not.toContain(input.note);
    await learning.notebookAction(accountId, { ...input, itemId: 'before-bitcoin', note: '' }, randomUUID());
    const page = await learning.notebook(accountId, { limit: 1 });
    expect(page.entries).toHaveLength(1);
    expect((await learning.notebook(accountId, { cursor: page.nextCursor, limit: 1 })).entries[0]!.itemId).toBe('paper-arrives');
    await expect(learning.notebookAction(accountId, { ...input, note: 'stale overwrite' }, randomUUID())).rejects.toMatchObject({ code: 'LEARNING_NOTEBOOK_CHANGED' });
    const removal = { ...base, type: 'remove', itemId: input.itemId, expectedVersion: 1 };
    const removalKey = randomUUID();
    const removed = await learning.notebookAction(accountId, removal, removalKey);
    expect(removed).toMatchObject({ version: 2, entry: null, xpAwarded: 0 });
    expect(await learning.notebookAction(accountId, removal, removalKey)).toEqual(removed);
    expect(await learning.notebookAction(accountId, input, key)).toMatchObject({ version: 2, entry: null });
    const [tombstone] = await pg.db.select().from(learningNotebook).where(and(eq(learningNotebook.accountId, accountId), eq(learningNotebook.itemId, input.itemId)));
    expect(tombstone?.entry.note).toBe('');
    await expect(learning.notebookAction(accountId, input, randomUUID())).rejects.toMatchObject({ code: 'LEARNING_NOTEBOOK_CHANGED' });
    expect((await learning.home(accountId)).totalXp).toBe(0);
  });

  test('a mission crossing local midnight, reviews and quick challenges use the saved time zone', async () => {
    const accountId = await pg.actor();
    await learning.preferences(accountId, { ...base, timeZone: 'Africa/Lagos' }, randomUUID());
    clock.value = new Date('2026-12-12T22:59:00Z');
    let attempt = await learning.start(accountId, { ...base, kind: 'mission', missionId: 'satoshi' }, randomUUID());
    attempt = (await answer(accountId, attempt, 'option-2')).attempt;
    clock.value = new Date('2026-12-12T23:01:00Z');
    expect(await answer(accountId, attempt, 'option-2')).toMatchObject({ dailyCreditAwarded: true, attempt: { nextReviewLocalDate: '2026-12-14' } });
    expect(await learning.home(accountId)).toMatchObject({ todayLocalDate: '2026-12-13', streak: { current: 1, creditedToday: true } });
    await expect(learning.preferences(accountId, { ...base, timeZone: 'UTC' }, randomUUID())).rejects.toMatchObject({ code: 'LEARNING_TIME_ZONE_LOCKED' });
    await expect(learning.start(accountId, { ...base, kind: 'review', missionId: 'satoshi' }, randomUUID())).rejects.toMatchObject({ code: 'LEARNING_REVIEW_NOT_DUE' });
    const quick = await learning.start(accountId, { ...base, kind: 'quick' }, randomUUID());
    expect(await answer(accountId, quick, 'option-1')).toMatchObject({ xpAwarded: 10, dailyCreditAwarded: false });
    clock.value = new Date('2026-12-13T23:01:00Z');
    expect((await learning.home(accountId)).dueReviews).toEqual([{ missionId: 'satoshi', stage: 1, dueLocalDate: '2026-12-14' }]);
    await expect(learning.start(accountId, { ...base, kind: 'quick' }, randomUUID())).rejects.toMatchObject({ code: 'LEARNING_REVIEW_DUE' });
    const review = await learning.start(accountId, { ...base, kind: 'review', missionId: 'satoshi' }, randomUUID());
    expect(await answer(accountId, review, 'option-2')).toMatchObject({ dailyCreditAwarded: true, attempt: { nextReviewLocalDate: '2026-12-17' } });
    clock.value = new Date('2026-12-16T23:01:00Z');
    const secondReview = await learning.start(accountId, { ...base, kind: 'review', missionId: 'satoshi' }, randomUUID());
    expect(await answer(accountId, secondReview, 'option-2')).toMatchObject({ dailyCreditAwarded: true, attempt: { nextReviewLocalDate: null } });
    const home = await learning.home(accountId);
    expect(home).toMatchObject({ totalXp: 50, completedMissionIds: ['satoshi'], streak: { current: 1, best: 2 } });
    expect(home.dueReviews).toEqual([]);
  });

  test('overdue reviews stay due, quick challenges expire and a completed core question does not farm XP', async () => {
    const accountId = await pg.actor();
    await completeMission(accountId);
    const quick = await learning.start(accountId, { ...base, kind: 'quick' }, randomUUID());
    clock.value = new Date('2026-12-13T12:00:00Z');
    await expect(answer(accountId, quick, 'no')).rejects.toMatchObject({ code: 'LEARNING_QUICK_EXPIRED' });
    clock.value = new Date('2026-12-16T12:00:00Z');
    expect((await learning.home(accountId)).dueReviews).toMatchObject([{ dueLocalDate: '2026-12-13' }]);
    const due = await learning.start(accountId, { ...base, kind: 'review', missionId: 'satoshi' }, randomUUID());
    expect(await answer(accountId, due, 'option-2')).toMatchObject({ attempt: { nextReviewLocalDate: '2026-12-19' } });
    const practice = await learning.start(accountId, { ...base, kind: 'practice', cardId: 'paper-arrives' }, randomUUID());
    expect(await answer(accountId, practice, 'option-2')).toMatchObject({ xpAwarded: 0, dailyCreditAwarded: false });
  });

  test('ownership and database constraints reject cross-account attempts, awards and unsupported amounts', async () => {
    const [a, b] = await Promise.all([pg.actor(), pg.actor()]);
    const attempt = await learning.start(a, { ...base, kind: 'practice', cardId: 'paper-arrives' }, randomUUID());
    await learning.home(b);
    await expect(learning.read(b, attempt.attemptId)).rejects.toMatchObject({ code: 'LEARNING_ATTEMPT_NOT_FOUND' });
    await expect(answer(b, attempt, 'once')).rejects.toMatchObject({ code: 'LEARNING_ATTEMPT_NOT_FOUND' });
    await expect(pg.db.insert(learningAwards).values({ accountId: b, attemptId: attempt.attemptId, questionId: 'double-spend-a', xp: 10, createdAt: clock.now() })).rejects.toThrow();
    await expect(pg.db.insert(learningAwards).values({ accountId: a, attemptId: attempt.attemptId, questionId: 'double-spend-a', xp: 100, createdAt: clock.now() })).rejects.toThrow();
    expect(await pg.database.ready()).toBe(true);
    const before = await pg.db.select({ count: sql<number>`count(*)::int` }).from(learningProfiles);
    expect(before[0]!.count).toBeGreaterThan(0);
  });

  test('published courses total their core questions; challenges stay solo, separate and never place a trade', async () => {
    const accountId = await pg.actor();
    for (const id of coreMissionIds()) await completeMission(accountId, id);
    let home = await learning.home(accountId);
    expect(home).toMatchObject({ totalXp: 180, coreXpEarned: 180, coreXpAvailable: 180, todayStory: null, streak: { current: 1, best: 1 } });
    expect(home.completedMissionIds).toHaveLength(coreMissionIds().length);
    expect(home.timeline.every(item => item.unlocked)).toBe(true);
    for (const challengeId of ['market-detective', 'ray-paper-lab']) {
      let attempt = await learning.start(accountId, { ...base, kind: 'challenge', challengeId }, randomUUID());
      for (const item of challengeActivity(challengeId).questions) attempt = (await answer(accountId, attempt, item.correctChoiceId)).attempt;
    }
    home = await learning.home(accountId);
    expect(home).toMatchObject({ totalXp: 220, coreXpEarned: 180, completedChallengeIds: expect.arrayContaining(['market-detective', 'ray-paper-lab']), wins: [{ id: 'market-detective', title: 'Market detective', earnedAt: clock.now().toISOString() }] });
    expect(await pg.db.select().from(fills).where(eq(fills.ownerId, accountId))).toHaveLength(0);
    const practice = await learning.start(accountId, { ...base, kind: 'practice', cardId: 'paper-arrives' }, randomUUID());
    expect(await answer(accountId, practice, 'option-2')).toMatchObject({ xpAwarded: 0, dailyCreditAwarded: false });
    const repeat = await learning.start(accountId, { ...base, kind: 'practice', cardId: 'paper-arrives' }, randomUUID());
    expect(repeat.attemptId).not.toBe(practice.attemptId);
    expect(await answer(accountId, repeat, 'option-2')).toMatchObject({ xpAwarded: 0, dailyCreditAwarded: false });
    expect((await learning.home(accountId)).totalXp).toBe(220);
  });

  test('hints and corrected errors still earn full XP, but not the independent Market detective win', async () => {
    const accountId = await pg.actor();
    let attempt = await learning.start(accountId, { ...base, kind: 'challenge', challengeId: 'market-detective' }, randomUUID());
    attempt = (await learning.act(accountId, attempt.attemptId, { ...base, type: 'hint', expectedVersion: 0, questionId: attempt.nextQuestionId }, randomUUID())).attempt;
    attempt = (await answer(accountId, attempt, 'option-3')).attempt;
    attempt = (await answer(accountId, attempt, 'option-1')).attempt;
    expect(await answer(accountId, attempt, 'option-3')).toMatchObject({ xpAwarded: 10, dailyCreditAwarded: true, attempt: { totalXp: 20 } });
    expect(await learning.home(accountId)).toMatchObject({ totalXp: 20, wins: [], firstTry: { answered: 2, correct: 1, correctWithoutHint: 0 } });
  });

  test('a hint in one practice attempt keeps a later first answer out of the no-hint accuracy count', async () => {
    const accountId = await pg.actor();
    const practice = await learning.start(accountId, { ...base, kind: 'practice', cardId: 'paper-arrives' }, randomUUID());
    expect(practice.nextQuestionId).toBe('double-spend-a');
    await learning.act(accountId, practice.attemptId, { ...base, type: 'hint', expectedVersion: 0, questionId: practice.nextQuestionId }, randomUUID());
    let mission = await learning.start(accountId, { ...base, kind: 'mission', missionId: 'satoshi' }, randomUUID());
    mission = (await answer(accountId, mission, 'option-2')).attempt;
    await answer(accountId, mission, 'option-2');
    expect(await learning.home(accountId)).toMatchObject({ firstTry: { answered: 2, correct: 2, correctWithoutHint: 1 } });
    const first = await pg.db.select().from(learningEvents).where(and(eq(learningEvents.accountId, accountId), eq(learningEvents.questionId, 'double-spend-a'), eq(learningEvents.type, 'answer'), eq(learningEvents.firstAnswer, true)));
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ correct: true, withoutHint: false });
  });
});
