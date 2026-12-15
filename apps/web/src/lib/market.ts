import { instrumentId as assetId, historyPlan, historyWindow, marketBatchSize, snapshotSchema, type MarketBatch, type ReferenceSnapshot, type MarketHistoryPoint, type HistoryWindow, type HistoryRange } from '@fledge/contracts';
import { validBar, validTime } from './chart.ts';
import { marketDecimal } from './marketNumbers.ts';
import { matchesPracticeSource, practicePolicy, practiceSource, snapshotEligibility } from '@fledge/simulation-core';
import { chartLessonSchema, marketIdentity, type ChartLesson } from '@fledge/contracts';

export interface MarketAttribution { label: string; url: string }
export type Classification = 'tokenized-equity-exposure' | 'crypto-market-reference' | 'native-solana' | 'solana-protocol-token';
export interface CatalogInstrument {
  id: string;
  symbol: string;
  name: string;
  classification: Classification;
  sourcePattern: 'coin-reference' | 'solana-token';
  unitBasis: string;
  network: string | null;
  mint: string | null;
  caveat: string;
  tradeEnabled: boolean;
  valuationEnabled: boolean;
  replayEnabled: boolean;
  browseEnabled: boolean;
  validationStatus: 'unvalidated' | 'validated' | 'test-only-fixture';
  disabledReasons: string[];
}
export type MarketSnapshot = ReferenceSnapshot;
export type { MarketHistoryPoint };
export interface MarketHistory {
  lessons?: { line?: ChartLesson; candles?: ChartLesson };
  window?: HistoryWindow;
  mint?: string | null;
  instrumentId: string;
  sourceId: string;
  sourceKind: 'coin-reference' | 'solana-token';
  currency: 'USD';
  unitBasis: string;
  unitBasisVersion: string;
  retrievedAt: string;
  coverage: { from: string | null; to: string | null; gaps: 'not-filled'; complete: boolean };
  points: MarketHistoryPoint[];
}
export interface CatalogResponse { contractVersion: '1'; instruments: CatalogInstrument[]; attribution: MarketAttribution }
export interface PriceResponse { snapshot: MarketSnapshot; tradeEnabled: boolean; valuationEnabled: boolean; disabledReasons: string[]; attribution: MarketAttribution }
export interface HistoryResponse { history: MarketHistory; tradeEnabled: boolean; disabledReasons: string[]; attribution: MarketAttribution }

const classifications: Classification[] = ['tokenized-equity-exposure', 'crypto-market-reference', 'native-solana', 'solana-protocol-token'];

function invalid(): never { throw new Error('The market service returned data this version of Fledge cannot display.'); }
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid();
  return value as Record<string, unknown>;
}
function text(value: unknown): string {
  if (typeof value !== 'string' || !value.length || value.length > 1000) return invalid();
  return value;
}
function nullableText(value: unknown): string | null { return value === null ? null : text(value); }
function time(value: unknown): string {
  const result = text(value);
  if (!validTime(result)) return invalid();
  return result;
}
function nullableTime(value: unknown): string | null { return value === null ? null : time(value); }
function decimal(value: unknown, allowZero = false): string {
  const result = text(value);
  if (!marketDecimal.test(result) || (!allowZero && !/[1-9]/.test(result))) return invalid();
  return result;
}
function reasons(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 20) return invalid();
  return value.map(text);
}
function envelope(value: unknown) {
  const result = record(value);
  if (result.contractVersion !== '1') return invalid();
  return result;
}
function attribution(value: unknown): MarketAttribution {
  const result = record(value);
  const url = new URL(text(result.url));
  if (url.protocol !== 'https:' || !['coingecko.com', 'www.coingecko.com'].includes(url.hostname) || url.username || url.password) return invalid();
  return { label: text(result.label), url: url.href };
}
function availability(value: Record<string, unknown>) {
  if (typeof value.tradeEnabled !== 'boolean') return invalid();
  return { tradeEnabled: value.tradeEnabled as boolean, valuationEnabled: value.valuationEnabled === true, disabledReasons: reasons(value.disabledReasons), attribution: attribution(value.attribution) };
}

