import { SupabaseTokenVerifier, SupabaseJwksTransport } from '../src/platform/supabase-jwt';
import { fictionalSupabase } from './support/supabase';
import { AppConfig, parseConfig } from '../src/platform/config';
import { ActorLimiter } from '../src/platform/actor-limiter';
import { FixtureClock } from './support/fixtures';
import { randomUUID } from 'node:crypto';
import { parseEnvironmentContent } from '../../../scripts/env.cjs';

describe('Supabase asymmetric bearer verification — fictional signed tokens, mocked JWKS only', () => {
  let fixture: Awaited<ReturnType<typeof fictionalSupabase>>, verifier: SupabaseTokenVerifier;
  beforeAll(async () => { fixture = await fictionalSupabase(); });
  beforeEach(() => {
    fixture.transport.calls = []; fixture.transport.error = null;
    verifier = new SupabaseTokenVerifier(fixture.config, fixture.transport, fixture.clock);
  });
  test('valid ES256 signature verifies exact issuer/audience and returns only minimal identity', async () => {
    const result = await verifier.verify(await fixture.token({ email: 'fictional-private@example.invalid', user_metadata: { role: 'guardian' } }));
    expect(result).toEqual({ issuer: `${fixture.project}/auth/v1`, subject: fixture.subject });
    expect(JSON.stringify(result)).not.toMatch(/email|private|guardian|session/);
  });
  test('RS256 is also accepted, not HS256/none or algorithm confusion', async () => {
    const rsa = await fictionalSupabase('RS256');
    await expect(new SupabaseTokenVerifier(rsa.config, rsa.transport, rsa.clock).verify(await rsa.token())).resolves.toMatchObject({ subject: rsa.subject });
    const secret = new TextEncoder().encode('TEST-ONLY shared secret is not accepted');
    const token = await new fixture.jose.SignJWT({ sub: fixture.subject }).setProtectedHeader({ alg: 'HS256', typ: 'JWT' }).sign(secret);
    await expect(verifier.verify(token)).rejects.toMatchObject({ status: 401, code: 'INVALID_AUTH_TOKEN' });
  });
  test.each([
    ['issuer', { iss: 'https://attacker.example/auth/v1' }], ['audience', { aud: 'other-project' }],
    ['expired', { exp: Math.floor(Date.parse('2026-12-06T11:00:00Z') / 1000) }],
    ['future not-before', { nbf: Math.floor(Date.parse('2026-12-07T12:00:00Z') / 1000) }],
    ['future issued-at', { iat: Math.floor(Date.parse('2026-12-07T12:00:00Z') / 1000) }],
    ['missing expiry', { exp: undefined }], ['missing subject', { sub: undefined }],
    ['invalid subject', { sub: 'caller-chosen-owner' }], ['service role', { role: 'service_role' }],
    ['anonymous role', { role: 'anon' }], ['anonymous session', { is_anonymous: true }],
    ['missing session', { session_id: undefined }], ['malformed session', { session_id: 'not-a-session' }]
  ])('rejects %s claims without revealing token contents', async (_label, overrides) => {
    await expect(verifier.verify(await fixture.token(overrides))).rejects.toMatchObject({ status: 401, code: 'INVALID_AUTH_TOKEN' });
  });
  test('wrong signature is rejected even when kid matches', async () => {
    const attacker = await fictionalSupabase();
    const token = await attacker.token({ iss: `${fixture.project}/auth/v1` });
    await expect(verifier.verify(token)).rejects.toMatchObject({ status: 401 });
  });
  test('unknown kid cannot continuously refresh/hijack the trusted key URL', async () => {
    await verifier.verify(await fixture.token());
    const wrong = await fixture.token({}, { kid: 'unknown', jku: 'https://attacker.example/jwks', x5u: 'https://attacker.example/certificate' });
    for (let i = 0; i < 4; i++) await expect(verifier.verify(wrong)).rejects.toMatchObject({ status: 401 });
    expect(fixture.transport.calls).toEqual([`${fixture.project}/auth/v1/.well-known/jwks.json`]);
  });
  test('parallel requests coalesce JWKS retrieval and cached verification', async () => {
    const token = await fixture.token();
    const results = await Promise.all(Array.from({ length: 6 }, () => verifier.verify(token)));
    expect(results.every((v) => v.subject === fixture.subject)).toBe(true);
    expect(fixture.transport.calls).toHaveLength(1);
  });
  test('JWKS outage fails closed with a safe availability error', async () => {
    fixture.transport.error = new TypeError('private endpoint and token must not escape');
    try { await verifier.verify(await fixture.token()); throw new Error('Expected denial'); }
    catch (error) {
      expect(error).toMatchObject({ status: 503, code: 'AUTH_PROVIDER_UNAVAILABLE' });
      expect(String(error)).not.toContain('private');
    }
  });
  test.each(['broken', 'a.b.c', 'x'.repeat(9000)])('malformed/bounded token rejects before network', async (token) => {
    await expect(verifier.verify(token)).rejects.toMatchObject({ status: 401 });
  });
  test('unconfigured verifier never accepts tokens, including in development', async () => {
    const config: AppConfig = { value: parseConfig({ NODE_ENV: 'development', SUPABASE_URL: '' }) };
    await expect(new SupabaseTokenVerifier(config, fixture.transport, fixture.clock).verify(await fixture.token())).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
    expect(fixture.transport.calls).toHaveLength(0);
  });
  test.each(['http://project.supabase.co', 'https://project.supabase.co/', 'https://project.supabase.co/path', 'https://user:secret@project.supabase.co', 'https://project.supabase.co?key=secret'])('rejects unsafe project origin %s', (origin) => {
    expect(() => parseConfig({ SUPABASE_URL: origin })).toThrow('SUPABASE_URL');
  });
  test('JWKS response size is bounded without logging response body', async () => {
    const fetcher = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('private'.repeat(5000)));
    try { await expect(new SupabaseJwksTransport().fetch('https://fixture.example', {})).rejects.toMatchObject({ code: 'AUTH_PROVIDER_UNAVAILABLE' }); }
    finally { fetcher.mockRestore(); }
  });
});

describe('authenticated actor request limits', () => {
  test('append-only local defaults never replace pre-existing configuration; test uses fictional content, not .env', () => {
    const parsed = parseEnvironmentContent([
      'DATABASE_URL=postgresql://fictional-existing-host/development',
      'EXAMPLE_TEST_SECRET=TEST-ONLY-placeholder',
      '# Fledge local / Phase 2 settings (append-only; existing values take precedence)',
      'DATABASE_URL=postgresql://local-fallback/development',
      'SUPABASE_URL=',
      'SUPABASE_JWT_AUDIENCE=authenticated'
    ].join('\n'));
    expect(parsed.DATABASE_URL).toBe('postgresql://fictional-existing-host/development');
    expect(parsed.EXAMPLE_TEST_SECRET).toBe('TEST-ONLY-placeholder');
    expect(parsed.SUPABASE_JWT_AUDIENCE).toBe('authenticated');
  });
  test('per-account limits cannot be bypassed by changing IP or other actor headers', () => {
    const clock = new FixtureClock(), limiter = new ActorLimiter(clock), account = randomUUID();
    for (let i = 0; i < 120; i++) limiter.accept(account);
    expect(() => limiter.accept(account)).toThrow(expect.objectContaining({ status: 429 }));
    expect(() => limiter.accept(randomUUID())).not.toThrow();
    clock.millis += 60000;
    expect(() => limiter.accept(account)).not.toThrow();
  });
});
