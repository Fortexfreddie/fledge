import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { EventEmitter, once } from 'node:events';
import { Test } from '@nestjs/testing';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import nodemailer, { type SendMailOptions, type Transport } from 'nodemailer';
import type { AccountState } from '@fledge/contracts';
import { AppModule } from '../src/app.module';
import { configureApp, createAdapter } from '../src/bootstrap';
import type { ReplayBuyQuote } from '../src/modules/replay/lesson-math';
import type { ReplayRole, ReplayState } from '../src/modules/replay/replay-workflow';
import { AppConfig, parseConfig } from '../src/platform/config';
import { isolatedPostgres, type IsolatedPostgres } from './support/postgres';
import { client, json, origin } from './support/http-client';

const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
type ReplayView = Pick<ReplayState, 'request' | 'outcome'> & {
  id: string; version: number; role: ReplayRole; decisionDate: string; privateContent?: ReplayState['privateContent'];
};

async function checkError(response: Response, status: number, code: string) {
  const requestId = response.headers.get('x-request-id');
  expect(requestId).toMatch(uuid);
  expect(await json(response, status)).toEqual({ code, message: expect.any(String), requestId });
}

function checkCookie(response: Response) {
  const cookies = response.headers.getSetCookie();
  expect(cookies).toHaveLength(1);
  const cookie = cookies[0]!;
  expect(cookie).toMatch(/^fledge_session=[A-Za-z0-9_-]{43};/);
  expect(cookie).toMatch(/; HttpOnly\b/i);
  expect(cookie).toMatch(/; SameSite=Lax\b/i);
  return cookie.slice(0, cookie.indexOf(';'));
}

