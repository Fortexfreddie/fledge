import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  learningCourseResponseSchema, learningHomeResponseSchema, learningTimeZoneSchema,
  learningAttemptActionSchema, startLearningAttemptSchema
} from '@fledge/contracts';
import { AppModule } from '../src/app.module';
import { configureApp, createAdapter } from '../src/bootstrap';
import { AppConfig, parseConfig } from '../src/platform/config';
import {
  challengeActivity, checkSample, contentVersion, coreMissionIds, getLearningCourse,
  missionActivity, notebookItem, practiceActivity, publicActivity, recallActivity
} from '../src/modules/learning/content';
import { addLearningDays, learningStreak, localLearningDate } from '../src/modules/learning/calendar';
import { applyLearningAction, initialLearningProgress } from '../src/modules/learning/workflow';

describe('versioned crypto learning and server answer boundary', () => {
  test('publishes six missions, twelve distinct questions and no answer keys', () => {
    const course = getLearningCourse();
    expect(learningCourseResponseSchema.parse(course)).toEqual(course);
    expect(course.missions).toHaveLength(6);
    expect(course.missions.flatMap(item => item.cards)).toHaveLength(12);
    expect(new Set(course.missions.flatMap(item => item.cards.map(card => card.question.id))).size).toBe(12);
    expect(JSON.stringify(course)).not.toMatch(/correctChoiceId|"feedback"|"hint"/);
    expect(course.challenges.find(item => item.id === 'ray-paper-lab')?.resource).toMatchObject({ network: 'solana', currency: 'USD', executesTrade: false, attribution: { label: 'Data provided by CoinGecko' } });
    expect(() => getLearningCourse('unknown-v2')).toThrow(expect.objectContaining({ code: 'LEARNING_CONTENT_NOT_FOUND' }));
  });

  test('all core, challenge and recall questions validate their keys and option feedback', () => {
    const activities = coreMissionIds().flatMap(id => [missionActivity(id), recallActivity(id, 'review', 1), recallActivity(id, 'review', 2), recallActivity(id, 'quick')]);
    activities.push(challengeActivity('market-detective'), challengeActivity('ray-paper-lab'));
    const questionIds = activities.flatMap(item => item.questions.map(item => item.question.id));
    expect(new Set(questionIds).size).toBe(questionIds.length);
    for (const activity of activities) {
      let progress = initialLearningProgress(activity);
      for (const item of activity.questions) {
        expect(item.question.choices.every(option => !!item.feedback[option.id])).toBe(true);
        const result = applyLearningAction(activity, progress, { contractVersion: '1', type: 'answer', expectedVersion: 0, questionId: item.question.id, choiceId: item.correctChoiceId }, new Date('2026-12-12T12:00:00Z'));
        expect(result.correct).toBe(true);
        progress = result.progress;
      }
      expect(progress.every(item => item.completedAt !== null)).toBe(true);
      expect(JSON.stringify(publicActivity(activity))).not.toContain('correctChoiceId');
    }
  });

  test('wrong answer and hints preserve retries and first-try truth', () => {
    const activity = missionActivity('satoshi'), now = new Date('2026-12-12T12:00:00Z');
    const questionId = activity.questions[0]!.question.id;
    const wrong = applyLearningAction(activity, initialLearningProgress(activity), { contractVersion: '1', type: 'answer', expectedVersion: 0, questionId, choiceId: 'option-1' }, now);
    expect(wrong).toMatchObject({ correct: false, complete: false, firstAnswer: true, firstTryWithoutHint: false });
    const hint = applyLearningAction(activity, wrong.progress, { contractVersion: '1', type: 'hint', expectedVersion: 1, questionId }, now);
    expect(hint).toMatchObject({ correct: null, complete: false });
    expect(hint.progress[0]?.feedback).toBe(hint.feedback);
    const right = applyLearningAction(activity, hint.progress, { contractVersion: '1', type: 'answer', expectedVersion: 2, questionId, choiceId: 'option-2' }, now);
    expect(right.progress[0]).toMatchObject({ answers: 2, hintUsed: true, firstTryCorrect: false, completedAt: now.toISOString() });
    expect(() => applyLearningAction(activity, right.progress, { contractVersion: '1', type: 'answer', expectedVersion: 3, questionId, choiceId: 'bmoney' }, now)).toThrow(expect.objectContaining({ code: 'LEARNING_QUESTION_CHANGED' }));
    expect(() => applyLearningAction(activity, wrong.progress, { contractVersion: '1', type: 'answer', expectedVersion: 1, questionId, choiceId: 'invented' }, now)).toThrow(expect.objectContaining({ code: 'LEARNING_CHOICE_INVALID' }));
  });

  test('sample always awards zero and notebook practice identifies its source card', () => {
    expect(checkSample(contentVersion, 'double-spend-a', 'option-1')).toMatchObject({ correct: false, xpAwarded: 0, persistent: false, nextCardId: 'paper-arrives' });
    expect(checkSample(contentVersion, 'double-spend-a', 'option-2')).toMatchObject({ correct: true, xpAwarded: 0, nextCardId: 'headline-in-block' });
    expect(() => checkSample(contentVersion, 'bmoney-before-paper', 'bmoney')).toThrow();
    expect(notebookItem('genesis-headline', contentVersion)).toMatchObject({ cardId: 'paper-arrives', missionId: 'satoshi' });
    expect(practiceActivity('genesis-headline').questions[0]?.question.id).toBe('double-spend-a');
    expect(() => notebookItem('private-client-supplied-card', contentVersion)).toThrow();
  });

  test('strict actions reject client scores, owners, and unknown activity kinds', () => {
    expect(() => learningAttemptActionSchema.parse({ contractVersion: '1', type: 'answer', expectedVersion: 0, questionId: 'q', choiceId: 'a', xpAwarded: 100 })).toThrow();
    expect(() => startLearningAttemptSchema.parse({ contractVersion: '1', kind: 'mission', missionId: 'satoshi', accountId: 'another-user' })).toThrow();
    expect(() => startLearningAttemptSchema.parse({ contractVersion: '1', kind: 'trade' })).toThrow();
    for (const zone of ['UTC', 'Africa/Lagos', 'America/New_York', 'Asia/Kolkata']) expect(learningTimeZoneSchema.parse(zone)).toBe(zone);
    for (const zone of ['+01:00', 'UTC+1', 'Mars/City', '']) expect(() => learningTimeZoneSchema.parse(zone)).toThrow();
  });
});

