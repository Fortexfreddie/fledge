import { Injectable } from '@nestjs/common';
import { lt, sql } from 'drizzle-orm';
import { Clock } from '../trading/runtime';
import { Database } from '../../platform/database';
import { authRateLimits } from '../../platform/schema';
import { ApiError } from '../../platform/errors';
import { hashToken } from './security';

type Operation = 'sign-up' | 'sign-in' | 'forgot-password' | 'reset-password';
@Injectable()
export class AuthLimiter {
  constructor(private readonly database: Database, private readonly clock: Clock) {}
  async accept(operation: Operation, ip: string, email?: string) {
    const window = operation === 'sign-in' ? 900000 : 3600000;
    const ipLimit = operation === 'sign-in' ? 30 : operation === 'reset-password' ? 20 : 10;
    await this.increment(`${operation}:ip:${hashToken(ip)}`, ipLimit, window);
    if (email) await this.increment(`${operation}:email:${hashToken(email)}`, operation === 'sign-in' ? 10 : 3, window);
  }
  private async increment(bucket: string, limit: number, window: number) {
    const db = this.database.requireDb(), now = this.clock.now(), resetsAt = new Date(now.getTime() + window);
    await db.delete(authRateLimits).where(lt(authRateLimits.resetsAt, new Date(now.getTime() - 86400000)));
    // Database-backed atomic counters also protect multiple API instances.
    const [result] = await db.insert(authRateLimits).values({ bucket, attempts: 1, resetsAt }).onConflictDoUpdate({
      target: authRateLimits.bucket,
      set: {
        attempts: sql`case when ${authRateLimits.resetsAt} <= ${now} then 1 else least(${authRateLimits.attempts} + 1, ${limit + 1}) end`,
        resetsAt: sql`case when ${authRateLimits.resetsAt} <= ${now} then ${resetsAt} else ${authRateLimits.resetsAt} end`
      }
    }).returning({ attempts: authRateLimits.attempts });
    if (!result || result.attempts > limit) throw new ApiError(429, 'RATE_LIMITED', 'Too many authentication attempts. Retry later.');
  }
}
