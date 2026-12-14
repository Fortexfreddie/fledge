import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import { AppModule } from '../src/app.module';
import { configureApp, createAdapter } from '../src/bootstrap';
import { AccountsService } from '../src/platform/accounts.service';
import { AppConfig, parseConfig } from '../src/platform/config';
import { Database } from '../src/platform/database';
import { accountCredentials, accounts, authSessions, learnerStates, passwordResets, rounds } from '../src/platform/schema';
import { PasswordHasher } from '../src/modules/auth/passwords';
import { RecoveryMailer } from '../src/modules/auth/recovery-mailer';
import { hashToken, newToken } from '../src/modules/auth/security';
import { Clock, TradingRuntime } from '../src/modules/trading/runtime';
import { FixtureClock, FixtureRuntime, trade } from './support/fixtures';
import { isolatedPostgres, type IsolatedPostgres } from './support/postgres';

const origin = 'https://fledge.example', password = 'FICTIONAL-only passphrase 123!', nextPassword = 'Another FICTIONAL passphrase 456!';
type InjectOptions = Exclude<Parameters<NestFastifyApplication['inject']>[0], string>;
function cookieOf(response: { headers: Record<string, unknown> }) {
  const raw = response.headers['set-cookie'];
  return String(Array.isArray(raw) ? raw[0] : raw).split(';', 1)[0]!;
}
function deferred() { let resolve!: () => void; const promise = new Promise<void>((done) => { resolve = done; }); return { promise, resolve }; }

