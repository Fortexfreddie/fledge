import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from '../src/app.module';
import { configureApp, createAdapter } from '../src/bootstrap';
import { AppConfig, parseApiConfig, parseConfig } from '../src/platform/config';
import { TradingRuntime } from '../src/modules/trading/runtime';
import { safeError } from '../src/platform/errors';
import { instrumentId } from '@fledge/contracts';

describe('Fastify public foundation and deny-by-default private HTTP', () => {
  let app: NestFastifyApplication;
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(AppConfig).useValue({ value: parseConfig({ NODE_ENV: 'test', ALLOWED_ORIGINS: 'https://fledge.example' }) }).compile();
    app = module.createNestApplication<NestFastifyApplication>(createAdapter(), { logger: false });
    await configureApp(app);
  });
  afterAll(async () => { await app?.close(); });
  test('liveness and generated request IDs do not assert trading readiness', async () => {
    const response = await app.inject({ method: 'GET', url: '/health/live', headers: { 'x-request-id': 'caller-secret' } });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
    expect(response.headers['x-request-id']).toMatch(/^[\da-f-]{36}$/);
    expect(response.headers['x-request-id']).not.toBe('caller-secret');
  });
  test('readiness is unavailable without configured/migrated PostgreSQL', async () => {
    const response = await app.inject('/health/ready');
    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({ code: 'NOT_READY', details: { liveReferenceFills: 'disabled' } });
  });
  test('the catalog covers every contract ID once and defaults to disabled practice', async () => {
    const response = await app.inject('/api/v1/instruments');
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.instruments.map((i: { id: string }) => i.id)).toEqual(instrumentId.options);
    expect(body.instruments.every((i: { tradeEnabled: boolean; validationStatus: string }) => !i.tradeEnabled && i.validationStatus === 'unvalidated')).toBe(true);
    expect(body.instruments.find((i: { id: string }) => i.id === 'bitcoin').mint).toBeNull();
    expect(body.instruments.find((i: { id: string }) => i.id === 'solana').mint).toBeNull();
    expect(body.attribution.label).toContain('CoinGecko');
    expect(JSON.stringify(body)).not.toMatch(/privateContent|FICTIONAL private/);
  });
  test('no key means honest unavailable, not a demo/keyless fallback', async () => {
    const response = await app.inject('/api/v1/instruments/bitcoin/price');
    expect(response.statusCode).toBe(503);
    expect(response.json().code).toBe('PROVIDER_NOT_CONFIGURED');
    expect(response.json()).not.toHaveProperty('snapshot');
  });
  test('instrument inputs are allowlisted and queries cannot proxy arbitrary sources', async () => {
    expect((await app.inject('/api/v1/instruments/evil-token/price')).statusCode).toBe(400);
    expect((await app.inject('/api/v1/instruments/bitcoin/price?url=https://evil.example')).statusCode).toBe(400);
  });
  test('catalog batches reject excessive, ambiguous and unsupported inputs; unavailable rows have no quote', async () => {
    const root = '/api/v1/instruments/rows?field=price&ids=';
    for (const invalid of ['orca,orca', 'jitosol', 'kamino,', 'bitcoin,orca,kamino,chainlink,dogecoin', 'orca&range=1', 'orca&ids=kamino']) {
      expect((await app.inject(root + invalid)).statusCode).toBe(400);
    }
    expect((await app.inject(root + 'orca,chainlink')).json().rows).toEqual(['orca', 'chainlink'].map(id => ({ id, data: null, code: 'PROVIDER_NOT_CONFIGURED' })));
    expect((await app.inject('/api/v1/instruments/quotes?ids=orca,orca')).statusCode).toBe(400);
    expect((await app.inject('/api/v1/instruments/quotes?ids=' + instrumentId.options.join(','))).json().snapshots).toEqual([]);
  });
  test.each([
    ['GET', '/api/v1/rounds'], ['POST', '/api/v1/rounds'], ['GET', '/api/v1/auth/me'],
    ['GET', '/api/v1/rounds/00000000-0000-4000-8000-000000000001'],
    ['GET', '/api/v1/rounds/00000000-0000-4000-8000-000000000001/observations'],
    ['GET', '/api/v1/rounds/00000000-0000-4000-8000-000000000001/rule-history'],
    ['POST', '/api/v1/rounds/00000000-0000-4000-8000-000000000001/observe'],
    ['POST', '/api/v1/rounds/00000000-0000-4000-8000-000000000001/pause'],
    ['POST', '/api/v1/rounds/00000000-0000-4000-8000-000000000001/resume'],
    ['PATCH', '/api/v1/rounds/00000000-0000-4000-8000-000000000001/rules'],
    ['POST', '/api/v1/rounds/00000000-0000-4000-8000-000000000001/archive'],
    ['POST', '/api/v1/rounds/00000000-0000-4000-8000-000000000001/reset'],
    ['GET', '/api/v1/rounds/00000000-0000-4000-8000-000000000001/portfolio'],
    ['GET', '/api/v1/rounds/00000000-0000-4000-8000-000000000001/history'],
    ['GET', '/api/v1/receipts/00000000-0000-4000-8000-000000000001'],
    ['POST', '/api/v1/rounds/00000000-0000-4000-8000-000000000001/trade-previews'],
    ['POST', '/api/v1/trade-previews/00000000-0000-4000-8000-000000000001/confirm']
  ] as const)('private %s %s denies fabricated actor/role/bearer claims', async (method, url) => {
    const response = await app.inject({ method, url, headers: { authorization: 'Bearer not-a-verified-token', 'x-actor-id': 'owner', 'x-role': 'guardian' } });
    expect(response.statusCode).toBe(401);
    expect(response.json().code).toBe('AUTH_REQUIRED');
  });
  test('OpenAPI documents business paths, validation schemas and security', async () => {
    const response = await app.inject('/api/v1/openapi.json');
    expect(response.statusCode).toBe(200);
    const document = response.json();
    expect(document.paths['/api/v1/rounds'].post.security).toBeDefined();
    expect(document.paths['/api/v1/rounds'].post.security).toEqual([{ session: [] }]);
    expect(document.components.securitySchemes.session).toMatchObject({ type: 'apiKey', in: 'cookie', name: 'fledge_session' });
    for (const [path, method] of [
      ['/api/v1/parent/dashboard', 'get'], ['/api/v1/family', 'get'], ['/api/v1/family/invitations', 'post'],
      ['/api/v1/family/invitations/preview', 'post'], ['/api/v1/family/invitations/accept', 'post'],
      ['/api/v1/family/invitations/{id}/cancel', 'post'], ['/api/v1/family/links/{id}/unlink', 'post'],
      ['/api/v1/family/links/{id}/lesson', 'get'], ['/api/v1/family/links/{id}/lesson/preview', 'get'],
      ['/api/v1/family/links/{id}/lesson/actions', 'post'], ['/auth/me', 'patch']
    ] as const) {
      const endpoint = document.paths[path][method];
      expect(endpoint.security).toEqual([{ session: [] }]);
      expect(endpoint.responses[401].content['application/json'].schema.required).toEqual(['code', 'message', 'requestId']);
    }
    for (const path of ['sign-up', 'sign-in', 'sign-out', 'forgot-password', 'reset-password']) {
      expect(document.paths[`/auth/${path}`].post.requestBody).toBeDefined();
      const auth = document.paths[`/auth/${path}`].post;
      const alias = document.paths[`/api/v1/auth/${path}`].post;
      expect(alias.requestBody).toEqual(auth.requestBody);
      expect(alias.responses).toEqual(auth.responses);
      for (const status of [400, 403, 413, 415, 429, 500, 503]) {
        expect(auth.responses[status].content['application/json'].schema.required).toEqual(['code', 'message', 'requestId']);
      }
    }
    const signup = document.paths['/auth/sign-up'].post.responses;
    const state = signup[201].content['application/json'].schema;
    expect(state).toMatchObject({ required: ['contractVersion', 'accountId', 'activeRoundId', 'role'], additionalProperties: false });
    expect(state.properties.role.enum).toEqual(['teen', 'parent']);
    const signupBody = document.paths['/auth/sign-up'].post.requestBody.content['application/json'].schema;
    expect(signupBody.required).toEqual(['email', 'password']);
    expect(signupBody.properties.role).toMatchObject({ enum: ['teen', 'parent'], default: 'teen' });
    const signInBody = document.paths['/auth/sign-in'].post.requestBody.content['application/json'].schema;
    expect(signInBody.additionalProperties).toBe(false);
    expect(signInBody.properties.role).toBeUndefined();
    expect(signup[201].headers['Set-Cookie']).toBeDefined();
    expect(signup[409].description).toContain('ACCOUNT_UNAVAILABLE');
    expect(document.paths['/auth/sign-in'].post.responses[200].content['application/json'].schema).toEqual(state);
    expect(document.paths['/auth/sign-in'].post.responses[401].description).toContain('INVALID_CREDENTIALS');
    expect(document.paths['/auth/me'].get.responses[200].content['application/json'].schema).toEqual(state);
    expect(document.paths['/auth/me'].get.responses[401].description).toContain('AUTH_REQUIRED');
    expect(document.paths['/auth/forgot-password'].post.responses[202].content['application/json'].schema.required).toEqual(['message']);
    for (const path of ['sign-out', 'reset-password']) {
      const success = document.paths[`/auth/${path}`].post.responses[204];
      expect(success.content).toBeUndefined();
      expect(success.headers['Set-Cookie']).toBeDefined();
    }
    expect(document.components.securitySchemes.bearer).toBeUndefined();
    expect(document.paths['/api/v1/rounds/{roundId}/trade-previews'].post.requestBody).toBeDefined();
    expect(document.info.description).toContain('disabled');
  });
  test('browser origins are explicit and credentialed CORS is restricted to them', async () => {
    const allowed = await app.inject({ url: '/health/live', headers: { origin: 'https://fledge.example' } });
    expect(allowed.headers['access-control-allow-origin']).toBe('https://fledge.example');
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');
    const denied = await app.inject({ url: '/health/live', headers: { origin: 'https://unrelated.example' } });
    expect(denied.statusCode).toBe(403);
  });
  test('oversized and malformed bodies produce bounded safe errors', async () => {
    const oversized = await app.inject({ method: 'POST', url: '/api/v1/rounds', payload: { secret: 'sensitive'.repeat(5000) } });
    expect(oversized.statusCode).toBe(413);
    expect(oversized.body).not.toContain('sensitive');
    const malformed = await app.inject({ method: 'POST', url: '/api/v1/rounds', headers: { 'content-type': 'application/json' }, payload: '{secret' });
    expect(malformed.statusCode).toBe(400);
    expect(malformed.body).not.toContain('{secret');
  });
  test('live policy cannot be enabled by fixture/development environment switches', () => {
    expect(() => new TradingRuntime().policy()).toThrow(expect.objectContaining({ code: 'LIVE_TRADING_DISABLED' }));
    expect(safeError(new Error('postgresql://user:password@private-host/private-note'), 'request')).toEqual({ status: 500, body: { code: 'INTERNAL_ERROR', message: 'The operation could not be completed.', requestId: 'request' } });
    expect(safeError(new Error('SQL and private parameters', { cause: { code: '55P03', message: 'private driver detail' } }), 'request')).toMatchObject({ status: 409, body: { code: 'RETRY_REQUIRED' } });
    expect(() => parseConfig({ ALLOWED_ORIGINS: '*' })).toThrow();
  });
  test('anonymous rate limits are enforced', async () => {
    let lastStatus = 0;
    for (let i = 0; i < 65; i++) lastStatus = (await app.inject('/health/live')).statusCode;
    expect(lastStatus).toBe(429);
  });
});

