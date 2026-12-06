import { randomUUID } from 'node:crypto';
import { SupabaseJwksTransport } from '../../src/platform/supabase-jwt';
import { AppConfig, parseConfig } from '../../src/platform/config';
import { FixtureClock } from './fixtures';

export async function fictionalSupabase(algorithm: 'ES256' | 'RS256' = 'ES256') {
  const jose = await import('jose');
  const keys = await jose.generateKeyPair(algorithm);
  const publicKey = await jose.exportJWK(keys.publicKey);
  const project = 'https://TEST-ONLY-fictional.supabase.co'.toLowerCase();
  const clock = new FixtureClock(), subject = randomUUID(), session = randomUUID();
  const jwks = { keys: [{ ...publicKey, kid: 'TEST-ONLY-current-key', alg: algorithm, use: 'sig' }] };
  class FixtureJwksTransport extends SupabaseJwksTransport {
    calls: string[] = [];
    error: Error | null = null;
    override async fetch(url: string, _options: RequestInit) {
      this.calls.push(url);
      if (url !== `${project}/auth/v1/.well-known/jwks.json`) throw new Error('Untrusted JWKS URL');
      if (this.error) throw this.error;
      return Response.json(jwks);
    }
  }
  const config: AppConfig = { value: parseConfig({ NODE_ENV: 'test', SUPABASE_URL: project, LOG_LEVEL: 'silent' }) };
  const transport = new FixtureJwksTransport();
  return {
    config, transport, clock, project, subject, session, keys, jose,
    async token(overrides: Record<string, unknown> = {}, headers: Record<string, unknown> = {}) {
      const now = Math.floor(clock.now().getTime() / 1000);
      return new jose.SignJWT({ iss: `${project}/auth/v1`, aud: 'authenticated', sub: subject, session_id: session,
        role: 'authenticated', is_anonymous: false, iat: now, exp: now + 600, ...overrides })
        .setProtectedHeader({ alg: algorithm, typ: 'JWT', kid: 'TEST-ONLY-current-key', ...headers }).sign(keys.privateKey);
    }
  };
}
