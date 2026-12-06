import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { and, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { configureApp, createAdapter } from '../src/bootstrap';
import { AppConfig } from '../src/platform/config';
import { Database } from '../src/platform/database';
import { accounts, learnerStates, rounds } from '../src/platform/schema';
import { SupabaseJwksTransport } from '../src/platform/supabase-jwt';
import { Clock, TradingRuntime } from '../src/modules/trading/runtime';
import { FixtureRuntime, trade } from './support/fixtures';
import { fictionalSupabase } from './support/supabase';
import { isolatedPostgres, type IsolatedPostgres } from './support/postgres';

describe('real PostgreSQL + Fastify + actual Supabase JWT verifier (fictional signing keys)', () => {
  let pg: IsolatedPostgres, fixture: Awaited<ReturnType<typeof fictionalSupabase>>;
  let app: NestFastifyApplication, gatedApp: NestFastifyApplication;
  let headers: { authorization: string }, accountId: string;
  beforeAll(async () => {
    pg = await isolatedPostgres(); fixture = await fictionalSupabase();
    const runtime = new FixtureRuntime(); runtime.setPrice('bitcoin', '5');
    async function application(useFixtureRuntime: boolean) {
      let builder = Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(AppConfig).useValue({ value: { ...fixture.config.value, DATABASE_URL: pg.config.value.DATABASE_URL } })
        .overrideProvider(Database).useValue({ requireDb: () => pg.db, ready: () => pg.database.ready() })
        .overrideProvider(SupabaseJwksTransport).useValue(fixture.transport)
        .overrideProvider(Clock).useValue(fixture.clock);
      if (useFixtureRuntime) builder = builder.overrideProvider(TradingRuntime).useValue(runtime);
      // IdentityVerifier is deliberately NOT overridden. Only public-key HTTP
      // transport is mocked; signatures, claims, guard and account mapping run.
      const module = await builder.compile();
      const result = module.createNestApplication<NestFastifyApplication>(createAdapter(), { logger: false });
      await configureApp(result); return result;
    }
    app = await application(true); gatedApp = await application(false);
  });
  afterAll(async () => { await app?.close(); await gatedApp?.close(); await pg?.close(); });
  beforeEach(async () => {
    headers = { authorization: `Bearer ${await fixture.token({ sub: randomUUID() })}` };
    const response = await app.inject({ url: '/api/v1/auth/me', headers });
    expect(response.statusCode).toBe(200); accountId = response.json().accountId;
  });
  async function createRound() {
    const response = await app.inject({ method: 'POST', url: '/api/v1/rounds', headers: { ...headers, 'idempotency-key': randomUUID() }, payload: { contractVersion: '1', startingCash: '100' } });
    expect(response.statusCode).toBe(201);
    return response.json().result.round.roundId as string;
  }
  test('concurrent first sign-ins create one minimal account/state mapping, not duplicate profiles', async () => {
    const subject = randomUUID(), token = await fixture.token({ sub: subject, email: 'private-fictional@example.invalid' });
    const responses = await Promise.all(Array.from({ length: 6 }, () => app.inject({ url: '/api/v1/auth/me', headers: { authorization: `Bearer ${token}` } })));
    expect(responses.every((r) => r.statusCode === 200)).toBe(true);
    expect(new Set(responses.map((r) => r.json().accountId)).size).toBe(1);
    const matches = await pg.db.select().from(accounts).where(and(eq(accounts.issuer, `${fixture.project}/auth/v1`), eq(accounts.subject, subject)));
    expect(matches).toHaveLength(1);
    expect(Object.keys(matches[0]!).sort()).toEqual(['createdAt', 'id', 'issuer', 'subject']);
    expect(await pg.db.select().from(learnerStates).where(eq(learnerStates.accountId, matches[0]!.id))).toHaveLength(1);
    for (const response of responses) expect(response.body).not.toMatch(/email|subject|session_id|role|private-fictional/);
  });
  test('verified bearer requests create/preview/confirm and restore the same facts through another API instance', async () => {
    const roundId = await createRound();
    const p = await app.inject({ method: 'POST', url: `/api/v1/rounds/${roundId}/trade-previews`, headers, payload: trade('buy', '10') });
    expect(p.statusCode).toBe(201);
    const confirmed = await app.inject({ method: 'POST', url: `/api/v1/trade-previews/${p.json().previewId}/confirm`, headers: { ...headers, 'idempotency-key': randomUUID() }, payload: { contractVersion: '1' } });
    expect(confirmed.statusCode).toBe(201); expect(confirmed.json()).toMatchObject({ units: '2', resultingCash: '90' });
    const restored = await gatedApp.inject({ url: '/api/v1/auth/me', headers });
    expect(restored.json()).toMatchObject({ accountId, activeRoundId: roundId });
    const history = await gatedApp.inject({ url: `/api/v1/rounds/${roundId}/history`, headers });
    expect(history.statusCode).toBe(200); expect(history.json().receipts).toHaveLength(1);
    expect(history.json().receipts[0]).toEqual(confirmed.json());
    expect(history.body).not.toMatch(/FICTIONAL private|privateContent|"reason"|"note"/);
    expect(confirmed.headers['set-cookie']).toBeUndefined();
  });
  test('a configured verifier/real signature does not unlock unapproved numeric/freshness/source policies', async () => {
    const response = await gatedApp.inject({ method: 'POST', url: '/api/v1/rounds', headers: { ...headers, 'idempotency-key': randomUUID() }, payload: { contractVersion: '1', startingCash: '100' } });
    expect(response.statusCode).toBe(503); expect(response.json().code).toBe('LIVE_TRADING_DISABLED');
    expect(await pg.db.select().from(rounds).where(eq(rounds.ownerId, accountId))).toHaveLength(0);
    const ready = await gatedApp.inject('/health/ready');
    expect(ready.json()).toMatchObject({ verifiedIdentity: 'supabase-jwks-configured-not-validated', liveReferenceFills: 'disabled' });
  });
  test('headers/body roles and owner IDs cannot impersonate a different signed-in learner', async () => {
    const roundId = await createRound(), strangerToken = await fixture.token({ sub: randomUUID(), user_metadata: { role: 'guardian' } });
    const spoofedHeaders = { authorization: `Bearer ${strangerToken}`, 'x-actor-id': accountId, 'x-role': 'guardian' };
    expect((await app.inject({ url: `/api/v1/rounds/${roundId}`, headers: spoofedHeaders })).statusCode).toBe(404);
    expect((await app.inject({ url: `/api/v1/rounds/${roundId}/observations`, headers: spoofedHeaders })).statusCode).toBe(404);
    const denied = await app.inject({ method: 'POST', url: `/api/v1/rounds/${roundId}/pause`, headers: { ...spoofedHeaders, 'idempotency-key': randomUUID() }, payload: { contractVersion: '1', expectedStateVersion: 0, confirmed: true } });
    expect(denied.statusCode).toBe(404);
    const extraOwner = await app.inject({ method: 'POST', url: '/api/v1/rounds', headers: { ...spoofedHeaders, 'idempotency-key': randomUUID() }, payload: { contractVersion: '1', startingCash: '100', ownerId: accountId } });
    expect(extraOwner.statusCode).toBe(400);
  });
  test('cookies/query tokens/basic/duplicate authorization are not accepted as bearer sessions', async () => {
    const cookie = await app.inject({ url: '/api/v1/auth/me', headers: { cookie: `access_token=${headers.authorization.slice(7)}` } });
    expect(cookie.statusCode).toBe(401);
    expect((await app.inject({ url: '/api/v1/auth/me?access_token=not-a-token' })).statusCode).toBe(401);
    expect((await app.inject({ url: '/api/v1/auth/me', headers: { authorization: 'Basic unsupported' } })).statusCode).toBe(401);
    const duplicate = await app.inject({ url: '/api/v1/auth/me', headers: { authorization: `${headers.authorization}, ${headers.authorization}` } });
    expect(duplicate.statusCode).toBe(401);
  });
  test('rejected tokens cause no account writes or false signed-in result', async () => {
    const subject = randomUUID(), token = await fixture.token({ sub: subject, iss: 'https://another.example/auth/v1' });
    const response = await app.inject({ url: '/api/v1/auth/me', headers: { authorization: `Bearer ${token}` } });
    expect(response.statusCode).toBe(401); expect(response.json().code).toBe('INVALID_AUTH_TOKEN');
    expect(await pg.db.select().from(accounts).where(eq(accounts.subject, subject))).toHaveLength(0);
    expect(response.body).not.toContain(token);
  });
  test('HTTP lifecycle commands are versioned/idempotent and archives remain owner-readable without live prices', async () => {
    const roundId = await createRound(), command = { contractVersion: '1', expectedStateVersion: 0, confirmed: true }, key = randomUUID();
    const request = { method: 'POST' as const, url: `/api/v1/rounds/${roundId}/pause`, headers: { ...headers, 'idempotency-key': key }, payload: command };
    const paused = await app.inject(request), retry = await app.inject(request);
    expect(paused.statusCode).toBe(201); expect(retry.json()).toEqual(paused.json());
    expect(paused.json()).toMatchObject({ result: { round: { paused: true, stateVersion: 1 } } });
    const archived = await gatedApp.inject({ method: 'POST', url: `/api/v1/rounds/${roundId}/archive`, headers: { ...headers, 'idempotency-key': randomUUID() }, payload: { ...command, expectedStateVersion: 1 } });
    expect(archived.statusCode).toBe(201);
    const financial = await gatedApp.inject({ url: `/api/v1/rounds/${roundId}/portfolio`, headers });
    expect(financial.statusCode).toBe(200); expect(financial.json()).toMatchObject({ status: 'archived', cash: '100', valuation: { status: 'archived', totalValue: null } });
    expect((await gatedApp.inject({ url: '/api/v1/auth/me', headers })).json().activeRoundId).toBeNull();
  });
});
