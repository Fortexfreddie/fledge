import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from '../src/app.module';
import { configureApp, createAdapter } from '../src/bootstrap';
import { AppConfig, parseConfig } from '../src/platform/config';
import { TradingRuntime } from '../src/modules/trading/runtime';
import { safeError } from '../src/platform/errors';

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
  test('catalog has all eight exact identities; all remain disabled', async () => {
    const response = await app.inject('/api/v1/instruments');
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.instruments).toHaveLength(8);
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
    for (const path of ['sign-up', 'sign-in', 'sign-out', 'forgot-password', 'reset-password']) {
      expect(document.paths[`/auth/${path}`].post.requestBody).toBeDefined();
      expect(document.paths[`/api/v1/auth/${path}`].post.requestBody).toBeDefined();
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