describe('teen and parent sign-up, account sessions and replay roles over loopback HTTP', () => {
  let pg: IsolatedPostgres, app: NestFastifyApplication, api: string;
  const outbox: SendMailOptions[] = [];
  const mailEvents = new EventEmitter();
  let transportFactory: jest.SpyInstance;
  beforeAll(async () => {
    pg = await isolatedPostgres();
    const inMemoryMail: Transport<void> = {
      name: 'test-outbox', version: '1',
      send(mail, done) {
        outbox.push(mail.data);
        mailEvents.emit('delivered');
        done(null, undefined);
      }
    };
    const createTransport = nodemailer.createTransport;
    transportFactory = jest.spyOn(nodemailer, 'createTransport').mockImplementation(() => createTransport(inMemoryMail));
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AppConfig).useValue({ value: parseConfig({
        NODE_ENV: 'test', DATABASE_URL: pg.config.value.DATABASE_URL, ALLOWED_ORIGINS: origin,
        SMTP_URL: 'smtps://mail.example.invalid', SMTP_FROM: 'fledge@example.invalid', AUTH_RESET_URL: origin + '/reset'
      }) }).compile();
    app = module.createNestApplication<NestFastifyApplication>(createAdapter(), { logger: false });
    await configureApp(app);
    await app.listen(0, '127.0.0.1');
    api = await app.getUrl();
  });
  afterAll(async () => {
    try { await app?.close(); } // RecoveryMailer closes and drains the in-memory transport.
    finally {
      transportFactory?.mockRestore();
      await pg?.close();
    }
  });

  async function register(persona: 'teen' | 'parent') {
    const send = client(api);
    const credentials = { email: `${persona}-${randomUUID()}@example.invalid`, password: `Fictional ${persona} password 27!` };
    const response = await send('/api/v1/auth/sign-up', { ...credentials, role: persona });
    const issuedCookie = checkCookie(response);
    const account = await json<AccountState>(response, 201);
    expect(account).toEqual({ contractVersion: '1', accountId: expect.stringMatching(uuid), activeRoundId: null, role: persona });
    return { send, credentials, account, issuedCookie };
  }

  test('both clients independently restore, sign out and sign back in with their own account', async () => {
    const [teen, parent] = await Promise.all([register('teen'), register('parent')]);
    expect(teen.account.accountId).not.toBe(parent.account.accountId);
    expect(teen.issuedCookie).not.toBe(parent.issuedCookie);
    expect(await json(await teen.send('/auth/me'))).toEqual(teen.account);
    expect(await json(await parent.send('/api/v1/auth/me'))).toEqual(parent.account);

    const anonymous = client(api);
    await checkError(await anonymous('/auth/sign-up', { ...teen.credentials, role: 'guardian' }), 400, 'VALIDATION_ERROR');
    await checkError(await anonymous('/auth/sign-up', teen.credentials), 409, 'ACCOUNT_UNAVAILABLE');
    await checkError(await anonymous('/auth/sign-in', { ...teen.credentials, password: parent.credentials.password }), 401, 'INVALID_CREDENTIALS');
    await checkError(await anonymous('/auth/me'), 401, 'AUTH_REQUIRED');

    for (const [person, other] of [[teen, parent], [parent, teen]] as const) {
      const logout = await person.send('/auth/sign-out', {});
      expect(logout.status).toBe(204);
      expect(await logout.text()).toBe('');
      expect(logout.headers.getSetCookie()[0]).toMatch(/^fledge_session=;/);
      await checkError(await person.send('/auth/me'), 401, 'AUTH_REQUIRED');
      const revoked = await fetch(new URL('/auth/me', api), { headers: { cookie: person.issuedCookie } });
      await checkError(revoked, 401, 'AUTH_REQUIRED');
      expect(await json(await other.send('/auth/me'))).toEqual(other.account);
      const login = await person.send('/api/v1/auth/sign-in', person.credentials);
      expect(checkCookie(login)).not.toBe(person.issuedCookie);
      expect(await json(login)).toEqual(person.account);
      expect(await json(await person.send('/auth/me'))).toEqual(person.account);
    }
  });

  test('sign-up, sign-in and recovery reject invalid browser request envelopes', async () => {
    const signIn = new URL('/auth/sign-in', api);
    const missingOrigin = await fetch(signIn, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    await checkError(missingOrigin, 403, 'CSRF_REJECTED');
    const wrongType = await fetch(new URL('/auth/forgot-password', api), {
      method: 'POST', headers: { origin, 'content-type': 'text/plain' }, body: '{}'
    });
    await checkError(wrongType, 415, 'UNSUPPORTED_MEDIA_TYPE');
    await checkError(await client(api)('/auth/sign-up', { email: 'not-an-email', password: 'short' }), 400, 'VALIDATION_ERROR');
  });

  test('a reset link changes only the requesting account, revokes its session and works exactly once', async () => {
    const [teen, parent] = await Promise.all([register('teen'), register('parent')]);
    const recovery = client(api);
    const unknown = await json(await recovery('/api/v1/auth/forgot-password', { email: `unknown-${randomUUID()}@example.invalid` }), 202);
    const delivered = once(mailEvents, 'delivered', { signal: AbortSignal.timeout(5000) });
    const [found] = await Promise.all([recovery('/auth/forgot-password', { email: teen.credentials.email }), delivered]);
    expect(await json(found, 202)).toEqual(unknown);
    expect(unknown).toEqual({ message: 'If an account exists, a password reset email will be sent.' });
    expect(outbox.map((mail) => mail.to)).toEqual([teen.credentials.email]);
    const text = outbox[0]!.text;
    if (typeof text !== 'string') throw new Error('Expected a plaintext reset link.');
    const link = new URL(text.match(/http\S+/)?.[0] ?? '');
    expect(link.origin + link.pathname).toBe(origin + '/reset');
    const token = new URLSearchParams(link.hash.slice(1)).get('token');
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const password = 'Fictional replacement learner password 28!';
    await checkError(await recovery('/auth/reset-password', { token: 'A'.repeat(43), password }), 400, 'INVALID_RESET_TOKEN');
    const reset = await recovery('/api/v1/auth/reset-password', { token, password });
    expect(reset.status).toBe(204);
    expect(await reset.text()).toBe('');
    expect(reset.headers.getSetCookie()[0]).toMatch(/^fledge_session=;/);
    await checkError(await recovery('/auth/reset-password', { token, password }), 400, 'INVALID_RESET_TOKEN');
    await checkError(await teen.send('/auth/me'), 401, 'AUTH_REQUIRED');
    await checkError(await teen.send('/auth/sign-in', teen.credentials), 401, 'INVALID_CREDENTIALS');
    expect(await json(await parent.send('/auth/me'))).toEqual(parent.account);
    const restored = await teen.send('/auth/sign-in', { email: teen.credentials.email, password });
    checkCookie(restored);
    expect(await json(restored)).toEqual(teen.account);
    expect(await json(await teen.send('/auth/me'))).toEqual(teen.account);
  });

  test('signed-in clients explicitly take separate replay roles, review the request and confirm a private learner decision', async () => {
    const [teen, parent] = await Promise.all([register('teen'), register('parent')]);
    const created = await json<{ session: ReplayView; learnerToken: string; guardianToken: string }>(
      await teen.send('/api/v1/replay/sessions', {}), 201
    );
    const path = `/api/v1/replay/sessions/${created.session.id}`;
    await checkError(await teen.send(path), 404, 'REPLAY_NOT_FOUND');
    await checkError(await parent.send(path), 404, 'REPLAY_NOT_FOUND');

    // The presenter explicitly distributes one capability to each participant.
    const learner = (body?: object) => teen.send(body ? `${path}/actions` : path, body, created.learnerToken);
    const guardian = (body?: object) => parent.send(body ? `${path}/actions` : path, body, created.guardianToken);
    const quote = await json<ReplayBuyQuote>(
      await teen.send(`/api/v1/replay/preview?date=${created.session.decisionDate}&amountUsd=5.00`)
    );
    expect(quote).toMatchObject({ allowed: false, reason: 'MAX_ALLOCATION' });
    const sharedMessage = 'Could we review this practice purchase?';
    const pending = await json<ReplayView>(await learner({ type: 'request-exception', expectedVersion: 0, amountUsd: quote.amountUsd, sharedMessage }));
    expect(pending).toMatchObject({ role: 'learner', version: 1, request: { id: expect.stringMatching(uuid), status: 'pending' }, outcome: null });
    const presented = await json<ReplayView>(await guardian());
    expect(presented).toMatchObject({ role: 'guardian', request: { id: pending.request!.id, sharedMessage } });
    expect(presented).not.toHaveProperty('privateContent');
    const decision = { type: 'decide', expectedVersion: presented.version, requestId: pending.request!.id, decision: 'decline' };
    await checkError(await learner(decision), 403, 'REPLAY_ROLE_REQUIRED');
    const declined = await json<ReplayView>(await guardian(decision));
    expect(declined).toMatchObject({ version: 2, request: { status: 'declined' }, outcome: null });
    const revised = await json<ReplayView>(await learner({
      type: 'request-exception', expectedVersion: declined.version, amountUsd: '3.00', sharedMessage: 'What about three dollars?'
    }));
    const revisedId = revised.request!.id;
    expect(revisedId).not.toBe(pending.request!.id);
    const approved = await json<ReplayView>(await guardian({ type: 'decide', expectedVersion: revised.version, requestId: revisedId, decision: 'approve' }));
    expect(approved).toMatchObject({ role: 'guardian', version: 4, request: { status: 'approved', maximumAmountUsd: '3.00' }, outcome: null });

    const revisedQuote = await json<ReplayBuyQuote>(await teen.send(`/api/v1/replay/preview?date=${created.session.decisionDate}&amountUsd=3.00`));
    const privateContent = { reason: 'learn', note: 'Fictional learner-only note about concentration.' };
    const buy = {
      type: 'confirm-buy', expectedVersion: approved.version, date: revisedQuote.date, amountUsd: revisedQuote.amountUsd,
      acceptedPriceUsd: revisedQuote.priceUsd, exceptionId: revisedId, privateContent
    };
    await checkError(await guardian(buy), 403, 'REPLAY_ROLE_REQUIRED');
    const filled = await json<ReplayView>(await learner(buy));
    expect(filled).toMatchObject({
      role: 'learner', version: 5, privateContent, request: { status: 'consumed' },
      outcome: { type: 'paper-buy', receipt: { simulated: true, amountUsd: '3.00', appliedExceptionId: revisedId } }
    });
    const familyView = await json<ReplayView>(await guardian());
    expect(familyView).toMatchObject({ role: 'guardian', outcome: filled.outcome });
    expect(familyView).not.toHaveProperty('privateContent');
    expect(JSON.stringify(familyView)).not.toContain(privateContent.note);
    expect(await json(await parent.send('/auth/me'))).toEqual(parent.account);
    expect(await json(await teen.send('/auth/me'))).toEqual(teen.account);
  });
});
