import { restrictionSchema, type Restriction } from '@fledge/contracts';
/** Cookie-backed JSON requests. Public market reads keep their own bounded cache. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;
  readonly uncertain: boolean;
  readonly currentVersion?: number;
  impact?: Restriction;

  constructor(status: number, code: string, message: string, requestId?: string, uncertain = false, currentVersion?: number) {
    super(message);
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.uncertain = uncertain;
    this.currentVersion = currentVersion;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isOpaqueId(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/i.test(value);
}

export interface AccountScope {
  accountId?: string;
  signal: AbortSignal;
  expire: () => void;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH';
  body?: object;
  status?: number;
  signal?: AbortSignal;
  scope?: AccountScope;
  idempotencyKey?: string;
  public?: boolean;
}

export async function requestJson<T>(path: string, parse: (value: unknown) => T, options: RequestOptions = {}): Promise<T> {
  const base = import.meta.env?.VITE_API_BASE_URL?.trim().replace(/\/$/, '') ?? '';
  const { method = 'GET', body, scope, idempotencyKey } = options;
  const mutation = method !== 'GET';
  const timeout = AbortSignal.timeout(12000);
  const signals = [timeout];
  if (options.signal) signals.push(options.signal);
  if (scope) signals.push(scope.signal);
  const signal = AbortSignal.any(signals);
  const headers = new Headers({ accept: 'application/json' });
  if (body !== undefined) headers.set('content-type', 'application/json');
  if (idempotencyKey) headers.set('idempotency-key', idempotencyKey);
  // Reject stale tabs on every owner-scoped request, including role and family changes.
  if (!options.public && scope?.accountId) headers.set('x-practice-account', scope.accountId);

  let response: Response;
  let text: string;
  try {
    signal.throwIfAborted();
    response = await fetch(`${base}${path}`, {
      method, signal, headers, credentials: options.public ? 'omit' : 'include', cache: 'no-store', redirect: 'error',
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    text = response.status === 204 ? '' : await response.text();
    signal.throwIfAborted();
  } catch {
    if (scope?.signal.aborted || options.signal?.aborted) throw new ApiError(0, 'CANCELLED', 'Request cancelled.', undefined, mutation);
    throw new ApiError(0, timeout.aborted ? 'TIMEOUT' : 'NETWORK', 'Could not reach Fledge.', undefined, mutation);
  }

  let value: unknown;
  try { value = text ? JSON.parse(text) : undefined; } catch { value = undefined; }
  const requestId = response.headers.get('x-request-id') ??
    (isRecord(value) && typeof value.requestId === 'string' ? value.requestId : undefined);
  if (!response.ok) {
    const code = isRecord(value) && typeof value.code === 'string' ? value.code : 'UNKNOWN';
    if (response.status === 401 && code === 'AUTH_REQUIRED') scope?.expire();
    const rejected = ['AUTH_CAPACITY', 'AUTH_RECOVERY_UNAVAILABLE', 'LIVE_TRADING_DISABLED'].includes(code);
    // Removed notes have no list entry. Only retain the server's revision number, never arbitrary error details.
    const revision = response.status === 409 && isRecord(value) && isRecord(value.details) ? value.details.currentVersion : undefined;
    const currentVersion = typeof revision === 'number' && Number.isInteger(revision) && revision >= 0 && revision <= 2147483647 ? revision : undefined;
    const error = new ApiError(response.status, code, 'Request failed.', requestId,
      mutation && !rejected && (response.status >= 500 || response.status === 408), currentVersion);
    if (code === 'RULE_BLOCKED' && response.status === 409 && isRecord(value) && isRecord(value.details)) {
      error.impact = restrictionSchema.safeParse(value.details.impact).data;
    }
    throw error;
  }
  try {
    if (options.status !== undefined && response.status !== options.status) throw new Error();
    if (response.status !== 204 && value === undefined) throw new Error();
    return parse(value);
  } catch {
    throw new ApiError(response.status, 'INVALID_RESPONSE', 'Unexpected response from Fledge.', requestId, mutation);
  }
}