describe('local learning calendar', () => {
  test('uses saved zones, leap days and local dates, not elapsed 24-hour windows', () => {
    expect(localLearningDate(new Date('2026-12-12T23:30:00Z'), 'Africa/Lagos')).toBe('2026-12-13');
    expect(localLearningDate(new Date('2026-12-13T00:30:00Z'), 'America/New_York')).toBe('2026-12-12');
    expect(addLearningDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addLearningDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(localLearningDate(new Date('2026-03-08T06:30:00Z'), 'America/New_York')).toBe('2026-03-08');
    expect(localLearningDate(new Date('2026-03-08T07:30:00Z'), 'America/New_York')).toBe('2026-03-08');
    expect(addLearningDays('2026-03-08', 3)).toBe('2026-03-11');
  });
  test('a missed day restarts current, preserves best and credits each date once', () => {
    const dates = ['2026-12-08', '2026-12-09', '2026-12-09', '2026-12-10'];
    expect(learningStreak(dates, '2026-12-11')).toMatchObject({ current: 3, best: 3, creditedToday: false });
    expect(learningStreak(dates, '2026-12-12')).toMatchObject({ current: 0, best: 3 });
    const restarted = learningStreak([...dates, '2026-12-12'], '2026-12-12');
    expect(restarted).toMatchObject({ current: 1, best: 3, creditedToday: true });
    expect(restarted.week).toHaveLength(7);
    expect(learningStreak([], '2026-12-12')).toMatchObject({ current: 0, best: 0 });
  });
});

describe('public course HTTP and private learning denial without a database', () => {
  let app: NestFastifyApplication;
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(AppConfig).useValue({ value: parseConfig({ NODE_ENV: 'test', ALLOWED_ORIGINS: 'http://127.0.0.1:5173' }) }).compile();
    app = module.createNestApplication<NestFastifyApplication>(createAdapter(), { logger: false });
    await configureApp(app);
  });
  afterAll(async () => { await app?.close(); });
  test('serves public cards and sample feedback without persistence or provider calls', async () => {
    const response = await app.inject('/api/v1/learning/course');
    expect(response.statusCode).toBe(200);
    expect(learningCourseResponseSchema.parse(response.json())).toEqual(getLearningCourse());
    expect(response.body).not.toContain('correctChoiceId');
    const sample = await app.inject({ method: 'POST', url: '/api/v1/learning/sample/check', headers: { origin: 'http://127.0.0.1:5173' }, payload: { contractVersion: '1', contentVersion, questionId: 'double-spend-a', choiceId: 'option-2' } });
    expect(sample.statusCode).toBe(200);
    expect(sample.json()).toMatchObject({ correct: true, xpAwarded: 0, persistent: false });
    expect((await app.inject('/api/v1/learning/course?accountId=someone')).statusCode).toBe(400);
    expect((await app.inject('/api/v1/learning/course?contentVersion=old-v0')).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: '/api/v1/learning/sample/check', payload: { contractVersion: '1', contentVersion, questionId: 'double-spend-a', choiceId: 'once' } })).statusCode).toBe(403);
  });
  test.each(['/home', '/notebook', '/attempts/00000000-0000-4000-8000-000000000001'])('denies unverified private reads at %s', async path => {
    const response = await app.inject({ url: `/api/v1/learning${path}`, headers: { 'x-actor-id': 'someone', authorization: 'Bearer invented' } });
    expect(response.statusCode).toBe(401);
    expect(response.json().code).toBe('AUTH_REQUIRED');
  });
  test('OpenAPI exposes strict learning schemas and cookie security', async () => {
    const document = (await app.inject('/api/v1/openapi.json')).json();
    expect(document.paths['/api/v1/learning/course'].get.responses[200]).toBeDefined();
    expect(document.paths['/api/v1/learning/home'].get.security).toEqual([{ session: [] }]);
    expect(document.paths['/api/v1/learning/attempts/{id}/actions'].post.parameters).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'Idempotency-Key', required: true })]));
    expect(() => learningHomeResponseSchema.parse({})).toThrow();
  });
});
