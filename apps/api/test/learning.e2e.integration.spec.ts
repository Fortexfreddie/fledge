import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { learningActionResponseSchema, learningAttemptResponseSchema, learningHomeResponseSchema, learningNotebookResponseSchema } from '@fledge/contracts';
import { AppModule } from '../src/app.module';
import { configureApp, createAdapter } from '../src/bootstrap';
import { AppConfig, parseConfig } from '../src/platform/config';
import { contentVersion } from '../src/modules/learning/content';
import { Clock } from '../src/modules/trading/runtime';
import type { GuidedLessonView } from '../src/modules/replay/replay-responses';
import type { ReplayBuyQuote } from '../src/modules/replay/lesson-math';
import { isolatedPostgres, type IsolatedPostgres } from './support/postgres';

const origin = 'http://127.0.0.1:5173';
  const base = { contractVersion: '1' as const };
  class DemoClock extends Clock { override now() { return new Date('2026-12-12T12:00:00Z'); } }

describe('signed-in learning, privacy and restore over real loopback HTTP', () => {
  let pg: IsolatedPostgres, app: NestFastifyApplication, api: string;
  beforeEach(async () => {
    pg = undefined!;
    app = undefined!;
    pg = await isolatedPostgres();
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AppConfig).useValue({ value: parseConfig({ NODE_ENV: 'test', DATABASE_URL: pg.config.value.DATABASE_URL, ALLOWED_ORIGINS: origin }) })
      .overrideProvider(Clock).useValue(new DemoClock()).compile();
    app = module.createNestApplication<NestFastifyApplication>(createAdapter(), { logger: false });
    await configureApp(app);
    await app.listen(0, '127.0.0.1');
    api = await app.getUrl();
  });
  afterEach(async () => {
    const currentApp = app, currentPg = pg;
    app = undefined!;
    pg = undefined!;
    try { await currentApp?.close(); }
    finally { await currentPg?.close(); }
  });

  async function person(role: 'teen' | 'parent' = 'teen') {
    let cookie = '';
    const credentials = { email: `learning-${randomUUID()}@example.invalid`, password: 'Fictional learning password 28!', role };
    const send = async (path: string, payload?: object, options: { key?: string; method?: string; omitOrigin?: boolean; contentType?: string } = {}) => {
      const headers = new Headers();
      if (!options.omitOrigin) headers.set('origin', origin);
      if (cookie) headers.set('cookie', cookie);
      if (payload) headers.set('content-type', options.contentType ?? 'application/json');
      if (options.key) headers.set('idempotency-key', options.key);
      const response = await fetch(api + path, { method: options.method ?? (payload ? 'POST' : 'GET'), headers, body: payload ? JSON.stringify(payload) : undefined });
      for (const header of response.headers.getSetCookie()) {
        const pair = header.split(';')[0]!;
        if (pair.startsWith('fledge_session=')) cookie = pair === 'fledge_session=' ? '' : pair;
      }
      return response;
    };
    const registration = await send('/api/v1/auth/sign-up', credentials);
    expect(registration.status).toBe(201);
    const account = await registration.json() as { accountId: string };
    return { send, account, credentials };
  }
  async function body(response: Response, status = 200) {
    const data = await response.json() as Record<string, unknown>;
    expect({ status: response.status, code: data.code }).toEqual({ status, code: status < 400 ? undefined : expect.any(String) });
    return data;
  }

  test('feedback, ten-point awards, private notebook and resume survive sign-out/sign-in without a round or parent', async () => {
    const teen = await person();
    const prefs = await teen.send('/api/v1/learning/preferences', { ...base, timeZone: 'Africa/Lagos' }, { method: 'PATCH', key: randomUUID() });
    expect(await body(prefs)).toMatchObject({ timeZone: 'Africa/Lagos', timeZoneLocked: false });
    const start = await teen.send('/api/v1/learning/attempts', { ...base, kind: 'mission', missionId: 'satoshi' }, { key: randomUUID() });
    let attempt = learningAttemptResponseSchema.parse(await body(start));
    expect(JSON.stringify(attempt)).not.toContain('correctChoiceId');
    const act = async (choiceId: string) => {
      const response = await teen.send(`/api/v1/learning/attempts/${attempt.attemptId}/actions`, { ...base, type: 'answer', expectedVersion: attempt.version, questionId: attempt.nextQuestionId, choiceId }, { key: randomUUID() });
      const result = learningActionResponseSchema.parse(await body(response));
      attempt = result.attempt;
      return result;
    };
    expect(await act('option-1')).toMatchObject({ correct: false, xpAwarded: 0 });
    expect(await act('option-2')).toMatchObject({ correct: true, xpAwarded: 10 });
    const note = 'Private discovery about signatures and spending.';
    expect(await body(await teen.send('/api/v1/learning/notebook/actions', { ...base, type: 'save', contentVersion, itemId: 'paper-arrives', note, expectedVersion: 0 }, { key: randomUUID() }))).toMatchObject({ xpAwarded: 0, entry: { note } });
    expect((await teen.send('/api/v1/auth/sign-out', {})).status).toBe(204);
    expect(await body(await teen.send('/api/v1/learning/home'), 401)).toMatchObject({ code: 'AUTH_REQUIRED' });
    const { email, password } = teen.credentials;
    expect((await teen.send('/api/v1/auth/sign-in', { email, password })).status).toBe(200);
    const home = learningHomeResponseSchema.parse(await body(await teen.send('/api/v1/learning/home')));
    expect(home).toMatchObject({ totalXp: 10, notebookCount: 1, continueAttempt: { attemptId: attempt.attemptId, nextQuestionId: 'double-spend-a' } });
    expect(learningNotebookResponseSchema.parse(await body(await teen.send('/api/v1/learning/notebook'))).entries[0]?.note).toBe(note);
    expect(await act('option-2')).toMatchObject({ xpAwarded: 10, dailyCreditAwarded: true, attempt: { totalXp: 20 } });
    expect(await body(await teen.send('/api/v1/auth/me'))).toMatchObject({ activeRoundId: null });
  });

  test('an accepted family link exposes neither learning attempts, notes nor XP to the guardian or siblings', async () => {
    const [teen, sibling, parent] = await Promise.all([person(), person(), person('parent')]);
    const offered = await body(await parent.send('/api/v1/family/invitations', { limitPercent: '25' }), 201);
    const invitation = offered.invitation as { id: string };
    const accepted = await body(await teen.send('/api/v1/family/invitations/accept', { token: offered.token, invitationId: invitation.id, confirmed: true }));
    expect(accepted.link).toBeDefined();
    const attempt = learningAttemptResponseSchema.parse(await body(await teen.send('/api/v1/learning/attempts', { ...base, kind: 'mission', missionId: 'satoshi' }, { key: randomUUID() })));
    const privateText = 'Only this learner can read this course note.';
    await body(await teen.send('/api/v1/learning/notebook/actions', { ...base, type: 'save', contentVersion, itemId: 'paper-arrives', note: privateText, expectedVersion: 0 }, { key: randomUUID() }));
    for (const other of [parent, sibling]) {
      expect(await body(await other.send(`/api/v1/learning/attempts/${attempt.attemptId}`), 404)).toMatchObject({ code: 'LEARNING_ATTEMPT_NOT_FOUND' });
      expect(await body(await other.send(`/api/v1/learning/attempts/${attempt.attemptId}/actions`, { ...base, type: 'answer', expectedVersion: 0, questionId: 'bmoney-before-paper', choiceId: 'bmoney' }, { key: randomUUID() }), 404)).toMatchObject({ code: 'LEARNING_ATTEMPT_NOT_FOUND' });
      const home = await body(await other.send('/api/v1/learning/home'));
      expect(home).toMatchObject({ totalXp: 0, notebookCount: 0 });
      expect(JSON.stringify(home)).not.toContain(privateText);
      expect(await body(await other.send('/api/v1/learning/notebook'))).toMatchObject({ entries: [] });
    }
    const dashboard = JSON.stringify(await body(await parent.send('/api/v1/parent/dashboard')));
    expect(dashboard).not.toMatch(/Only this learner|totalXp|completedMissionIds/);
  });

  test('strict commands require the session, allowed Origin, JSON and stable idempotency key', async () => {
    const teen = await person();
    const start = { ...base, kind: 'mission', missionId: 'satoshi' };
    expect(await body(await teen.send('/api/v1/learning/attempts', start), 400)).toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(await body(await teen.send('/api/v1/learning/attempts', start, { key: randomUUID(), omitOrigin: true }), 403)).toMatchObject({ code: 'CSRF_REJECTED' });
    expect(await body(await teen.send('/api/v1/learning/attempts', start, { key: randomUUID(), contentType: 'text/plain' }), 415)).toMatchObject({ code: 'UNSUPPORTED_MEDIA_TYPE' });
    expect(await body(await teen.send('/api/v1/learning/attempts', { ...start, totalXp: 999 }, { key: randomUUID() }), 400)).toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(await body(await teen.send('/api/v1/learning/home?accountId=' + teen.account.accountId), 400)).toMatchObject({ code: 'VALIDATION_ERROR' });
    const key = randomUUID();
    await body(await teen.send('/api/v1/learning/attempts', start, { key }));
    expect(await body(await teen.send('/api/v1/learning/attempts', { ...start, missionId: 'btc-usdt' }, { key }), 409)).toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
  });

  test('learning and the full parent POV coexist: consent, approval, learner-only confirmation, restore and unlink', async () => {
    const [teen, parent] = await Promise.all([person(), person('parent')]);
    let attempt = learningAttemptResponseSchema.parse(await body(await teen.send('/api/v1/learning/attempts', { ...base, kind: 'mission', missionId: 'satoshi' }, { key: randomUUID() })));
    for (const choiceId of ['option-2', 'option-2']) {
      attempt = learningActionResponseSchema.parse(await body(await teen.send(`/api/v1/learning/attempts/${attempt.attemptId}/actions`, { ...base, type: 'answer', expectedVersion: attempt.version, questionId: attempt.nextQuestionId, choiceId }, { key: randomUUID() }))).attempt;
    }
    const secret = 'This course discovery is private even after linking.';
    await body(await teen.send('/api/v1/learning/notebook/actions', { ...base, type: 'save', contentVersion, itemId: 'paper-arrives', note: secret, expectedVersion: 0 }, { key: randomUUID() }));
    expect(await body(await parent.send('/api/v1/parent/dashboard'))).toMatchObject({ linkedLearners: [], pendingRequests: [] });
    const offered = await body(await parent.send('/api/v1/family/invitations', { limitPercent: '25' }), 201);
    const invitationId = (offered.invitation as { id: string }).id;
    const consent = await body(await teen.send('/api/v1/family/invitations/preview', { token: offered.token }));
    expect(consent).toMatchObject({ guardian: { accountId: parent.account.accountId }, terms: { limitPercent: '25' } });
    expect(await body(await parent.send('/api/v1/parent/dashboard'))).toMatchObject({ linkedLearners: [], openInvitations: [expect.objectContaining({ id: invitationId })] });
    const accepted = await body(await teen.send('/api/v1/family/invitations/accept', { token: offered.token, invitationId, confirmed: true }));
    const linkId = (accepted.link as { id: string }).id;
    const path = `/api/v1/family/links/${linkId}/lesson`;
    const opening = await body(await teen.send(path)) as unknown as GuidedLessonView;
    expect(opening).toMatchObject({ role: 'learner', portfolio: { cashUsd: '80' } });
    const quote = await body(await teen.send(`${path}/preview?date=2026-12-06&amountUsd=5.00`)) as unknown as ReplayBuyQuote;
    expect(quote).toMatchObject({ allowed: false, reason: 'MAX_ALLOCATION', maxAllowedBuyUsd: '2.51' });
    const request = await body(await teen.send(`${path}/actions`, { type: 'request-exception', expectedVersion: opening.version, amountUsd: quote.amountUsd, sharedMessage: 'Let us discuss the concentration, not the price forecast.' })) as unknown as GuidedLessonView;
    const dashboard = await body(await parent.send('/api/v1/parent/dashboard'));
    expect(dashboard).toMatchObject({ linkedLearners: [expect.objectContaining({ id: linkId, portfolio: opening.portfolio })], pendingRequests: [expect.objectContaining({ request: expect.objectContaining({ id: request.request!.id, status: 'pending' }) })] });
    const approval = await body(await parent.send(`${path}/actions`, { type: 'decide', expectedVersion: request.version, requestId: request.request!.id, decision: 'approve' })) as unknown as GuidedLessonView;
    expect(approval).toMatchObject({ role: 'guardian', portfolio: opening.portfolio, outcome: null, request: { status: 'approved' } });
    const confirmation = { type: 'confirm-buy', expectedVersion: approval.version, date: quote.date, amountUsd: quote.amountUsd, acceptedPriceUsd: quote.priceUsd, exceptionId: request.request!.id, privateContent: { reason: 'learn', note: 'My trade reasoning is also private.' } };
    expect(await body(await parent.send(`${path}/actions`, confirmation), 403)).toMatchObject({ code: 'FAMILY_ROLE_REQUIRED' });
    const filled = await body(await teen.send(`${path}/actions`, confirmation)) as unknown as GuidedLessonView;
    expect(filled).toMatchObject({ portfolio: { cashUsd: '75' }, outcome: { type: 'paper-buy' } });
    const parentView = await body(await parent.send(path));
    expect(parentView).toMatchObject({ role: 'guardian', outcome: filled.outcome, portfolio: filled.portfolio });
    expect(parentView).not.toHaveProperty('privateContent');
    expect(JSON.stringify([dashboard, parentView, await body(await parent.send('/api/v1/parent/dashboard'))])).not.toMatch(/This course discovery|My trade reasoning|totalXp|completedMissionIds/);
    expect(learningHomeResponseSchema.parse(await body(await teen.send('/api/v1/learning/home')))).toMatchObject({ totalXp: 20, notebookCount: 1, completedMissionIds: ['satoshi'] });
    expect(learningHomeResponseSchema.parse(await body(await parent.send('/api/v1/learning/home')))).toMatchObject({ totalXp: 0, notebookCount: 0 });
    await teen.send('/api/v1/auth/sign-out', {});
    await body(await teen.send('/api/v1/auth/sign-in', { email: teen.credentials.email, password: teen.credentials.password }));
    expect(await body(await teen.send(path))).toMatchObject({ outcome: filled.outcome });
    await body(await parent.send(`/api/v1/family/links/${linkId}/unlink`, { confirmed: true }));
    expect(await body(await parent.send(path), 404)).toMatchObject({ code: 'FAMILY_LINK_NOT_FOUND' });
    expect(await body(await parent.send('/api/v1/parent/dashboard'))).toMatchObject({ linkedLearners: [], pendingRequests: [] });
    expect(await body(await teen.send(path))).toMatchObject({ outcome: filled.outcome, endedAt: expect.any(String) });
    expect(learningNotebookResponseSchema.parse(await body(await teen.send('/api/v1/learning/notebook'))).entries[0]?.note).toBe(secret);
    expect(learningHomeResponseSchema.parse(await body(await teen.send('/api/v1/learning/home')))).toMatchObject({ totalXp: 20, completedMissionIds: ['satoshi'] });
  }, 60000);
});