export function parseCatalog(value: unknown): CatalogResponse {
  const response = envelope(value);
  if (!Array.isArray(response.instruments) || response.instruments.length > assetId.options.length) return invalid();
  const instruments = response.instruments.map(raw => {
    const item = record(raw);
    if (!classifications.includes(item.classification as Classification) || !['coin-reference', 'solana-token'].includes(String(item.sourcePattern)) || typeof item.tradeEnabled !== 'boolean' || !['unvalidated', 'validated', 'test-only-fixture'].includes(String(item.validationStatus))) return invalid();
    const id = assetId.safeParse(item.id).data;
    const source = id && practiceSource(id);
    if (!id || [item.valuationEnabled, item.replayEnabled, item.browseEnabled].some(v => typeof v !== 'boolean') ||
        (item.tradeEnabled && (!item.valuationEnabled || reasons(item.disabledReasons).length)) ||
        (item.valuationEnabled && (item.validationStatus !== 'validated' || !source || source.mint !== item.mint || source.network !== item.network ||
          source.unitBasis !== item.unitBasis || source.sourceKind !== item.sourcePattern || item.symbol !== marketIdentity[id][1]))) return invalid();
    return {
      id, name: text(item.name), symbol: text(item.symbol),
      classification: item.classification as Classification, sourcePattern: item.sourcePattern as CatalogInstrument['sourcePattern'],
      unitBasis: text(item.unitBasis), network: nullableText(item.network), mint: nullableText(item.mint), caveat: text(item.caveat),
      tradeEnabled: item.tradeEnabled as boolean, valuationEnabled: item.valuationEnabled === true, replayEnabled: item.replayEnabled === true,
      browseEnabled: item.browseEnabled !== false, validationStatus: item.validationStatus as CatalogInstrument['validationStatus'], disabledReasons: reasons(item.disabledReasons)
    };
  });
  if (new Set(instruments.map(item => item.id)).size !== instruments.length) return invalid();
  return { contractVersion: '1', instruments, attribution: attribution(response.attribution) };
}

export function parsePrice(value: unknown, instrumentId: string): PriceResponse {
  const response = envelope(value);
  const item = record(response.snapshot);
  if (item.instrumentId !== instrumentId) return invalid();
  const parsedSnapshot = snapshotSchema.safeParse(item);
  if (!parsedSnapshot.success || typeof response.valuationEnabled !== 'boolean') return invalid();
  const snapshot = parsedSnapshot.data, flags = availability(response);
  if (snapshot.sourceKind === 'fixture' || snapshot.validationStatus === 'test-only-fixture' ||
      (flags.tradeEnabled && (!flags.valuationEnabled || flags.disabledReasons.length)) ||
      (flags.valuationEnabled && (!matchesPracticeSource(snapshot) || snapshotEligibility(snapshot, Date.parse(snapshot.retrievedAt), practicePolicy)))) return invalid();
  return { ...flags, snapshot };
}

