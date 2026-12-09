import { Injectable } from '@nestjs/common';
import { isIP } from 'node:net';
import { z } from 'zod';
import { loadEnvironment as loadPrivateEnvironment } from '../../../../scripts/env.cjs';

const optionalSetting = (schema: z.ZodType<string>) => z.preprocess((value) => value === '' ? undefined : value, schema.optional());
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'silent']).default('info'),
  DATABASE_URL: z.url().refine((v) => ['postgres:', 'postgresql:'].includes(new URL(v).protocol)).optional(),
  ALLOWED_ORIGINS: z.string().default(''),
  TRUSTED_PROXY_CIDRS: z.string().default(''),
  COINGECKO_PRO_API_KEY: z.string().max(512).optional(),
  AUTH_SESSION_TTL_SECONDS: z.coerce.number().int().min(300).max(2592000).default(604800),
  AUTH_RESET_TTL_SECONDS: z.coerce.number().int().min(300).max(3600).default(1800),
  AUTH_RESET_URL: optionalSetting(z.url().refine((value) => {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash;
  })),
  SMTP_URL: optionalSetting(z.url().refine((value) => {
    const url = new URL(value);
    return ['smtp:', 'smtps:'].includes(url.protocol) && !url.search && !url.hash && ['', '/'].includes(url.pathname);
  })),
  SMTP_FROM: optionalSetting(z.email())
});

export class InvalidConfigError extends Error {}

export function parseConfig(env: Record<string, string | undefined>) {
  const result = schema.safeParse(env);
  if (!result.success) throw new InvalidConfigError(`Invalid configuration: ${result.error.issues.map((i) => i.path.join('.')).join(', ')}`);
  const origins = result.data.ALLOWED_ORIGINS.split(',').map((v) => v.trim()).filter(Boolean);
  for (const origin of origins) {
    try {
      const url = new URL(origin);
      if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin || (result.data.NODE_ENV === 'production' && url.protocol !== 'https:')) throw new Error();
    } catch { throw new InvalidConfigError('Invalid configuration: ALLOWED_ORIGINS must contain exact http(s) origins'); }
  }
  const trustedProxyCidrs = result.data.TRUSTED_PROXY_CIDRS.split(',').map((value) => value.trim()).filter(Boolean);
  for (const entry of trustedProxyCidrs) {
    const [address = '', prefix, extra] = entry.split('/');
    const version = isIP(address);
    const maxPrefix = version === 4 ? 32 : 128;
    if (!version || address.includes('%') || extra !== undefined || (prefix !== undefined && (!/^[1-9]\d{0,2}$/.test(prefix) || Number(prefix) > maxPrefix))) {
      throw new InvalidConfigError('Invalid configuration: TRUSTED_PROXY_CIDRS must contain IP addresses or nonzero CIDR ranges');
    }
  }
  const mail = [result.data.SMTP_URL, result.data.SMTP_FROM, result.data.AUTH_RESET_URL];
  if (mail.some(Boolean) && !mail.every(Boolean)) throw new InvalidConfigError('Invalid configuration: configure SMTP_URL, SMTP_FROM and AUTH_RESET_URL together');
  if (result.data.AUTH_RESET_URL) {
    const url = new URL(result.data.AUTH_RESET_URL);
    if (url.protocol !== 'https:' && (result.data.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) throw new InvalidConfigError('Invalid configuration: AUTH_RESET_URL requires HTTPS outside local development');
  }
  return { ...result.data, allowedOrigins: origins, trustedProxyCidrs };
}

export function parseApiConfig(env: Record<string, string | undefined>) {
  const config = parseConfig(env);
  if (config.NODE_ENV === 'production') {
    if (!config.allowedOrigins.length) throw new InvalidConfigError('Invalid configuration: ALLOWED_ORIGINS requires at least one HTTPS origin in production');
    if (!config.DATABASE_URL) throw new InvalidConfigError('Invalid configuration: DATABASE_URL is required in production');
    if (config.AUTH_RESET_URL && !config.allowedOrigins.includes(new URL(config.AUTH_RESET_URL).origin)) {
      throw new InvalidConfigError('Invalid configuration: AUTH_RESET_URL must use an origin in ALLOWED_ORIGINS in production');
    }
  }
  return config;
}

export function loadEnvironment() {
  // Shared loader preserves existing settings over append-only local defaults;
  // no secret/config values are ever logged.
  loadPrivateEnvironment();
}

@Injectable()
export class AppConfig {
  readonly value = parseApiConfig(process.env);
}