describe('Production startup and trusted ingress', () => {
  const production = { NODE_ENV: 'production', DATABASE_URL: 'postgresql://db.example.invalid/fledge', ALLOWED_ORIGINS: 'https://fledge.example' };

  test('requires an explicit HTTPS browser origin and database for the production API', () => {
    expect(() => parseApiConfig({ ...production, ALLOWED_ORIGINS: ' , ' })).toThrow('ALLOWED_ORIGINS');
    expect(() => parseApiConfig({ ...production, ALLOWED_ORIGINS: 'http://fledge.example' })).toThrow('ALLOWED_ORIGINS');
    expect(() => parseApiConfig({ ...production, DATABASE_URL: undefined })).toThrow('DATABASE_URL');
    expect(parseApiConfig(production).allowedOrigins).toEqual(['https://fledge.example']);
    expect(parseApiConfig({ NODE_ENV: 'development' }).allowedOrigins).toEqual([]);
    expect(parseConfig({ NODE_ENV: 'production', DATABASE_URL: production.DATABASE_URL }).DATABASE_URL).toBe(production.DATABASE_URL);
  });

  test('requires the configured browser reset page to use an allowed production origin', () => {
    const recovery = { ...production, SMTP_URL: 'smtps://mail.example.invalid', SMTP_FROM: 'help@example.invalid' };
    expect(() => parseApiConfig({ ...recovery, AUTH_RESET_URL: 'https://unrelated.example/reset-password' })).toThrow('AUTH_RESET_URL');
    expect(parseApiConfig({ ...recovery, AUTH_RESET_URL: 'https://fledge.example/reset-password' }).AUTH_RESET_URL).toBe('https://fledge.example/reset-password');
  });

  test.each(['true', '1', 'proxy.example.invalid', '0.0.0.0/0', '::/0', '192.0.2.0/33', '2001:db8::/129'])('rejects an invalid or unrestricted trusted proxy setting %s', (value) => {
    expect(() => parseApiConfig({ ...production, TRUSTED_PROXY_CIDRS: value })).toThrow('TRUSTED_PROXY_CIDRS');
  });

  test('resolves client IPs through configured proxy ranges and keeps direct peers authoritative', async () => {
    const config = parseApiConfig({ ...production, LOG_LEVEL: 'silent', TRUSTED_PROXY_CIDRS: ' 192.0.2.0/28, 2001:db8::1 ' });
    const fastify = createAdapter(config.LOG_LEVEL, config.trustedProxyCidrs).getInstance();
    fastify.get('/client-ip', (request) => ({ ip: request.ip }));
    try {
      const headers = { 'x-forwarded-for': '198.51.100.2' };
      const ipv4 = await fastify.inject({ url: '/client-ip', remoteAddress: '192.0.2.5', headers });
      const ipv6 = await fastify.inject({ url: '/client-ip', remoteAddress: '2001:db8::1', headers });
      const direct = await fastify.inject({ url: '/client-ip', remoteAddress: '192.0.2.20', headers });
      expect(ipv4.json()).toEqual({ ip: '198.51.100.2' });
      expect(ipv6.json()).toEqual({ ip: '198.51.100.2' });
      expect(direct.json()).toEqual({ ip: '192.0.2.20' });
    } finally { await fastify.close(); }
  });

  test('rate limits clients separately behind the same trusted proxy', async () => {
    const value = parseConfig({ NODE_ENV: 'test', TRUSTED_PROXY_CIDRS: '192.0.2.5' });
    const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(AppConfig).useValue({ value }).compile();
    const proxiedApp = module.createNestApplication<NestFastifyApplication>(createAdapter('silent', value.trustedProxyCidrs), { logger: false });
    try {
      await configureApp(proxiedApp);
      const readCatalog = (ip: string) => proxiedApp.inject({ url: '/api/v1/instruments', remoteAddress: '192.0.2.5', headers: { 'x-forwarded-for': ip } });
      for (let attempt = 0; attempt < 60; attempt++) await readCatalog('198.51.100.2');
      expect((await readCatalog('198.51.100.2')).statusCode).toBe(429);
      expect((await readCatalog('198.51.100.3')).statusCode).toBe(200);
    } finally { await proxiedApp.close(); }
  });
});
