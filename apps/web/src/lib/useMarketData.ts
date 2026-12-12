import { useEffect, useState } from 'react';
import { getMarketCatalog, getMarketHistory, getMarketPrice, type CatalogResponse, type HistoryResponse, type PriceResponse } from './market';

export interface RequestState<T> { status: 'loading' | 'ready' | 'error'; data: T | null; error: string }
const loading = <T>(): RequestState<T> => ({ status: 'loading', data: null, error: '' });

function useRequest<T>(key: string, load: (refresh: boolean) => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; attempt: number; value: RequestState<T> }>(() => ({ key, attempt: 0, value: loading() }));
  useEffect(() => {
    let current = true;
    if (key) void load(attempt > 0).then(data => {
      if (current) setResult({ key, attempt, value: { status: 'ready', data, error: '' } });
    }).catch((error: unknown) => {
      if (current) setResult({ key, attempt, value: { status: 'error', data: null, error: error instanceof Error ? error.message : 'Market data is unavailable.' } });
    });
    return () => { current = false; };
  }, [key, attempt]);
  const state = result.key === key && result.attempt === attempt ? result.value : loading<T>();
  return { ...state, retry: () => setAttempt(value => value + 1) };
}

export function useMarketCatalog() { return useRequest<CatalogResponse>('catalog', refresh => getMarketCatalog(refresh)); }
export function useMarketData(instrumentId: string) {
  const price = useRequest<PriceResponse>(instrumentId, refresh => getMarketPrice(instrumentId, refresh));
  const history = useRequest<HistoryResponse>(instrumentId, refresh => getMarketHistory(instrumentId, refresh));
  return { price, history };
}
