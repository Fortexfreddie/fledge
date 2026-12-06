import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AppConfig } from './config';
import { ApiError } from './errors';
import { Clock } from '../modules/trading/runtime';

/** Transport is replaceable only via Nest's test bootstrap. The configured
 * project, never a token's jku/x5u/iss URL, determines the remote key location. */
@Injectable()
export class SupabaseJwksTransport {
  async fetch(url: string, options: RequestInit): Promise<Response> {
    const response = await fetch(url, { ...options, redirect: 'error', headers: { accept: 'application/json' } });
    if (!response.ok) { await response.body?.cancel(); throw new ApiError(503, 'AUTH_PROVIDER_UNAVAILABLE', 'Identity verification is temporarily unavailable.'); }
    if (!response.body) throw new ApiError(503, 'AUTH_PROVIDER_UNAVAILABLE', 'Identity verification is temporarily unavailable.');
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 32768) { await reader.cancel(); throw new ApiError(503, 'AUTH_PROVIDER_UNAVAILABLE', 'Identity verification is temporarily unavailable.'); }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    const body = Buffer.concat(chunks);
    return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
  }
}

const identityClaims = z.object({
  iss: z.string(), sub: z.uuid(), session_id: z.uuid(), role: z.literal('authenticated'),
  exp: z.number().int().positive(), iat: z.number().int().nonnegative(),
  is_anonymous: z.literal(false).optional()
});

@Injectable()
export class SupabaseTokenVerifier {
  private verifyWithKeys?: (token: string) => Promise<{ issuer: string; subject: string }>;
  private initializing?: Promise<void>;
  constructor(private readonly config: AppConfig, private readonly transport: SupabaseJwksTransport, private readonly clock: Clock) {}
  configured() { return Boolean(this.config.value.SUPABASE_URL); }

  private async initialize() {
    if (this.verifyWithKeys) return;
    this.initializing ??= (async () => {
      // jose 6 is ESM; preserve native import in this CommonJS Node 24 app.
      const { createRemoteJWKSet, jwtVerify, customFetch } = await import('jose');
      const issuer = `${this.config.value.SUPABASE_URL}/auth/v1`;
      const keyUrl = new URL(`${issuer}/.well-known/jwks.json`);
      const keySet = createRemoteJWKSet(keyUrl, {
        timeoutDuration: 2000, cacheMaxAge: 300000, cooldownDuration: 30000,
        [customFetch]: (url: string, options: RequestInit) => this.transport.fetch(url, options)
      });
      this.verifyWithKeys = async (token) => {
        try {
          const verified = await jwtVerify(token, keySet, {
            issuer, audience: this.config.value.SUPABASE_JWT_AUDIENCE,
            algorithms: ['ES256', 'RS256'], typ: 'JWT',
            requiredClaims: ['sub', 'exp', 'iat', 'iss', 'aud', 'role', 'session_id'],
            currentDate: this.clock.now(), clockTolerance: 5
          });
          const claims = identityClaims.safeParse(verified.payload);
          const now = this.clock.now().getTime() / 1000;
          if (!claims.success || claims.data.exp <= claims.data.iat || claims.data.iat > now + 5) throw new ApiError(401, 'INVALID_AUTH_TOKEN', 'A valid signed-in user token is required.');
          return { issuer: claims.data.iss, subject: claims.data.sub };
        } catch (error) {
          if (error instanceof ApiError) throw error;
          const code = error !== null && typeof error === 'object' && 'code' in error ? error.code : undefined;
          if (code === 'ERR_JWKS_TIMEOUT' || code === 'ERR_JWKS_INVALID' || code === 'ERR_JOSE_GENERIC' || error instanceof TypeError) throw new ApiError(503, 'AUTH_PROVIDER_UNAVAILABLE', 'Identity verification is temporarily unavailable.');
          throw new ApiError(401, 'INVALID_AUTH_TOKEN', 'A valid signed-in user token is required.');
        }
      };
    })();
    await this.initializing;
  }

  async verify(token: string) {
    if (!this.configured()) throw new ApiError(401, 'AUTH_REQUIRED', 'Supabase identity verification is not configured.');
    if (token.length > 8192 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) throw new ApiError(401, 'INVALID_AUTH_TOKEN', 'A valid signed-in user token is required.');
    await this.initialize();
    return this.verifyWithKeys!(token);
  }
}