export function parseHistory(value: unknown, instrumentId: string, range?: HistoryRange, ohlc = false): HistoryResponse {
  const response = envelope(value);
  if (response.tradeEnabled !== false || response.valuationEnabled) return invalid();
  const item = record(response.history);
  const coverage = record(item.coverage);
  if (item.instrumentId !== instrumentId || item.currency !== 'USD' || !['coin-reference', 'solana-token'].includes(String(item.sourceKind)) || !Array.isArray(item.points) || item.points.length > 1000 || typeof coverage.complete !== 'boolean' || coverage.gaps !== 'not-filled' || item.priceSourceCompatibility !== 'needs-manual-verification') return invalid();
  const retrievedAt = time(item.retrievedAt);
  const kind = item.sourceKind as MarketHistory['sourceKind'];
  const parsedWindow = historyWindow.optional().safeParse(item.window);
  if (!parsedWindow.success) return invalid();
  const window = parsedWindow.data;
  if (range && (!window || window.range !== range)) return invalid();
  if (ohlc && !window) return invalid();
  if (window) {
    const plan = historyPlan(kind, range ?? window.range, ohlc);
    const end = Date.parse(retrievedAt), step = window.intervalSeconds * 1000;
    if (!plan || window.basis !== plan.basis || window.intervalSeconds !== plan.intervalSeconds ||
        window.requestedTo !== retrievedAt || item.points.length > plan.limit || Date.parse(window.requestedFrom) !==
          (plan.basis !== 'candle-start' ? end - plan.durationSeconds * 1000 : Math.floor(end / step) * step - (plan.limit - 1) * step)) return invalid();
  }
  const points = item.points.map(raw => {
    const point = record(raw);
    const result: MarketHistoryPoint = { at: time(point.at), price: decimal(point.price) };
    if (item.sourceKind === 'solana-token' || ohlc) {
      result.open = decimal(point.open); result.high = decimal(point.high); result.low = decimal(point.low);
      if (point.volume !== undefined) result.volume = decimal(point.volume, true);
      if (!validBar(result) || (window?.basis === 'candle-start' && Date.parse(result.at) % (window.intervalSeconds * 1000))) return invalid();
    }
    if (result.at > retrievedAt || (window && result.at < window.requestedFrom)) return invalid();
    return result;
  });
  for (let index = 1; index < points.length; index += 1) {
    if (Date.parse(points[index]!.at) <= Date.parse(points[index - 1]!.at)) return invalid();
  }
  const from = nullableTime(coverage.from);
  const to = nullableTime(coverage.to);
  if ((points[0]?.at ?? null) !== from || (points.at(-1)?.at ?? null) !== to) return invalid();
  const lessons: MarketHistory['lessons'] = {};
  if (window && response.lessons) {
    const supplied = record(response.lessons);
    const count = points.filter(p => Date.parse(p.at) + (window.basis === 'candle-start' ? window.intervalSeconds * 1000 : 0) <= Date.parse(retrievedAt)).length;
    for (const variant of ['line', 'candles'] as const) {
      const parsed = chartLessonSchema.safeParse(supplied[variant]);
      if (parsed.success && parsed.data.count === count && (variant === 'line' || window.basis !== 'sample')) lessons[variant] = parsed.data;
    }
  }
  return {
    ...availability(response), history: {
      instrumentId, sourceId: text(item.sourceId), sourceKind: kind, currency: 'USD', window, mint: nullableText(item.mint ?? null), lessons,
      unitBasis: text(item.unitBasis), unitBasisVersion: text(item.unitBasisVersion), retrievedAt,
      coverage: { from, to, gaps: 'not-filled', complete: coverage.complete as boolean }, points
    }
  };
}

async function loadJson(path: string) {
  const base = import.meta.env?.VITE_API_BASE_URL?.trim().replace(/\/$/, '') ?? '';
  let response: Response;
  try { response = await fetch(`${base}${path}`, { headers: { Accept: 'application/json' }, credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(12000) }); }
  catch { throw new Error('Market data could not be reached. Check the connection and try again.'); }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = body && typeof body === 'object' ? body as Record<string, unknown> : {};
    if (response.status === 429 || error.code === 'UPSTREAM_RATE_LIMITED') throw new Error('Too many requests. Wait a minute before trying again.');
    if (error.code === 'UNSUPPORTED_HISTORY_PERIOD') throw new Error('This source does not support that period. Choose another.');
    if (error.code === 'PROVIDER_ACCESS_DENIED') throw new Error('This source is unavailable with the current data plan.');
    throw new Error('Market data is unavailable right now. Try again shortly.');
  }
  return body;
}

type RowRead = { id: string; field: MarketBatch['field']; needed: () => boolean };
type Job = RowRead & { resolve: (data: unknown) => void; reject: (error: unknown) => void };
const queue = new Map<string, Job>();
let draining = false;

// Only registry rows are batched. Detail reads share their cache entries and
// can claim a queued row even after the original list was unmounted.
async function drainRows() {
  if (draining) return;
  draining = true;
  try {
    while (queue.size) {
      const batch: Job[] = [];
      for (const [key, job] of queue) {
        if (!job.needed()) {
          queue.delete(key);
          job.reject(new Error('Row no longer visible.'));
        } else if (!batch.length || batch[0]!.field === job.field) {
          queue.delete(key);
          batch.push(job);
          if (batch.length === marketBatchSize) break;
        }
      }
      if (!batch.length) break;
      const field = batch[0]!.field;
      try {
        const ids = batch.map(job => encodeURIComponent(job.id)).join(',');
        const result = envelope(await loadJson(`/api/v1/instruments/rows?field=${field}&ids=${ids}`));
        const rows = result.rows;
        if (result.field !== field || !Array.isArray(rows) || rows.length !== batch.length) invalid();
        batch.forEach((job, i) => {
          const row = rows[i];
          if (row?.id === job.id && row.data) job.resolve(row.data);
          else job.reject(new Error('Market data is unavailable for this asset.'));
        });
      } catch (error) { batch.forEach(job => job.reject(error)); }
    }
  } finally { draining = false; }
}

