import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { loadEnvironment as loadPrivateEnvironment } from '../../../../scripts/env.cjs';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'silent']).default('info'),
  DATABASE_URL: z.url().refine((v) => ['postgres:', 'postgresql:'].includes(new URL(v).protocol)).optional(),
  ALLOWED_ORIGINS: z.string().default(''),
  COINGECKO_PRO_API_KEY: z.string().max(512).optional(),
  SUPABASE_URL: z.preprocess((value) => value === '' ? undefined : value,
    z.url().refine((value) => {
      const url = new URL(value);
      return url.protocol === 'https:' && url.origin === value;
    }, 'Use an exact HTTPS project origin').optional()),
  SUPABASE_JWT_AUDIENCE: z.string().min(1).max(100).default('authenticated')
});

export function parseConfig(env: Record<string, string | undefined>) {
  const result = schema.safeParse(env);
  if (!result.success) throw new Error(`Invalid configuration: ${result.error.issues.map((i) => i.path.join('.')).join(', ')}`);
  const origins = result.data.ALLOWED_ORIGINS.split(',').map((v) => v.trim()).filter(Boolean);
  for (const origin of origins) {
    try {
      const url = new URL(origin);
      if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin) throw new Error();
    } catch { throw new Error('Invalid configuration: ALLOWED_ORIGINS must contain exact http(s) origins'); }
  }
  return { ...result.data, allowedOrigins: origins };
}

export function loadEnvironment() {
  // Shared loader preserves existing settings over append-only local defaults;
  // no secret/config values are ever logged.
  loadPrivateEnvironment();
}

@Injectable()
export class AppConfig {
  readonly value = parseConfig(process.env);
}
