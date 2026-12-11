import { Injectable } from '@nestjs/common';
import { AppConfig } from '../../platform/config';
import { ProviderClient } from '../market/provider-client';
import { rayReplayCandles, rayReplayProPath, type RayReplayCandle } from './ray-market';
import { ReplayVerificationError, verifyReplayCandles } from './verify-candles';

export interface ReplaySourceResult {
  candles: readonly RayReplayCandle[];
  delivery: 'coingecko-pro' | 'recorded';
  verification: 'matched' | 'not-configured' | 'unavailable' | 'source-mismatch';
  checkedAt: string | null;
}

const successTtlMs = 24 * 60 * 60 * 1000;
const retryDelayMs = 60 * 1000;

@Injectable()
export class ReplaySourceService {
  private readonly client?: ProviderClient;
  private cached?: { expiresAt: number; result: ReplaySourceResult };
  private pending?: Promise<ReplaySourceResult>;

  constructor(config: AppConfig) {
    const key = config.value.COINGECKO_PRO_API_KEY;
    if (key) this.client = new ProviderClient({ key, timeoutMs: 2000, maxResponseBytes: 65536 });
  }

  async load(): Promise<ReplaySourceResult> {
    if (!this.client) {
      return { candles: rayReplayCandles, delivery: 'recorded', verification: 'not-configured', checkedAt: null };
    }
    if (this.cached && this.cached.expiresAt > Date.now()) return structuredClone(this.cached.result);
    this.pending ??= this.refresh(this.client).finally(() => { this.pending = undefined; });
    return structuredClone(await this.pending);
  }

  private async refresh(client: ProviderClient): Promise<ReplaySourceResult> {
    let result: ReplaySourceResult;
    try {
      const data = await client.get(rayReplayProPath);
      result = {
        candles: verifyReplayCandles(data), delivery: 'coingecko-pro', verification: 'matched', checkedAt: new Date().toISOString(),
      };
    } catch (error) {
      result = {
        candles: rayReplayCandles, delivery: 'recorded', checkedAt: new Date().toISOString(),
        verification: error instanceof ReplayVerificationError ? 'source-mismatch' : 'unavailable',
      };
    }
    const ttlMs = result.verification === 'matched' ? successTtlMs : retryDelayMs;
    this.cached = { expiresAt: Date.now() + ttlMs, result };
    return result;
  }
}