describe('real PostgreSQL + Fastify + local passwords and cookie sessions', () => {
  let pg: IsolatedPostgres, app: NestFastifyApplication, gatedApp: NestFastifyApplication;
  let clock: FixtureClock, headers: { cookie: string; origin: string }, accountId: string, email: string, ip: string, nextIp = 1;
  const sendMail = jest.fn<Promise<void>, [{ text: string }]>();
  let transport: jest.SpyInstance;
  const inject = (options: InjectOptions, instance = app) => instance.inject({ remoteAddress: ip, ...options });
  const post = (url: string, payload: Record<string, unknown>, extra: Record<string, string> = {}) => inject({ method: 'POST', url, headers: { ...headers, ...extra }, payload });

  beforeAll(async () => {
    pg = await isolatedPostgres(); clock = new FixtureClock();
    transport = jest.spyOn(nodemailer, 'createTransport').mockReturnValue({ sendMail, close: jest.fn() } as never);
    const runtime = new FixtureRuntime(); runtime.setPrice('bitcoin', '5');
    async function application(useFixtureRuntime: boolean) {
      let builder = Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(AppConfig).useValue({ value: parseConfig({
          NODE_ENV: 'test', DATABASE_URL: pg.config.value.DATABASE_URL, ALLOWED_ORIGINS: origin,
          SMTP_URL: 'smtps://mail.example.invalid', SMTP_FROM: 'fledge@example.invalid', AUTH_RESET_URL: origin + '/reset'
        }) })
        .overrideProvider(Database).useValue({ requireDb: () => pg.db, ready: () => pg.database.ready() })
        .overrideProvider(Clock).useValue(clock);
      if (useFixtureRuntime) builder = builder.overrideProvider(TradingRuntime).useValue(runtime);
      // Neither password hashing, session verification, CSRF nor the guard is mocked.
      const module = await builder.compile();
      const result = module.createNestApplication<NestFastifyApplication>(createAdapter(), { logger: false });
      await configureApp(result); return result;
    }
    app = await application(true); gatedApp = await application(false);
  });
  afterAll(async () => {
    try { await app?.close(); await gatedApp?.close(); await pg?.close(); }
    finally { transport?.mockRestore(); }
  });
  beforeEach(async () => {
    clock.millis = Date.parse('2026-12-06T12:00:00Z'); ip = `192.0.2.${nextIp++}`;
    email = `fictional-${randomUUID()}@example.invalid`;
    sendMail.mockReset().mockResolvedValue(undefined);
    const response = await inject({ method: 'POST', url: '/auth/sign-up', headers: { origin }, payload: { email, password } });
    expect(response.statusCode).toBe(201); accountId = response.json().accountId;
    headers = { cookie: cookieOf(response), origin };
  });
  async function createRound() {
    const response = await post('/api/v1/rounds', { contractVersion: '1', startingCash: '100' }, { 'idempotency-key': randomUUID() });
    expect(response.statusCode).toBe(201); return response.json().result.round.roundId as string;
  }
  function deliveredToken() {
    const token = sendMail.mock.lastCall?.[0].text.match(/#token=([a-zA-Z0-9_-]{43})\s/)?.[1];
    if (!token) throw new Error('Expected a reset link in the test email');
    return token;
  }
  async function resetToken() {
    expect((await post('/auth/forgot-password', { email })).statusCode).toBe(202);
    return deliveredToken();
  }

  test('sign-up stores an Argon2id hash, opaque account/state, and only a hash of the HttpOnly cookie', async () => {
    const [credential] = await pg.db.select().from(accountCredentials).where(eq(accountCredentials.accountId, accountId));
    expect(credential).toMatchObject({ email, passwordHash: expect.stringMatching(/^\$argon2id\$/) });
    expect(credential!.passwordHash).not.toContain(password);
    const rawToken = headers.cookie.split('=')[1]!;
    const sessions = await pg.db.select().from(authSessions).where(eq(authSessions.accountId, accountId));
    expect(sessions).toHaveLength(1); expect(sessions[0]!.tokenHash).toBe(hashToken(rawToken));
    expect(JSON.stringify(sessions)).not.toContain(rawToken);
    expect(await pg.db.select().from(learnerStates).where(eq(learnerStates.accountId, accountId))).toHaveLength(1);
    const response = await inject({ url: '/auth/me', headers });
    expect(response.json()).toEqual({ contractVersion: '1', accountId, activeRoundId: null, role: 'teen' });
    expect(response.body).not.toMatch(/email|password|token|issuer|subject/);
  });
  test('only the current account can read its profile, change views or sign out from an owner-scoped tab', async () => {
    const profile = { accountId, email, hasParent: false, linkedLearners: 0, archivedLessons: 0,
      lastLinkEndedAt: null, openInvitations: 0, nextExpiry: null };
    for (const url of ['/auth/profile', '/api/v1/auth/profile']) {
      expect((await inject({ url })).statusCode).toBe(401);
      const result = await inject({ url, headers: { ...headers, 'x-practice-account': accountId } });
      expect(result.json()).toEqual(profile);
      expect(result.headers['cache-control']).toBe('no-store');
    }
    const stale = { ...headers, 'x-practice-account': randomUUID() };
    expect((await inject({ url: '/auth/profile', headers: stale })).statusCode).toBe(401);
    expect((await inject({ method: 'PATCH', url: '/auth/me', headers: stale, payload: { role: 'parent' } })).statusCode).toBe(401);
    const refused = await post('/api/v1/auth/sign-out', {}, stale);
    expect(refused.statusCode).toBe(401);
    expect(refused.headers['set-cookie']).toBeUndefined();
    expect((await inject({ url: '/auth/me', headers })).json()).toMatchObject({ accountId, role: 'teen' });
    expect((await post('/api/v1/auth/sign-out', {}, { 'x-practice-account': accountId })).statusCode).toBe(204);
    expect((await inject({ url: '/auth/profile', headers })).statusCode).toBe(401);
  });
  test('concurrent case-insensitive duplicate sign-ups create only one account and roll back the losing account', async () => {
    const before = (await pg.db.select().from(accounts)).length;
    const address = `parallel-${randomUUID()}@example.invalid`;
    const responses = await Promise.all([address, address.toUpperCase()].map((value) => post('/auth/sign-up', { email: value, password })));
    expect(responses.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    expect((await pg.db.select().from(accounts)).length).toBe(before + 1);
    expect(await pg.db.select().from(accountCredentials).where(eq(accountCredentials.email, address))).toHaveLength(1);
    expect(responses.find((r) => r.statusCode === 409)!.body).not.toContain(address);
  });
  test.each(['sign-up', 'sign-in'] as const)('%s rolls back on an account-state read failure and can be retried', async (operation) => {
    const activeRoundId = await createRound();
    const original = { contractVersion: '1', accountId, activeRoundId, role: 'teen' };
    const credentials = { email: operation === 'sign-up' ? `retry-${randomUUID()}@example.invalid` : email, password };
    const counts = () => Promise.all([
      pg.db.$count(accounts), pg.db.$count(accountCredentials), pg.db.$count(learnerStates), pg.db.$count(authSessions)
    ]);
    const before = await counts();
    const projection = jest.spyOn(app.get(AccountsService), 'ownState').mockRejectedValueOnce(new Error('Injected state read failure'));
    try {
      const failed = await post(`/auth/${operation}`, credentials);
      expect(failed.statusCode).toBe(500);
      expect(failed.headers['set-cookie']).toBeUndefined();
      expect(projection).toHaveBeenCalledTimes(1);
    } finally { projection.mockRestore(); }
    expect(await counts()).toEqual(before);
    const retained = await inject({ url: '/auth/me', headers });
    expect(retained.statusCode).toBe(200);
    expect(retained.json()).toEqual(original);

    const retried = await post(`/auth/${operation}`, credentials);
    expect(retried.statusCode).toBe(operation === 'sign-up' ? 201 : 200);
    if (operation === 'sign-up') {
      expect(retried.json()).toEqual({ contractVersion: '1', accountId: expect.any(String), activeRoundId: null, role: 'teen' });
      expect(retried.json().accountId).not.toBe(accountId);
    } else {
      expect(retried.json()).toEqual(original);
    }
    const restored = await inject({ url: '/auth/me', headers: { cookie: cookieOf(retried) } });
    expect(restored.statusCode).toBe(200);
    expect(restored.json()).toEqual(retried.json());
    expect((await inject({ url: '/auth/me', headers })).statusCode).toBe(401);
  });
  test('sign-in normalizes email, rotates the presented session and never returns a token in JSON', async () => {
    const oldCookie = headers.cookie;
    const response = await post('/api/v1/auth/sign-in', { email: ` ${email.toUpperCase()} `, password });
    expect(response.statusCode).toBe(200); expect(cookieOf(response)).not.toBe(oldCookie);
    expect(String(response.headers['set-cookie'])).toMatch(/HttpOnly/);
    expect(String(response.headers['set-cookie'])).toMatch(/SameSite=Lax/);
    expect(response.json()).toEqual({ contractVersion: '1', accountId, activeRoundId: null, role: 'teen' });
    expect((await inject({ url: '/auth/me', headers: { cookie: oldCookie } })).statusCode).toBe(401);
    expect((await inject({ url: '/auth/me', headers: { cookie: cookieOf(response) } }, gatedApp)).statusCode).toBe(200);
  });
  test('wrong passwords and unknown emails have the same generic sign-in result', async () => {
    const wrong = await post('/auth/sign-in', { email, password: 'a wrong password' });
    const unknown = await post('/auth/sign-in', { email: `missing-${randomUUID()}@example.invalid`, password });
    expect(wrong.statusCode).toBe(401); expect(unknown.statusCode).toBe(401);
    expect(wrong.json()).toMatchObject({ code: 'INVALID_CREDENTIALS', message: unknown.json().message });
    expect(wrong.headers['set-cookie']).toBeUndefined(); expect(unknown.headers['set-cookie']).toBeUndefined();
    expect(wrong.body).not.toContain(email);
  });
  test('sign-out revokes immediately across API instances, clears the cookie and is idempotent', async () => {
    const response = await post('/auth/sign-out', {});
    expect(response.statusCode).toBe(204); expect(String(response.headers['set-cookie'])).toContain('Max-Age=0');
    expect((await inject({ url: '/auth/me', headers }, gatedApp)).statusCode).toBe(401);
    expect((await post('/auth/sign-out', {})).statusCode).toBe(204);
    expect(await pg.db.select().from(authSessions).where(eq(authSessions.accountId, accountId))).toHaveLength(0);
  });
  test('expired sessions fail closed, including at the exact expiry instant', async () => {
    clock.millis += 604800000;
    expect((await inject({ url: '/auth/me', headers })).statusCode).toBe(401);
  });
  test('CSRF protection covers authentication and protected mutations, including requests without Origin', async () => {
    expect((await inject({ method: 'POST', url: '/auth/sign-in', payload: { email, password } })).statusCode).toBe(403);
    expect((await inject({ method: 'POST', url: '/auth/sign-out', headers: { cookie: headers.cookie }, payload: {} })).statusCode).toBe(403);
    expect((await post('/auth/sign-out', {}, { origin: 'https://attacker.example' })).statusCode).toBe(403);
    expect((await post('/auth/sign-out', {}, { 'sec-fetch-site': 'cross-site' })).statusCode).toBe(403);
    expect((await inject({ method: 'POST', url: '/auth/sign-out', headers: { ...headers, 'content-type': 'text/plain' }, payload: '{}' })).statusCode).toBe(415);
    expect((await inject({ method: 'POST', url: '/api/v1/rounds', headers: { cookie: headers.cookie }, payload: { contractVersion: '1', startingCash: '100' } })).statusCode).toBe(403);
    expect((await inject({ url: '/auth/me', headers })).statusCode).toBe(200);
  });
  test('bearer/query/duplicate/malformed cookies and arbitrary account/role headers cannot grant access', async () => {
    const token = headers.cookie.split('=')[1]!;
    for (const candidate of [
      { url: '/auth/me', headers: { authorization: `Bearer ${token}`, 'x-actor-id': accountId, 'x-role': 'guardian' } },
      { url: `/auth/me?token=${token}`, headers: {} },
      { url: '/auth/me', headers: { cookie: `${headers.cookie}; ${headers.cookie}` } },
      { url: '/auth/me', headers: { cookie: 'fledge_session=malformed' } },
      { url: '/auth/me', headers: { cookie: `fledge_session=${newToken()}` } }
    ]) expect((await inject(candidate)).statusCode).toBe(401);
  });
  test('strict auth bodies reject weak or oversized passwords and unsupported roles', async () => {
    for (const payload of [
      { email, password: 'short' }, { email, password: 'x'.repeat(129) },
      { email, password, role: 'guardian' }, { email: 'not-an-email', password }
    ]) expect((await post('/auth/sign-up', payload)).statusCode).toBe(400);
    expect((await post('/auth/sign-out', { accountId })).statusCode).toBe(400);
  });
  test('cookie identity restores persisted trading facts through a second API instance', async () => {
    const roundId = await createRound();
    const preview = await post(`/api/v1/rounds/${roundId}/trade-previews`, trade('buy', '10'));
    expect(preview.statusCode).toBe(201);
    const confirmed = await post(`/api/v1/trade-previews/${preview.json().previewId}/confirm`, { contractVersion: '1' }, { 'idempotency-key': randomUUID() });
    expect(confirmed.statusCode).toBe(201); expect(confirmed.json()).toMatchObject({ units: '2', resultingCash: '90' });
    const restored = await inject({ url: '/api/v1/auth/me', headers }, gatedApp);
    expect(restored.json()).toMatchObject({ accountId, activeRoundId: roundId });
    const history = await inject({ url: `/api/v1/rounds/${roundId}/history`, headers }, gatedApp);
    expect(history.statusCode).toBe(200); expect(history.json().receipts).toEqual([confirmed.json()]);
    expect(history.body).not.toMatch(/FICTIONAL private|privateContent|"reason"|"note"/);
  });
  test('valid sessions do not unlock unapproved market/numeric/freshness policies', async () => {
    const response = await inject({ method: 'POST', url: '/api/v1/rounds', headers: { ...headers, 'idempotency-key': randomUUID() }, payload: { contractVersion: '1', startingCash: '100' } }, gatedApp);
    expect(response.statusCode).toBe(503); expect(response.json().code).toBe('LIVE_TRADING_DISABLED');
    expect(await pg.db.select().from(rounds).where(eq(rounds.ownerId, accountId))).toHaveLength(0);
    expect((await inject({ url: '/health/ready' }, gatedApp)).json()).toMatchObject({ verifiedIdentity: 'postgresql-cookie-sessions', liveReferenceFills: 'disabled' });
  });
  test('a different account cannot read or mutate another owner even with spoofed role/owner headers', async () => {
    const roundId = await createRound();
    const other = await post('/auth/sign-up', { email: `other-${randomUUID()}@example.invalid`, password });
    const spoofed = { cookie: cookieOf(other), origin, 'x-actor-id': accountId, 'x-role': 'guardian' };
    expect((await inject({ url: `/api/v1/rounds/${roundId}`, headers: spoofed })).statusCode).toBe(404);
    expect((await inject({ url: `/api/v1/rounds/${roundId}/observations`, headers: spoofed })).statusCode).toBe(404);
    expect((await inject({ method: 'POST', url: `/api/v1/rounds/${roundId}/pause`, headers: { ...spoofed, 'idempotency-key': randomUUID() }, payload: { contractVersion: '1', expectedStateVersion: 0, confirmed: true } })).statusCode).toBe(404);
  });
  test('forgot-password returns the same generic response and stores no raw recovery token', async () => {
    const known = await post('/auth/forgot-password', { email });
    const unknown = await post('/auth/forgot-password', { email: `missing-${randomUUID()}@example.invalid` });
    expect(known.statusCode).toBe(202); expect(unknown.statusCode).toBe(202); expect(known.json()).toEqual(unknown.json());
    expect(sendMail).toHaveBeenCalledTimes(1);
    const token = deliveredToken();
    const resets = await pg.db.select().from(passwordResets).where(eq(passwordResets.accountId, accountId));
    expect(resets).toHaveLength(1); expect(resets[0]!.tokenHash).toBe(hashToken(token));
    expect(known.body).not.toContain(token); expect(JSON.stringify(resets)).not.toContain(token);
  });
  test('a full recovery queue preserves the previously delivered link and returns the same error for unknown accounts', async () => {
    const original = await resetToken();
    const issue = deferred(), mailer = app.get(RecoveryMailer);
    const held = Array.from({ length: 20 }, () => mailer.enqueue(email, async () => { await issue.promise; return undefined; }));
    try {
      const known = await post('/auth/forgot-password', { email });
      const unknown = await post('/auth/forgot-password', { email: `missing-${randomUUID()}@example.invalid` });
      expect(known.statusCode).toBe(503); expect(unknown.statusCode).toBe(503);
      expect(known.json()).toMatchObject({ code: 'AUTH_RECOVERY_UNAVAILABLE', message: unknown.json().message });
      expect(sendMail).toHaveBeenCalledTimes(1);
      expect((await post('/auth/reset-password', { token: original, password: nextPassword })).statusCode).toBe(204);
    } finally {
      issue.resolve();
      await Promise.all(held);
    }
  });
  test('new recovery requests invalidate prior links without changing the password or active sessions', async () => {
    const first = await resetToken(), second = await resetToken();
    expect(first).not.toBe(second);
    expect((await post('/auth/reset-password', { token: first, password: nextPassword })).statusCode).toBe(400);
    expect((await inject({ url: '/auth/me', headers })).statusCode).toBe(200);
    expect((await post('/auth/reset-password', { token: second, password: nextPassword })).statusCode).toBe(204);
  });
  test('a single-use password reset revokes all sessions, preserves account facts and requires a fresh sign-in', async () => {
    const secondLogin = await inject({ method: 'POST', url: '/auth/sign-in', headers: { origin }, payload: { email, password } });
    const otherCookie = cookieOf(secondLogin), token = await resetToken();
    const response = await post('/auth/reset-password', { token, password: nextPassword });
    expect(response.statusCode).toBe(204);
    for (const cookie of [headers.cookie, otherCookie]) expect((await inject({ url: '/auth/me', headers: { cookie } }, gatedApp)).statusCode).toBe(401);
    expect((await post('/auth/reset-password', { token, password: nextPassword })).statusCode).toBe(400);
    expect((await post('/auth/sign-in', { email, password })).statusCode).toBe(401);
    const signedIn = await post('/auth/sign-in', { email, password: nextPassword });
    expect(signedIn.statusCode).toBe(200); expect(signedIn.json().accountId).toBe(accountId);
    expect(await pg.db.select().from(passwordResets).where(eq(passwordResets.accountId, accountId))).toHaveLength(0);
  });
  test('concurrent reset attempts consume a link exactly once', async () => {
    const token = await resetToken();
    const responses = await Promise.all([1, 2].map(() => post('/auth/reset-password', { token, password: nextPassword })));
    expect(responses.map((r) => r.statusCode).sort()).toEqual([204, 400]);
  });
  test('a recovery token expires exactly at its deadline', async () => {
    const token = await resetToken(); clock.millis += 1800000;
    expect((await post('/auth/reset-password', { token, password: nextPassword })).statusCode).toBe(400);
  });
  test('reset expiry is rechecked after waiting for the account lock', async () => {
    const token = await resetToken(), hashed = deferred(), blocker = await pg.database.pool!.connect();
    const hasher = app.get(PasswordHasher), original = hasher.hash.bind(hasher);
    const spy = jest.spyOn(hasher, 'hash').mockImplementationOnce(async (value) => { const result = await original(value); hashed.resolve(); return result; });
    try {
      await blocker.query('begin'); await blocker.query('select account_id from account_credentials where account_id=$1 for update', [accountId]);
      const resetting = post('/auth/reset-password', { token, password: nextPassword }).then((response) => response);
      await hashed.promise; clock.millis += 1800000; await blocker.query('commit');
      expect((await resetting).statusCode).toBe(400);
    } finally { await blocker.query('rollback'); blocker.release(); spy.mockRestore(); }
  });
  test('a sign-in verified before a concurrent reset cannot resurrect an old-password session', async () => {
    const token = await resetToken(), verified = deferred(), release = deferred();
    const hasher = app.get(PasswordHasher), original = hasher.verify.bind(hasher);
    const spy = jest.spyOn(hasher, 'verify').mockImplementationOnce(async (value, encoded) => { const valid = await original(value, encoded); verified.resolve(); await release.promise; return valid; });
    try {
      const signingIn = post('/auth/sign-in', { email, password }).then((response) => response);
      await verified.promise;
      expect((await post('/auth/reset-password', { token, password: nextPassword })).statusCode).toBe(204);
      release.resolve(); expect((await signingIn).statusCode).toBe(401);
      expect(await pg.db.select().from(authSessions).where(eq(authSessions.accountId, accountId))).toHaveLength(0);
    } finally { release.resolve(); spy.mockRestore(); }
  });
  test('auth limits persist across instances and cannot be bypassed by changing IP', async () => {
    for (let attempt = 0; attempt < 10; attempt++) {
      const response = await inject({ method: 'POST', url: '/auth/sign-in', remoteAddress: `198.51.100.${attempt + 1}`, headers: { origin }, payload: { email, password: 'wrong' } }, attempt % 2 ? app : gatedApp);
      expect(response.statusCode).toBe(401);
    }
    const limited = await inject({ method: 'POST', url: '/auth/sign-in', remoteAddress: '198.51.100.99', headers: { origin }, payload: { email, password } }, gatedApp);
    expect(limited.statusCode).toBe(429);
    clock.millis += 900000;
    expect((await post('/auth/sign-in', { email, password })).statusCode).toBe(200);
  });
  test('HTTP lifecycle commands remain versioned, idempotent and owner-readable without live prices', async () => {
    const roundId = await createRound(), command = { contractVersion: '1', expectedStateVersion: 0, confirmed: true }, key = randomUUID();
    const paused = await post(`/api/v1/rounds/${roundId}/pause`, command, { 'idempotency-key': key });
    expect(paused.statusCode).toBe(201);
    expect((await post(`/api/v1/rounds/${roundId}/pause`, command, { 'idempotency-key': key })).json()).toEqual(paused.json());
    const archived = await inject({ method: 'POST', url: `/api/v1/rounds/${roundId}/archive`, headers: { ...headers, 'idempotency-key': randomUUID() }, payload: { ...command, expectedStateVersion: 1 } }, gatedApp);
    expect(archived.statusCode).toBe(201);
    expect((await inject({ url: '/auth/me', headers })).json().activeRoundId).toBeNull();
  });
});