function enqueue(path: string, row: RowRead) {
  return new Promise<unknown>((resolve, reject) => {
    queue.set(path, { ...row, resolve, reject });
    queueMicrotask(drainRows);
  });
}

const requests = new Map<string, { expires: number; pending: boolean; result: Promise<unknown> }>();
const cacheSize = assetId.options.length * 2 + 8; // current rows plus catalog and recent detail periods

async function request<T>(path: string, parse: (body: unknown) => T, refresh: boolean, row?: RowRead): Promise<T> {
  const cached = requests.get(path);
  if (cached && (cached.pending || (!refresh && cached.expires > Date.now()))) {
    const job = queue.get(path);
    if (job) {
      const previous = job.needed;
      job.needed = () => !row || row.needed() || previous();
    }
    return cached.result as Promise<T>;
  }
  for (const [key, task] of requests) if (!task.pending && (task.expires <= Date.now() || requests.size >= cacheSize)) requests.delete(key);
  const task = { expires: 0, pending: true, result: Promise.resolve(null) as Promise<unknown> };
  task.result = (row ? enqueue(path, row) : loadJson(path)).then(parse).finally(() => {
    task.pending = false;
    task.expires = Date.now() + (path.endsWith('/price') ? 20000 : path.includes('/history') ? 300000 : 30000);
  });
  requests.set(path, task);
  try { return await task.result as T; }
  catch (error) { if (requests.get(path) === task) requests.delete(path); throw error; }
}

export function getMarketCatalog(refresh = false) { return request('/api/v1/instruments', parseCatalog, refresh); }
export function getMarketPrice(instrumentId: string, refresh = false, needed?: () => boolean) {
  return request(`/api/v1/instruments/${encodeURIComponent(instrumentId)}/price`, body => parsePrice(body, instrumentId), refresh,
    needed && { id: instrumentId, field: 'price', needed });
}
export function getMarketHistory(instrument: CatalogInstrument, refresh = false, range?: HistoryRange, ohlc = false, needed?: () => boolean) {
  const { id, sourcePattern } = instrument;
  const selected = range ?? historyPlan(sourcePattern)!.range;
  const suffix = selected === historyPlan(sourcePattern)!.range && !ohlc ? '' : `?range=${selected}${ohlc ? '&type=ohlc' : ''}`;
  return request(`/api/v1/instruments/${encodeURIComponent(id)}/history${suffix}`, body => {
    const result = parseHistory(body, id, selected, ohlc);
    const h = result.history;
    if (h.sourceKind !== sourcePattern || h.unitBasis !== instrument.unitBasis || h.mint !== instrument.mint ||
      h.sourceId !== (ohlc ? 'coingecko:coin-ohlc' : sourcePattern === 'coin-reference' ? 'coingecko:coin-market-chart' : 'coingecko:solana-most-liquid-pool-token-ohlcv')) return invalid();
    return result;
  }, refresh, needed && !suffix ? { id, field: 'history', needed } : undefined);
}

export function formatMarketUsd(value: string | null | undefined) {
  if (!value || !marketDecimal.test(value)) return 'Unavailable';
  const [whole = '', fraction = ''] = value.split('.');
  return `$${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${fraction.padEnd(2, '0')}`;
}

/**
 * Display-only price formatting: truncates (floors, for positive prices)
 * the fraction to cents for prices >= $1, and to 6dp (min 2dp) below $1.
 * The stored/submitted decimal string is never altered — use
 * formatMarketUsd where exact values matter (price table).
 */
export function formatPriceDisplay(value: string | null | undefined) {
  if (!value || !marketDecimal.test(value)) return 'Unavailable';
  const [whole = '', fraction = ''] = value.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  if (whole !== '0') return `$${grouped}.${fraction.slice(0, 2).padEnd(2, '0')}`;
  const trimmed = fraction.slice(0, 6).replace(/0+$/, '').padEnd(2, '0');
  return `$0.${trimmed}`;
}
const marketDateFormatter = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short' });

export function formatMarketDate(value: string | null | undefined) {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Unavailable';
  return marketDateFormatter.format(new Date(value));
}
export function classificationLabel(value: Classification) {
  return { 'tokenized-equity-exposure': 'Tokenized equity exposure', 'crypto-market-reference': 'Crypto market reference', 'native-solana': 'Native SOL', 'solana-protocol-token': 'Solana protocol token' }[value];
}
