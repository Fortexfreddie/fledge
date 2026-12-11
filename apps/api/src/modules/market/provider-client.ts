import { parse } from 'lossless-json';
import { setTimeout as delay } from 'node:timers/promises';
import { ApiError } from '../../platform/errors';

export interface ProviderOptions {
  key?: string;
  timeoutMs?: number;
  maxConcurrent?: number;
  maxQueue?: number;
  maxResponseBytes?: number;
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

/** Fixed Pro origin, header authentication, at most one bounded retry.
 * No caller URLs, query-string credentials, implicit keyless/demo fallback,
 * provider body logging, or floating-point JSON parsing of market amounts.
 */
export class ProviderClient {
  private readonly fetcher: typeof fetch;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private active = 0;
  private readonly waiters: (() => void)[] = [];
  private cooldownUntil = 0;
  constructor(private readonly options: ProviderOptions) {
    this.fetcher = options.fetch ?? fetch;
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? ((ms) => delay(ms));
  }
  private async acquire() {
    if (this.active < (this.options.maxConcurrent ?? 2)) { this.active++; return; }
    if (this.waiters.length >= (this.options.maxQueue ?? 16)) throw new ApiError(503, 'PROVIDER_BUSY', 'Market-data capacity is temporarily full.');
    await new Promise<void>((resolve) => this.waiters.push(resolve));
  }
  private release() {
    const next = this.waiters.shift();
    if (next) next(); else this.active--;
  }
  async get(path: string): Promise<unknown> {
    if (!this.options.key) throw new ApiError(503, 'PROVIDER_NOT_CONFIGURED', 'Authenticated CoinGecko validation/data access has not been configured.');
    if (!path.startsWith('/') || path.includes('://') || path.includes('api_key')) throw new ApiError(400, 'INVALID_SOURCE', 'Unsupported provider path.');
    await this.acquire();
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        if (this.now() < this.cooldownUntil) throw new ApiError(503, 'UPSTREAM_RATE_LIMITED', 'CoinGecko quota cooldown is active. Retry later.');
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), this.options.timeoutMs ?? 5000);
        let retryMs: number | null = null;
        try {
          const response = await this.fetcher(`https://pro-api.coingecko.com/api/v3${path}`, {
            headers: { 'x-cg-pro-api-key': this.options.key, accept: 'application/json' },
            redirect: 'error', signal: controller.signal
          });
          if (response.status === 429) {
            const now = this.now();
            const raw = response.headers.get('retry-after');
            const seconds = raw && /^\d+$/.test(raw) ? Math.min(Number(raw), 3600) : null;
            const dateMs = raw && seconds === null ? Date.parse(raw) - now : NaN;
            const wait = seconds !== null ? seconds * 1000 : Number.isFinite(dateMs) ? Math.max(0, Math.min(dateMs, 3600000)) : 1000;
            this.cooldownUntil = Math.max(this.cooldownUntil, now + Math.max(wait, 100));
            await response.body?.cancel();
            if (attempt === 0 && wait <= 1000) retryMs = Math.max(wait, 100);
            else throw new ApiError(503, 'UPSTREAM_RATE_LIMITED', 'CoinGecko quota is unavailable. Retry later.');
          } else if ([502, 503, 504].includes(response.status) && attempt === 0) {
            await response.body?.cancel(); retryMs = 100;
          } else if (!response.ok) {
            await response.body?.cancel();
            throw new ApiError(503, response.status === 401 || response.status === 403 ? 'PROVIDER_ACCESS_DENIED' : 'PROVIDER_UNAVAILABLE', 'The selected CoinGecko endpoint is unavailable for this access plan.');
          } else {
            return await readMarketJson(response, this.options.maxResponseBytes ?? 524288);
          }
        } catch (error) {
          if (error instanceof ApiError) throw error;
          throw new ApiError(503, controller.signal.aborted ? 'PROVIDER_TIMEOUT' : 'PROVIDER_UNAVAILABLE', 'CoinGecko could not be reached safely.');
        } finally { clearTimeout(timer); }
        if (retryMs !== null) await this.sleep(retryMs);
      }
      throw new ApiError(503, 'PROVIDER_UNAVAILABLE', 'CoinGecko request could not be completed.');
    } finally { this.release(); }
  }
}

/** Preserve upstream decimal lexemes without accepting an unbounded body. */
export async function readMarketJson(response: Response, limit: number): Promise<unknown> {
  const text = await boundedText(response, limit);
  try {
    return parse(text, (key, value) => {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') throw new Error('Unsafe provider key');
      return value;
    }, (numberText) => numberText);
  }
  catch { throw new ApiError(503, 'INVALID_PROVIDER_RESPONSE', 'CoinGecko returned unsupported data.'); }
}

async function boundedText(response: Response, limit: number): Promise<string> {
  if (!response.body) throw new ApiError(503, 'INVALID_PROVIDER_RESPONSE', 'Empty provider response.');
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let bytes = 0, text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) { await reader.cancel(); throw new ApiError(503, 'INVALID_PROVIDER_RESPONSE', 'Provider response exceeds the allowed bound.'); }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally { reader.releaseLock(); }
}
