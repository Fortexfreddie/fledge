import { randomUUID } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import nodemailer from 'nodemailer';
import { AppConfig, parseConfig } from '../src/platform/config';
import { ActorLimiter } from '../src/platform/actor-limiter';
import { PasswordHasher } from '../src/modules/auth/passwords';
import { RecoveryMailer } from '../src/modules/auth/recovery-mailer';
import { BrowserMutationGuard, emailSchema, hashToken, newToken, passwordSchema, sessionCookieName, sessionToken, setSessionCookie } from '../src/modules/auth/security';
import { FixtureClock } from './support/fixtures';
import { parseEnvironmentContent } from '../../../scripts/env.cjs';
import { updateAuthEnvironment } from '../../../scripts/update-auth-env.cjs';

const config: AppConfig = { value: parseConfig({ NODE_ENV: 'test', ALLOWED_ORIGINS: 'https://fledge.example' }) };
const password = 'FICTIONAL-only password 123!';
const request = (headers: Record<string, string | undefined> = {}, cookies: Record<string, string> = {}) => ({ method: 'POST', headers, cookies }) as unknown as FastifyRequest;

describe('local password security', () => {
  const hasher = new PasswordHasher();
  beforeAll(async () => { await hasher.onModuleInit(); });
  test('Argon2id hashes use independent salts and the explicit memory/time policy', async () => {
    const first = await hasher.hash(password), second = await hasher.hash(password);
    expect(first).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=1\$/);
    expect(first).not.toBe(second); expect(first).not.toContain(password);
    expect(await hasher.verify(password, first)).toBe(true);
    expect(await hasher.verify(`${password}wrong`, first)).toBe(false);
  });
  test('unknown accounts still perform password verification without authenticating', async () => {
    expect(await hasher.verify(password)).toBe(false);
  });
  test('native password work has a bounded concurrent memory budget', async () => {
    const running = Array.from({ length: 4 }, () => hasher.hash(password));
    await expect(hasher.hash(password)).rejects.toMatchObject({ status: 503, code: 'AUTH_CAPACITY' });
    await Promise.all(running);
  });
  test('email is normalized but passwords are not trimmed, silently truncated or composition-limited', () => {
    expect(emailSchema.parse('  Learner@Example.invalid  ')).toBe('learner@example.invalid');
    expect(passwordSchema.parse('  a long passphrase  ')).toBe('  a long passphrase  ');
    expect(passwordSchema.safeParse('short').success).toBe(false);
    expect(passwordSchema.safeParse('x'.repeat(129)).success).toBe(false);
    expect(passwordSchema.safeParse('🙂'.repeat(8)).success).toBe(false);
    expect(passwordSchema.safeParse('🙂'.repeat(15)).success).toBe(true);
  });
});

