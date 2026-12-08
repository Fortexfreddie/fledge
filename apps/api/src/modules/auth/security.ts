import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { AppConfig } from '../../platform/config';
import { ApiError } from '../../platform/errors';

export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const passwordSchema = z.string().min(15).max(128).refine((value) => [...value].length >= 15);
export const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');
export const sessionCookieName = (config: AppConfig) => config.value.NODE_ENV === 'production' ? '__Host-fledge_session' : 'fledge_session';

export function sessionToken(request: FastifyRequest, config: AppConfig): string | undefined {
  const name = sessionCookieName(config), header = request.headers.cookie ?? '';
  const values = header.split(';').map((part) => part.trim()).filter((part) => part.split('=', 1)[0] === name);
  if (header.length > 8192 || values.length > 1) throw new ApiError(401, 'AUTH_REQUIRED', 'A valid session is required.');
  const token = request.cookies[name];
  if (token !== undefined && !tokenSchema.safeParse(token).success) throw new ApiError(401, 'AUTH_REQUIRED', 'A valid session is required.');
  return token;
}

export function setSessionCookie(reply: FastifyReply, config: AppConfig, token?: string) {
  const options = { path: '/', httpOnly: true, secure: config.value.NODE_ENV === 'production', sameSite: 'lax' as const };
  if (token) reply.setCookie(sessionCookieName(config), token, { ...options, maxAge: config.value.AUTH_SESSION_TTL_SECONDS });
  else reply.clearCookie(sessionCookieName(config), options);
}

@Injectable()
export class BrowserMutationGuard implements CanActivate {
  constructor(private readonly config: AppConfig) {}
  assert(request: FastifyRequest) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return;
    // Also protects sign-in/sign-up from login CSRF. No Origin-less cookie
    // mutations or form submissions, even when CORS would hide the response.
    if (!request.headers.origin || !this.config.value.allowedOrigins.includes(request.headers.origin) || request.headers['sec-fetch-site'] === 'cross-site') throw new ApiError(403, 'CSRF_REJECTED', 'An allowed browser origin is required.');
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? '')) throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Use the supported JSON contract.');
  }
  canActivate(context: ExecutionContext) { this.assert(context.switchToHttp().getRequest<FastifyRequest>()); return true; }
}
