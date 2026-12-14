import type { MarketHistory, MarketSnapshot } from '../lib/market';
import { MarketSourcesPanel } from './MarketSourcesPanel';
export function MarketSources({ snapshot, history, compact = false }: { snapshot?: MarketSnapshot; history?: MarketHistory; compact?: boolean }) {
  return <MarketSourcesPanel snapshot={snapshot} history={history} compact={compact} />;
}
