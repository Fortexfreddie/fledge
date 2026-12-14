import { instrumentId as assetId, snapshotSchema, type ReferenceSnapshot } from '@fledge/contracts';
import { matchesPracticeSource, practicePolicy, snapshotEligibility } from '@fledge/simulation-core';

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
export interface MarketHistoryPoint {
  at: string;
  price: string;
  open?: string;
  high?: string;
  low?: string;
  volume?: string;
}
export interface MarketHistory {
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
const decimalPattern = /^(0|[1-9]\d{0,29})(\.\d{1,64})?$/;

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
  if (!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(result) || !Number.isFinite(Date.parse(result))) return invalid();
  return result;
}
function nullableTime(value: unknown): string | null { return value === null ? null : time(value); }
function decimal(value: unknown, allowZero = false): string {
  const result = text(value);
  if (!decimalPattern.test(result) || (!allowZero && !/[1-9]/.test(result))) return invalid();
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
  if (!Array.isArray(response.instruments) || response.instruments.length > 8) return invalid();
  const instruments = response.instruments.map(raw => {
    const item = record(raw);
    if (!classifications.includes(item.classification as Classification) || !['coin-reference', 'solana-token'].includes(String(item.sourcePattern)) || typeof item.tradeEnabled !== 'boolean' || !['unvalidated', 'validated', 'test-only-fixture'].includes(String(item.validationStatus))) return invalid();
    if (!assetId.safeParse(item.id).success || [item.valuationEnabled, item.replayEnabled, item.browseEnabled].some(v => typeof v !== 'boolean') ||
        (item.tradeEnabled && (!item.valuationEnabled || reasons(item.disabledReasons).length)) || (item.valuationEnabled && item.validationStatus !== 'validated')) return invalid();
    return {
      id: text(item.id), name: text(item.name), symbol: text(item.symbol),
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

export function parseHistory(value: unknown, instrumentId: string): HistoryResponse {
  const response = envelope(value);
  if (response.tradeEnabled !== false || response.valuationEnabled) return invalid();
  const item = record(response.history);
  const coverage = record(item.coverage);
  if (item.instrumentId !== instrumentId || item.currency !== 'USD' || !['coin-reference', 'solana-token'].includes(String(item.sourceKind)) || !Array.isArray(item.points) || item.points.length > 1000 || typeof coverage.complete !== 'boolean' || coverage.gaps !== 'not-filled' || item.priceSourceCompatibility !== 'needs-manual-verification') return invalid();
  const points = item.points.map(raw => {
    const point = record(raw);
    const result: MarketHistoryPoint = { at: time(point.at), price: decimal(point.price) };
    if (item.sourceKind === 'solana-token') {
      result.open = decimal(point.open); result.high = decimal(point.high); result.low = decimal(point.low); result.volume = decimal(point.volume, true);
      if (Number(result.high) < Math.max(Number(result.open), Number(result.price)) || Number(result.low) > Math.min(Number(result.open), Number(result.price))) return invalid();
    }
    return result;
  });
  for (let index = 1; index < points.length; index += 1) {
    if (Date.parse(points[index]!.at) <= Date.parse(points[index - 1]!.at)) return invalid();
  }
  const from = nullableTime(coverage.from);
  const to = nullableTime(coverage.to);
  if ((points[0]?.at ?? null) !== from || (points.at(-1)?.at ?? null) !== to) return invalid();
  return {
    ...availability(response), history: {
      instrumentId, sourceId: text(item.sourceId), sourceKind: item.sourceKind as MarketHistory['sourceKind'], currency: 'USD',
      unitBasis: text(item.unitBasis), unitBasisVersion: text(item.unitBasisVersion), retrievedAt: time(item.retrievedAt),
      coverage: { from, to, gaps: 'not-filled', complete: coverage.complete as boolean }, points
    }
  };
}

const requests = new Map<string, { expires: number; pending: boolean; result: Promise<unknown> }>();

async function request<T>(path: string, parse: (body: unknown) => T, refresh: boolean): Promise<T> {
  const cached = requests.get(path);
  if (cached && (cached.pending || (!refresh && cached.expires > Date.now()))) return cached.result as Promise<T>;
  const task = { expires: Date.now() + (path.endsWith('/price') ? 20000 : path.endsWith('/history') ? 300000 : 30000), pending: true, result: Promise.resolve(null) as Promise<unknown> };
  task.result = (async () => {
    const base = import.meta.env?.VITE_API_BASE_URL?.trim().replace(/\/$/, '') ?? '';
    let response: Response;
    try { response = await fetch(`${base}${path}`, { headers: { Accept: 'application/json' }, credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(12000) }); }
    catch { throw new Error('Market data could not be reached. Check the connection and try again.'); }
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = body && typeof body === 'object' ? body as Record<string, unknown> : {};
      const message = typeof error.message === 'string' && error.message.length < 500 ? error.message : 'The market service could not complete this request.';
      throw new Error(message);
    }
    return parse(body);
  })().finally(() => { task.pending = false; });
  requests.set(path, task);
  try { return await task.result as T; }
  catch (error) { if (requests.get(path) === task) requests.delete(path); throw error; }
}

export function getMarketCatalog(refresh = false) { return request('/api/v1/instruments', parseCatalog, refresh); }
export function getMarketPrice(instrumentId: string, refresh = false) { return request(`/api/v1/instruments/${encodeURIComponent(instrumentId)}/price`, body => parsePrice(body, instrumentId), refresh); }
export function getMarketHistory(instrumentId: string, refresh = false) { return request(`/api/v1/instruments/${encodeURIComponent(instrumentId)}/history`, body => parseHistory(body, instrumentId), refresh); }

export function formatMarketUsd(value: string | null | undefined) {
  if (!value || !decimalPattern.test(value)) return 'Unavailable';
  const [whole = '', fraction = ''] = value.split('.');
  return `$${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${fraction.padEnd(2, '0')}`;
}
const marketDateFormatter = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short' });

export function formatMarketDate(value: string | null | undefined) {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Unavailable';
  return marketDateFormatter.format(new Date(value));
}
export function classificationLabel(value: Classification) {
  return { 'tokenized-equity-exposure': 'Tokenized equity exposure', 'crypto-market-reference': 'Crypto market reference', 'native-solana': 'Native SOL', 'solana-protocol-token': 'Solana protocol token' }[value];
}
