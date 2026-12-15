import { useEffect, useState } from 'react';
import { eligibleUntil, practicePolicy, snapshotEligibility } from '@fledge/simulation-core';
import type { HistoryRange } from '@fledge/contracts';
import { getMarketCatalog, getMarketHistory, getMarketPrice, type CatalogInstrument, type CatalogResponse, type HistoryResponse, type PriceResponse } from './market';

export interface RequestState<T> { status: 'loading' | 'ready' | 'error'; data: T | null; error: string }
const loading = <T>(): RequestState<T> => ({ status: 'loading', data: null, error: '' });

// One visible-page clock. All readers of a particular market share the same
// in-flight request and cache. The clock never touches chart history.
const subscribers = new Set<() => void>();
// Retry a price from either the chart or ticket. Every reader of that one
// quote must leave the error state together, using the shared in-flight fetch.
const retries = new EventTarget();
let timer: number;
function tick() { if (!document.hidden) subscribers.forEach(fn => fn()); }
export function subscribePrices(fn: () => void) {
  if (!subscribers.size) {
    timer = window.setInterval(tick, 30000);
    document.addEventListener('visibilitychange', tick);
  }
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
    if (!subscribers.size) {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    }
  };
}

function useRequest<T>(key: string, load: (refresh: boolean, needed: () => boolean) => Promise<T>, refresh = false) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; attempt: number; value: RequestState<T> }>(() => ({ key, attempt: 0, value: loading() }));
  useEffect(() => {
    let current = true;
    let busy = false;
    function run(manual = false) {
      if (!key || busy) return;
      busy = true;
      void load(manual, () => current).then(data => {
        if (current) setResult({ key, attempt, value: { status: 'ready', data, error: '' } });
      }).catch((error: unknown) => {
        if (current) setResult(previous => ({ key, attempt, value: { status: 'error',
          data: key === 'catalog' ? previous.value.data : null,
          error: error instanceof Error ? error.message : 'Market data is unavailable.' } }));
      }).finally(() => { busy = false; });
    }
    run(attempt > 0 && result.key === key);
    const unsubscribe = refresh && key ? subscribePrices(run) : undefined;
    const retry = () => setAttempt(value => value + 1);
    if (refresh) retries.addEventListener(key, retry);
    return () => { current = false; unsubscribe?.(); retries.removeEventListener(key, retry); };
  }, [key, attempt, refresh]);
  const state = result.key === key && (result.attempt === attempt || (key === 'catalog' && result.value.data)) ? result.value : loading<T>();
  return { ...state, retry: () => {
    if (refresh) retries.dispatchEvent(new Event(key));
    else setAttempt(value => value + 1);
  } };
}

export function useMarketCatalog() {
  const catalog = useRequest<CatalogResponse>('catalog', refresh => getMarketCatalog(refresh), true);
  // A failed refresh may preserve navigation, never an old permission.
  if (catalog.status === 'error' && catalog.data) return { ...catalog, data: { ...catalog.data,
    instruments: catalog.data.instruments.map(item => ({ ...item, tradeEnabled: false, valuationEnabled: false })) } };
  return catalog;
}
export function useMarketPrice(instrumentId: string, row?: { near: boolean }) {
  const price = useRequest<PriceResponse>(instrumentId, (refresh, needed) => getMarketPrice(instrumentId, refresh, row && needed), row?.near ?? true);
  const snapshot = price.data?.snapshot;
  const [, expire] = useState(0);
  useEffect(() => {
    if (!snapshot || snapshot.freshnessStatus !== 'eligible') return;
    const id = window.setTimeout(() => expire(n => n + 1), Math.max(0, eligibleUntil(snapshot, practicePolicy) - Date.now() + 1));
    return () => window.clearTimeout(id);
  }, [snapshot]);
  if (snapshot?.validationStatus === 'validated' && snapshotEligibility(snapshot, Date.now(), practicePolicy)) {
    return { ...price, status: 'error' as const, data: null, error: 'No fresh price is available.' };
  }
  return price;
}
export function useMarketData(instrument: CatalogInstrument, range?: HistoryRange, enabled = true, ohlc = false) {
  const price = useMarketPrice(enabled ? instrument.id : '');
  const history = useRequest<HistoryResponse>(enabled ? `${instrument.id}:${range ?? 'default'}:${ohlc}` : '', refresh => getMarketHistory(instrument, refresh, range, ohlc));
  return { price, history };
}

// Sorting needs one field across the filtered set. Only nearby rows also get
// the other field and subscribe to subsequent price refreshes.
export function useMarketRow(instrument: CatalogInstrument, near: boolean, sort: string) {
  const price = useMarketPrice(near || sort === 'price' ? instrument.id : '', { near });
  const showHistory = near || (sort === 'day' && instrument.classification !== 'tokenized-equity-exposure');
  const history = useRequest<HistoryResponse>(showHistory ? `${instrument.id}:row` : '',
    (refresh, needed) => getMarketHistory(instrument, refresh, undefined, false, needed));
  return { price, history };
}