describe('cookie transport and CSRF boundary', () => {
  test('random session/reset tokens are 256 bits; only hashes are persistence keys', () => {
    const first = newToken(), second = newToken();
    expect(Buffer.from(first, 'base64url')).toHaveLength(32);
    expect(first).not.toBe(second); expect(hashToken(first)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashToken(first)).not.toContain(first);
  });
  test('only the configured session cookie is read, never bearer or query credentials', () => {
    const token = newToken();
    expect(sessionToken(request({ authorization: `Bearer ${token}` }, { access_token: token }), config)).toBeUndefined();
    expect(sessionToken(request({ cookie: `fledge_session=${token}` }, { fledge_session: token }), config)).toBe(token);
    expect(() => sessionToken(request({ cookie: `fledge_session=${token}; fledge_session=${token}` }, { fledge_session: token }), config)).toThrow(expect.objectContaining({ status: 401 }));
    expect(() => sessionToken(request({}, { fledge_session: 'malformed' }), config)).toThrow(expect.objectContaining({ status: 401 }));
  });
  test('production cookies are host-only Secure/HttpOnly/SameSite and clearing uses the same attributes', () => {
    const production: AppConfig = { value: parseConfig({ NODE_ENV: 'production' }) };
    const reply = { setCookie: jest.fn(), clearCookie: jest.fn() };
    setSessionCookie(reply as unknown as FastifyReply, production, 'fictional-token');
    expect(sessionCookieName(production)).toBe('__Host-fledge_session');
    expect(reply.setCookie).toHaveBeenCalledWith('__Host-fledge_session', 'fictional-token', { path: '/', httpOnly: true, secure: true, sameSite: 'lax', maxAge: 604800 });
    setSessionCookie(reply as unknown as FastifyReply, production);
    expect(reply.clearCookie).toHaveBeenCalledWith('__Host-fledge_session', { path: '/', httpOnly: true, secure: true, sameSite: 'lax' });
  });
  test.each([
    {}, { origin: 'null', 'content-type': 'application/json' },
    { origin: 'https://attacker.example', 'content-type': 'application/json' },
    { origin: 'https://fledge.example', 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' }
  ])('unsafe requests require an explicit allowed Origin: %p', (headers) => {
    expect(() => new BrowserMutationGuard(config).assert(request(headers))).toThrow(expect.objectContaining({ status: 403 }));
  });
  test('allowed origins still cannot use simple form/text requests; JSON mutations and reads work', () => {
    const guard = new BrowserMutationGuard(config);
    expect(() => guard.assert(request({ origin: 'https://fledge.example', 'content-type': 'text/plain' }))).toThrow(expect.objectContaining({ status: 415 }));
    expect(() => guard.assert(request({ origin: 'https://fledge.example', 'content-type': 'application/json; charset=utf-8' }))).not.toThrow();
    expect(() => guard.assert({ method: 'GET', headers: {} } as FastifyRequest)).not.toThrow();
  });
});

describe('configuration, recovery transport and limits', () => {
  const warn = jest.fn();
  const adapter = { httpAdapter: { getInstance: () => ({ log: { warn } }) } } as unknown as ConstructorParameters<typeof RecoveryMailer>[1];
  test('env cleanup preserves unrelated credential bytes and existing auth settings; repeat runs are a no-op', () => {
    const fixture = '# unrelated comment\r\nCOINGECKO_PRO_API_KEY="TEST-ONLY-not-a-real-key"\r\nSUPABASE_URL=https://obsolete.invalid\r\nexport SUPABASE_SERVICE_ROLE_KEY=TEST-ONLY-obsolete\r\nAUTH_SESSION_TTL_SECONDS=3600\r\nDATABASE_URL=postgresql://fictional-local/development\r\n';
    const updated = updateAuthEnvironment(fixture);
    expect(updated).not.toContain('SUPABASE_');
    expect(updated).toContain('# unrelated comment\r\nCOINGECKO_PRO_API_KEY="TEST-ONLY-not-a-real-key"\r\n');
    expect(updated).toContain('AUTH_SESSION_TTL_SECONDS=3600\r\n');
    expect(updated).toContain('DATABASE_URL=postgresql://fictional-local/development\r\n');
    expect(updated).toContain('SMTP_URL=\r\n');
    expect(updateAuthEnvironment(updated)).toBe(updated);
  });
  test('auth settings are bounded and production requires HTTPS browser origins', () => {
    expect(() => parseConfig({ AUTH_SESSION_TTL_SECONDS: '0' })).toThrow('AUTH_SESSION_TTL_SECONDS');
    expect(() => parseConfig({ AUTH_RESET_TTL_SECONDS: '99999' })).toThrow('AUTH_RESET_TTL_SECONDS');
    expect(() => parseConfig({ NODE_ENV: 'production', ALLOWED_ORIGINS: 'http://fledge.example' })).toThrow('ALLOWED_ORIGINS');
    expect(() => parseConfig({ SMTP_URL: 'smtps://fixture.invalid' })).toThrow('configure SMTP_URL');
    expect(() => parseConfig({ SMTP_URL: 'smtps://fixture.invalid?tls=false' })).toThrow('SMTP_URL');
    expect(parseConfig({ SMTP_URL: '', SMTP_FROM: '', AUTH_RESET_URL: '' }).SMTP_URL).toBeUndefined();
  });
  test('unconfigured recovery rejects the request before issuing a token', async () => {
    const issue = jest.fn(async () => newToken());
    await expect(new RecoveryMailer(config, adapter).enqueue('learner@example.invalid', issue)).rejects.toMatchObject({ status: 503, code: 'AUTH_RECOVERY_UNAVAILABLE' });
    expect(issue).not.toHaveBeenCalled();
  });
  test('recovery links keep tokens in fragments and SMTP enforces TLS without file/URL loading', async () => {
    const sendMail = jest.fn().mockResolvedValue({}), close = jest.fn();
    const create = jest.spyOn(nodemailer, 'createTransport').mockReturnValue({ sendMail, close } as never);
    const mailConfig: AppConfig = { value: parseConfig({ SMTP_URL: 'smtp://fictional:TEST-ONLY@mail.example.invalid:587', SMTP_FROM: 'auth@example.invalid', AUTH_RESET_URL: 'https://fledge.example/reset-password' }) };
    const mailer = new RecoveryMailer(mailConfig, adapter), token = newToken();
    try {
      await mailer.enqueue('learner@example.invalid', async () => token); await mailer.onModuleDestroy();
      expect(create).toHaveBeenCalledWith(expect.objectContaining({ secure: false, requireTLS: true, tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true }, disableFileAccess: true, disableUrlAccess: true }));
      expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: 'learner@example.invalid', text: expect.stringContaining(`https://fledge.example/reset-password#token=${token}`) }));
      expect(close).toHaveBeenCalled();
    } finally { create.mockRestore(); }
  });
  test('a failed token write and an unknown account release capacity while slow SMTP still holds a slot', async () => {
    let release!: () => void;
    const wait = new Promise<void>((done) => { release = done; });
    const sendMail = jest.fn().mockReturnValue(wait);
    const transport = jest.spyOn(nodemailer, 'createTransport').mockReturnValue({ sendMail, close: jest.fn() } as never);
    const mailer = new RecoveryMailer({ value: parseConfig({ SMTP_URL: 'smtps://mail.example.invalid', SMTP_FROM: 'auth@example.invalid', AUTH_RESET_URL: 'https://fledge.example/reset-password' }) }, adapter);
    const email = 'learner@example.invalid';
    const held = Array.from({ length: 19 }, () => mailer.enqueue(email, async () => { await wait; return undefined; }));
    try {
      const failure = new Error('token write failed');
      await expect(mailer.enqueue(email, async () => { throw failure; })).rejects.toBe(failure);
      await mailer.enqueue(email, async () => undefined);
      expect(sendMail).not.toHaveBeenCalled();
      await mailer.enqueue(email, async () => newToken());
      expect(sendMail).toHaveBeenCalledTimes(1);
      const issue = jest.fn(async () => newToken());
      await expect(mailer.enqueue(email, issue)).rejects.toMatchObject({ status: 503, code: 'AUTH_RECOVERY_UNAVAILABLE' });
      expect(issue).not.toHaveBeenCalled();
    } finally {
      release();
      await Promise.all(held);
      await mailer.onModuleDestroy();
      transport.mockRestore();
    }
  });
  test('delivery errors never log SMTP credentials, mailbox addresses or reset links', async () => {
    const create = jest.spyOn(nodemailer, 'createTransport').mockReturnValue({ sendMail: jest.fn().mockRejectedValue(new Error('PRIVATE-mailbox-token-password')), close: jest.fn() } as never);
    warn.mockClear();
    const mailer = new RecoveryMailer({ value: parseConfig({ SMTP_URL: 'smtps://mail.example.invalid', SMTP_FROM: 'auth@example.invalid', AUTH_RESET_URL: 'https://fledge.example/reset-password' }) }, adapter);
    try {
      await mailer.enqueue('private@example.invalid', async () => newToken()); await mailer.onModuleDestroy();
      expect(warn).toHaveBeenCalledWith({ code: 'RECOVERY_DELIVERY_FAILED' }, 'Recovery email delivery failed');
      expect(JSON.stringify(warn.mock.calls)).not.toContain('PRIVATE');
    } finally { create.mockRestore(); }
  });
  test('shutdown finishes reserved work and rejects new requests before issuing reset tokens', async () => {
    let release!: () => void;
    const wait = new Promise<void>((done) => { release = done; });
    const close = jest.fn(), sendMail = jest.fn().mockResolvedValue(undefined);
    const transport = jest.spyOn(nodemailer, 'createTransport').mockReturnValue({ sendMail, close } as never);
    const mailer = new RecoveryMailer({ value: parseConfig({ SMTP_URL: 'smtps://mail.example.invalid', SMTP_FROM: 'auth@example.invalid', AUTH_RESET_URL: 'https://fledge.example/reset-password' }) }, adapter);
    const email = 'learner@example.invalid';
    const first = mailer.enqueue(email, async () => { await wait; return newToken(); });
    const draining = mailer.onModuleDestroy();
    try {
      const second = jest.fn(async () => newToken());
      await expect(mailer.enqueue(email, second)).rejects.toMatchObject({ status: 503, code: 'AUTH_RECOVERY_UNAVAILABLE' });
      expect(second).not.toHaveBeenCalled();
      expect(close).not.toHaveBeenCalled();
      release();
      await draining;
      expect(sendMail).toHaveBeenCalledTimes(1);
      expect(close).toHaveBeenCalledTimes(1);
    } finally {
      release();
      await Promise.all([first, draining]);
      transport.mockRestore();
    }
  });
  test('append-only defaults preserve earlier configuration; fixture content only, never the private .env', () => {
    const parsed = parseEnvironmentContent('DATABASE_URL=postgresql://fictional-existing/development\nEXAMPLE_TEST_SECRET=TEST-ONLY-placeholder\n# Fledge local / Phase 2 settings (append-only; existing values take precedence)\nDATABASE_URL=postgresql://local-fallback/development\nAUTH_SESSION_TTL_SECONDS=604800');
    expect(parsed.DATABASE_URL).toBe('postgresql://fictional-existing/development');
    expect(parsed.EXAMPLE_TEST_SECRET).toBe('TEST-ONLY-placeholder');
    expect(parsed.AUTH_SESSION_TTL_SECONDS).toBe('604800');
  });
  test('per-account request limits cannot be bypassed by changing IP/actor headers', () => {
    const clock = new FixtureClock(), limiter = new ActorLimiter(clock), account = randomUUID();
    for (let i = 0; i < 120; i++) limiter.accept(account);
    expect(() => limiter.accept(account)).toThrow(expect.objectContaining({ status: 429 }));
    expect(() => limiter.accept(randomUUID())).not.toThrow(); clock.millis += 60000;
    expect(() => limiter.accept(account)).not.toThrow();
  });
});
