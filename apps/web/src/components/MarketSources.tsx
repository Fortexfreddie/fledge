import { Suspense, lazy } from 'react';
import type { MarketHistory, MarketSnapshot } from '../lib/market';
import { useNearViewport } from '../lib/useNearViewport';

const MarketSourcesInner = lazy(() => import('./MarketSourcesPanel').then(m => ({ default: m.MarketSourcesPanel })));

/**
 * Lazy source/timestamps panel. The chunk (and its render) defer until the
 * panel enters the viewport so below-fold panels never block first paint
 * (Phase A4). The closed-panel height is reserved by the fallback.
 */
export function MarketSources({ snapshot, history, compact = false }: { snapshot?: MarketSnapshot; history?: MarketHistory; compact?: boolean }) {
  const { ref, near } = useNearViewport<HTMLSpanElement>('0px');
  const fallback = compact ? <span className="block h-9" aria-hidden="true" /> : <span className="mt-4 block h-16" aria-hidden="true" />;
  if (!near) {
    return (
      <span ref={ref} className="block">
        {fallback}
      </span>
    );
  }
  return (
    <Suspense fallback={fallback}>
      <MarketSourcesInner snapshot={snapshot} history={history} compact={compact} />
    </Suspense>
  );
}
