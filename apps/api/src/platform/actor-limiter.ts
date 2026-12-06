import { Injectable } from '@nestjs/common';
import { Clock } from '../modules/trading/runtime';
import { ApiError } from './errors';

@Injectable()
export class ActorLimiter {
  private readonly buckets = new Map<string, { until: number; count: number }>();
  constructor(private readonly clock: Clock) {}
  accept(accountId: string) {
    const now = this.clock.now().getTime(), existing = this.buckets.get(accountId);
    if (existing && existing.until > now) {
      if (existing.count >= 120) throw new ApiError(429, 'RATE_LIMITED', 'Too many authenticated requests. Retry later.');
      existing.count++;
      return;
    }
    if (this.buckets.size >= 10000) {
      for (const [key, bucket] of this.buckets) if (bucket.until <= now) this.buckets.delete(key);
      if (this.buckets.size >= 10000) throw new ApiError(503, 'AUTH_CAPACITY', 'Authenticated request capacity is temporarily full.');
    }
    this.buckets.set(accountId, { until: now + 60000, count: 1 });
  }
}
