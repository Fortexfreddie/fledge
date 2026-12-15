import {
  instrumentId, recordedLessonSchema, recordedPreviewSchema, replayCatalogSchema, replayHistorySchema, replayResultSchema, replayScenarioSchema,
  type RecordedLesson, type ReplayDays, type ReplayHistory, type ReplayInstrument, type ReplayScenario
} from '../../../../packages/contracts/src/market.ts';
import { ApiError, isOpaqueId, requestJson } from './api.ts';

export { replayAmount, replayLimit, replayScenarioSchema } from '../../../../packages/contracts/src/market.ts';
export type {
  RecordedLesson, ReplayDays, ReplayHistory, ReplayInstrument, ReplayObservation, ReplayResult, ReplayScenario, ReplayValuation
} from '../../../../packages/contracts/src/market.ts';

const root = '/api/v1/replay';
const missions = ['coin-prices', 'blockchain-programs', 'solana-pools'];
export function replayReturn(search: string, asset?: string) {
  const from = new URLSearchParams(search).get('from');
  if (from === '/learn' || from === '/learn/three-dollars') return { to: from, label: 'Back to Learn' };
  if (from === '/explore') return { to: from, label: 'All markets' };
  const market = from?.match(/^\/explore\/([a-z-]+)$/)?.[1];
  const mission = from?.match(/^\/learn\/crypto\/missions\/([a-z-]+)$/)?.[1];
  const attempt = from?.match(/^\/learn\/crypto\/attempts\/([a-f0-9-]+)$/)?.[1];
  if (from && ((mission && missions.includes(mission)) || isOpaqueId(attempt) || from === '/learn/crypto')) {
    return { to: from, label: attempt ? 'Back to activity' : mission ? 'Back to mission' : 'Back to course' };
  }
  const id = instrumentId.safeParse(market).data ?? instrumentId.safeParse(asset).data;
  return id ? { to: `/explore/${id}`, label: 'Back to asset' } : { to: '/explore', label: 'All markets' };
}

export function replayContext(search: string, asset?: string) {
  const { to } = replayReturn(search, asset);
  return `?${new URLSearchParams({ from: to })}`;
}
const read = { public: true, status: 200 };
export const getLabCatalog = (signal: AbortSignal) => requestJson(`${root}/lab/instruments`, raw => replayCatalogSchema.parse(raw), { ...read, signal });
export const getRecordedLesson = (signal: AbortSignal) => requestJson(`${root}/lesson`, raw => recordedLessonSchema.parse(raw), { ...read, signal });

// Compare parsed fields without relying on JSON object insertion order.
function matches(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  return Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, v]) => Object.hasOwn(b, k) && matches(v, Reflect.get(b, k)));
}

export function getObservations(instrument: Extract<ReplayInstrument, { eligible: true }>, days: ReplayDays, signal: AbortSignal) {
  return requestJson(`${root}/lab/instruments/${instrument.id}/history?days=${days}`, raw => {
    const h = replayHistorySchema.parse(raw);
    if (!matches(h.instrument, instrument) || h.coverage.days !== days) throw new Error();
    return h;
  }, { ...read, signal });
}

export function labPreview(history: ReplayHistory, input: ReplayScenario, signal: AbortSignal) {
  const body = replayScenarioSchema.parse(input);
  return requestJson(`${root}/lab/preview`, raw => {
    const result = replayResultSchema.parse(raw);
    const { opening, comparison, scenario } = result;
    const point = (id: string) => history.observations.find(o => o.id === id);
    if (!matches(scenario, body) || scenario.instrumentId !== history.instrument.id || scenario.days !== history.coverage.days
      || !matches(opening, point(body.openingId)) || !matches(comparison, point(body.comparisonId))
      || opening.date >= comparison.date || !!result.purchase !== !!body.amountUsd || result.initial.units !== result.before.units
      || result.initial.cashUsd !== result.before.cashUsd) throw new Error();
    return result;
  }, { ...read, signal, method: 'POST', body });
}

export function recordedPreview(lesson: RecordedLesson, date: string, amountUsd: string, signal: AbortSignal) {
  const query = new URLSearchParams({ date, amountUsd });
  return requestJson(`${root}/preview?${query}`, raw => {
    const result = recordedPreviewSchema.parse(raw);
    const mark = lesson.observations.find(o => o.date === date);
    if (!mark || result.date !== date || result.periodEnd !== mark.periodEnd || result.priceUsd !== mark.closeUsd
      || result.amountUsd !== fixed(amountUsd, 2) || result.limitPercent !== lesson.terms.limitPercent
      || !matches(result.before, mark.portfolio) || !matches(result.source, lesson.source)) throw new Error();
    return result;
  }, { ...read, signal });
}

// Display only. Keep decimal strings intact across the network and round just
// the visible digits without losing the direction of sub-cent changes.
export function fixed(raw: string, places: number) {
  const [whole, part = ''] = raw.replace(/^-/, '').split('.');
  const units = BigInt(whole + part.slice(0, places).padEnd(places, '0')) + ((part[places] ?? '0') >= '5' ? 1n : 0n);
  const digits = units.toString().padStart(places + 1, '0');
  return `${raw.startsWith('-') ? '-' : ''}${digits.slice(0, -places)}.${digits.slice(-places)}`;
}

export function displayValue(raw: string, currency = true, places = currency ? 2 : 4) {
  const rounded = fixed(raw, places).replace(/^-/, '');
  const tiny = !/[1-9]/.test(rounded) && /[1-9]/.test(raw);
  const digits = tiny ? `0.${'0'.repeat(places - 1)}1` : rounded;
  const [whole = '', part] = digits.split('.');
  const magnitude = `${currency ? '$' : ''}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${part}${currency ? '' : '%'}`;
  if (tiny) return `${raw.startsWith('-') ? 'loss' : 'below'} ${raw.startsWith('-') ? 'under ' : ''}${magnitude}`;
  return `${raw.startsWith('-') ? '−' : ''}${magnitude}`;
}

export function replayMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 429 || error.code === 'UPSTREAM_RATE_LIMITED') return 'There have been too many requests. Give it a minute, then try again.';
    switch (error.code) {
      case 'REPLAY_OBSERVATION_CHANGED': return 'A selected price changed or left this period. Reload history and check the dates before comparing again.';
      case 'PROVIDER_NOT_CONFIGURED': return 'Historical data access isn’t configured. The recorded RAY lesson is still available.';
      case 'PROVIDER_ACCESS_DENIED': return 'The provider has not granted access to this history.';
      case 'INVALID_PROVIDER_RESPONSE': return 'This source didn’t return compatible prices. Try another period.';
      case 'INVALID_RESPONSE': return 'The reply didn’t match your scenario. Please try again.';
      case 'NETWORK': case 'TIMEOUT': return 'We couldn’t reach Fledge. Check your connection and try again.';
      case 'ORIGIN_NOT_ALLOWED': case 'CSRF_REJECTED': return 'This site address isn’t approved for previews. Open Fledge at its configured address.';
      case 'VALIDATION_ERROR': return 'Check the dates, amounts and allocation limit, then try again.';
    }
  }
  return 'We couldn’t load this replay right now. Try again in a moment.';
}
