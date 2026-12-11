import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { AppModule } from '../src/app.module';
import { configureApp, createAdapter } from '../src/bootstrap';
import { hashToken } from '../src/modules/auth/security';
import { replayCreatedResponse, replayLessonResponse, replayPreviewResponse, replaySessionResponse } from '../src/modules/replay/replay-responses';
import type { ReplayAction } from '../src/modules/replay/replay-workflow';
import { AppConfig, parseConfig } from '../src/platform/config';
import { replaySessions } from '../src/platform/schema';
import { isolatedPostgres, type IsolatedPostgres } from './support/postgres';

const base = '/api/v1/replay';
const origin = 'https://fledge.example';
const secondClose = '1.2370624567093125';
const privateContent = { reason: 'other', note: 'Fictional private learner reflection.' } as const;

interface Created {
  session: { id: string; version: number };
  learnerToken: string;
  guardianToken: string;
}

function confirm(expectedVersion: number, amountUsd: string, exceptionId?: string): Extract<ReplayAction, { type: 'confirm-buy' }> {
  return {
    type: 'confirm-buy', expectedVersion, amountUsd, date: '2026-12-06', acceptedPriceUsd: secondClose,
    privateContent, ...(exceptionId ? { exceptionId } : {})
  };
}

describe('historical replay through Fastify and isolated PostgreSQL', () => {
  let pg: IsolatedPostgres, app: NestFastifyApplication;
  beforeAll(async () => {
    pg = await isolatedPostgres();
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AppConfig).useValue({ value: parseConfig({
        NODE_ENV: 'test', DATABASE_URL: pg.config.value.DATABASE_URL, ALLOWED_ORIGINS: origin
      }) }).compile();
    app = module.createNestApplication<NestFastifyApplication>(createAdapter(), { logger: false });
    await configureApp(app);
  });
  afterAll(async () => {
    try { await app?.close(); }
    finally { await pg?.close(); }
  });

  async function createSession() {
    const response = await app.inject({ method: 'POST', url: `${base}/sessions`, headers: { origin }, payload: {} });
    expect(response.statusCode).toBe(201);
    return replayCreatedResponse.parse(response.json());
  }

  function read(id: string, token?: string) {
    return app.inject({ url: `${base}/sessions/${id}`, headers: token ? { authorization: `Bearer ${token}` } : {} });
  }

  function act(id: string, token: string, command: ReplayAction) {
    return app.inject({
      method: 'POST', url: `${base}/sessions/${id}/actions`,
      headers: { origin, authorization: `Bearer ${token}` }, payload: command
    });
  }

  async function requestException(created: Created) {
    const response = await act(created.session.id, created.learnerToken, {
      type: 'request-exception', expectedVersion: 0, amountUsd: '5.00', sharedMessage: 'Can we discuss this amount?'
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ version: 1, request: { status: 'pending' }, outcome: null });
    return response.json<{ request: { id: string } }>().request.id;
  }

  test('the same $5 preview changes with the two published RAY closes', async () => {
    const lesson = await app.inject(`${base}/lesson`);
    expect(lesson.statusCode).toBe(200);
    expect(replayLessonResponse.parse(lesson.json()).observations).toHaveLength(2);
    const preview = (date: string) => app.inject(`${base}/preview?date=${date}&amountUsd=5.00`);
    const first = await preview('2026-12-05'), second = await preview('2026-12-06');
    expect([first.statusCode, second.statusCode]).toEqual([200, 200]);
    expect(replayPreviewResponse.parse(first.json())).toMatchObject({ priceUsd: '1.0613382999564187', allowed: true, maxAllowedBuyUsd: '5.00' });
    expect(replayPreviewResponse.parse(second.json())).toMatchObject({
      priceUsd: secondClose, allowed: false, reason: 'MAX_ALLOCATION', maxAllowedBuyUsd: '2.51',
      source: { network: 'solana', symbol: 'RAY', mode: 'historical-replay' }
    });
    const unaffordable = await app.inject(`${base}/preview?date=2026-12-06&amountUsd=80.01`);
    expect(unaffordable.statusCode).toBe(200);
    expect(replayPreviewResponse.parse(unaffordable.json())).toMatchObject({ allowed: false, reason: 'INSUFFICIENT_CASH', after: null });
  });

  test('OpenAPI distinguishes the three preview outcomes and the two role projections', async () => {
    const response = await app.inject('/api/v1/openapi.json');
    expect(response.statusCode).toBe(200);
    const paths = response.json().paths;
    const lesson = paths[`${base}/lesson`].get, preview = paths[`${base}/preview`].get;
    const create = paths[`${base}/sessions`].post, read = paths[`${base}/sessions/{id}`].get;
    const act = paths[`${base}/sessions/{id}/actions`].post;
    for (const route of [lesson, preview, create, read, act]) {
      expect(route.responses[403].content['application/json'].schema.required).toContain('requestId');
      expect(route.responses[429].content['application/json'].schema.required).toContain('code');
    }
    expect(lesson.responses[200].content['application/json'].schema.required).toEqual(expect.arrayContaining(['source', 'marketData', 'observations']));
    expect(lesson.responses[503]).toBeUndefined();
    const decisions = preview.responses[200].content['application/json'].schema.oneOf;
    expect(decisions).toHaveLength(3);
    for (const decision of decisions) {
      const { reason, after, allowed } = decision.properties;
      expect(allowed.enum).toEqual([reason.enum[0] === null]);
      if (reason.enum[0] === 'INSUFFICIENT_CASH') expect(after.enum).toEqual([null]);
      else expect(after.required).toContain('portfolioValueUsd');
    }
    expect(create.responses[201].content['application/json'].schema.required).toEqual(expect.arrayContaining(['session', 'learnerToken', 'guardianToken']));
    for (const route of [read, act]) {
      expect(route.security).toEqual([{ replayRole: [] }]);
      expect(route.responses[404]).toBeDefined();
      expect(route.responses[503]).toBeDefined();
      const variants = route.responses[200].content['application/json'].schema.oneOf;
      expect(variants).toHaveLength(2);
      for (const variant of variants) {
        expect(variant.additionalProperties).toBe(false);
        if (variant.properties.role.enum[0] === 'learner') expect(variant.required).toContain('privateContent');
        else expect(variant.properties).not.toHaveProperty('privateContent');
      }
    }
    expect(act.responses[403].description).toContain('REPLAY_ROLE_REQUIRED');
    expect(act.responses[409].content['application/json'].schema.required).toContain('code');
  });

  test('a browser on an allowed origin can preflight a capability-bearing JSON action', async () => {
    const preflight = await app.inject({
      method: 'OPTIONS', url: `${base}/sessions/${randomUUID()}/actions`,
      headers: {
        origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization,content-type'
      }
    });
    expect(preflight.statusCode).toBe(204);
    expect(preflight.headers['access-control-allow-origin']).toBe(origin);
    const allowed = String(preflight.headers['access-control-allow-headers']).toLowerCase().split(',').map((name) => name.trim());
    expect(allowed).toEqual(expect.arrayContaining(['authorization', 'content-type']));
  });

  test('an approval covers one learner confirmation, concurrent retries share a receipt, and only the learner sees their note', async () => {
    const created = await createSession();
    const { id } = created.session;
    const requestId = await requestException(created);
    const guardianView = await read(id, created.guardianToken);
    expect(guardianView.json()).toMatchObject({ role: 'guardian', request: { sharedMessage: 'Can we discuss this amount?' } });
    const approved = await act(id, created.guardianToken, {
      type: 'decide', expectedVersion: 1, requestId, decision: 'approve', guardianMessage: 'Try it once.'
    });
    expect(approved.statusCode).toBe(200);
    expect(approved.json()).toMatchObject({ version: 2, request: { status: 'approved' }, outcome: null });

    const buy = confirm(2, '5.00', requestId);
    const changedQuote = await act(id, created.learnerToken, { ...buy, acceptedPriceUsd: '1' });
    expect(changedQuote.statusCode).toBe(409);
    expect(changedQuote.json().code).toBe('REPLAY_QUOTE_CHANGED');
    const tooLarge = await act(id, created.learnerToken, confirm(2, '5.01', requestId));
    expect(tooLarge.statusCode).toBe(409);
    expect(tooLarge.json().code).toBe('EXCEPTION_REQUIRED');
    const responses = await Promise.all([act(id, created.learnerToken, buy), act(id, created.learnerToken, buy)]);
    expect(responses.map((response) => response.statusCode)).toEqual([200, 200]);
    const filled = responses[0].json();
    expect(responses[1].json()).toEqual(filled);
    expect(filled).toMatchObject({
      role: 'learner', version: 3, request: { status: 'consumed' }, privateContent,
      outcome: { type: 'paper-buy', receipt: { id: expect.any(String), simulated: true, appliedExceptionId: requestId } }
    });
    expect(Number(filled.portfolio.cashUsd)).toBe(75);
    expect(filled.portfolio).toEqual(filled.outcome.receipt.portfolio);
    const stale = await act(id, created.learnerToken, { type: 'keep-cash', expectedVersion: 2 });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().code).toBe('REPLAY_CHANGED');
    const again = await act(id, created.learnerToken, confirm(3, '5.00', requestId));
    expect(again.statusCode).toBe(409);
    expect(again.json().code).toBe('LESSON_COMPLETE');
    expect((await read(id, created.learnerToken)).json()).toEqual(filled);
    const guardian = await read(id, created.guardianToken);
    expect(guardian.json()).toMatchObject({ role: 'guardian', version: 3, outcome: filled.outcome });
    expect(replaySessionResponse.parse(filled).role).toBe('learner');
    const guardianProjection = replaySessionResponse.parse(guardian.json());
    expect(guardianProjection.role).toBe('guardian');
    expect(replaySessionResponse.safeParse({ ...guardianProjection, privateContent }).success).toBe(false);
    expect(guardian.json()).not.toHaveProperty('privateContent');
    expect(guardian.body).not.toContain(privateContent.note);
    expect(guardian.body).not.toContain(created.learnerToken);
  });

  test.each(['reduce', 'keep-cash'] as const)('after a decline the learner can choose %s', async (choice) => {
    const created = await createSession();
    const { id } = created.session;
    const requestId = await requestException(created);
    const declined = await act(id, created.guardianToken, {
      type: 'decide', expectedVersion: 1, requestId, decision: 'decline'
    });
    expect(declined.statusCode).toBe(200);
    expect(declined.json()).toMatchObject({ request: { status: 'declined' }, outcome: null });
    const blocked = await act(id, created.learnerToken, confirm(2, '5.00', requestId));
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json().code).toBe('EXCEPTION_REQUIRED');
    const result = await act(id, created.learnerToken, choice === 'reduce' ? confirm(2, '2.51') : { type: 'keep-cash', expectedVersion: 2 });
    expect(result.statusCode).toBe(200);
    expect(result.json()).toMatchObject({
      version: 3, request: { status: 'declined' },
      outcome: choice === 'reduce' ? { type: 'paper-buy', receipt: { amountUsd: '2.51', appliedExceptionId: null } } : { type: 'kept-cash' }
    });
  });

  test('capabilities are hashed, expire after 24 hours, and only authorize the matching session and role', async () => {
    const first = await createSession(), second = await createSession();
    const { id } = first.session;
    const [stored] = await pg.db.select().from(replaySessions).where(eq(replaySessions.id, id));
    expect(stored).toMatchObject({ version: 0, learnerTokenHash: hashToken(first.learnerToken), guardianTokenHash: hashToken(first.guardianToken) });
    expect(stored!.expiresAt.getTime() - stored!.createdAt.getTime()).toBe(24 * 60 * 60 * 1000);
    expect(first.learnerToken).not.toBe(first.guardianToken);
    expect(JSON.stringify(stored)).not.toContain(first.learnerToken);
    expect(JSON.stringify(stored)).not.toContain(first.guardianToken);
    const wrongRole = await act(id, first.guardianToken, { type: 'keep-cash', expectedVersion: 0 });
    expect(wrongRole.statusCode).toBe(403);
    expect(wrongRole.json().code).toBe('REPLAY_ROLE_REQUIRED');
    for (const response of await Promise.all([
      read(id), read(id, 'invalid-capability'), read(id, second.learnerToken), read(randomUUID(), first.learnerToken),
      act(id, second.guardianToken, { type: 'keep-cash', expectedVersion: 0 })
    ])) {
      expect(response.statusCode).toBe(404);
      expect(response.json().code).toBe('REPLAY_NOT_FOUND');
    }
    await pg.db.update(replaySessions).set({
      createdAt: new Date('2000-01-01T00:00:00Z'), expiresAt: new Date('2000-01-02T00:00:00Z')
    }).where(eq(replaySessions.id, id));
    for (const response of await Promise.all([
      read(id, first.learnerToken), act(id, first.learnerToken, { type: 'keep-cash', expectedVersion: 0 })
    ])) {
      expect(response.statusCode).toBe(404);
      expect(response.json().code).toBe('REPLAY_NOT_FOUND');
    }
    await createSession();
    expect(await pg.db.select().from(replaySessions).where(eq(replaySessions.id, id))).toHaveLength(0);
    expect((await read(second.session.id, second.learnerToken)).statusCode).toBe(200);
  });
});
