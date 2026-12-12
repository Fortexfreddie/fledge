import { formatMarketDate, type MarketHistory, type MarketSnapshot } from '../lib/market';

export function MarketSourcesPanel({ snapshot, history, compact = false }: { snapshot?: MarketSnapshot; history?: MarketHistory; compact?: boolean }) {
  const fields = [
    ['Provider updated', formatMarketDate(snapshot?.providerUpdatedAt)],
    ['Last trade reported', formatMarketDate(snapshot?.lastTradeAt)],
    ['Price retrieved', formatMarketDate(snapshot?.retrievedAt)],
    ['History retrieved', formatMarketDate(history?.retrievedAt)],
    ['Price source', snapshot?.sourceId ?? 'Unavailable'],
    ['History source', history?.sourceId ?? 'Unavailable'],
    ['History begins', formatMarketDate(history?.coverage.from)],
    ['History ends', formatMarketDate(history?.coverage.to)],
    ['Price unit', snapshot?.unitBasis ?? 'Unavailable'],
    ['History unit', history?.unitBasis ?? 'Unavailable']
  ];
  return <details className={`market-sources ${compact ? 'market-sources-compact' : 'mt-4 rounded-control border-2 border-line bg-surface px-4 py-3'}`}>
    <summary className="inline-flex min-h-9 cursor-pointer items-center text-caption font-extrabold text-ink-soft">{compact ? 'Source & times' : 'Source, timestamps & coverage'}</summary>
    <dl className="mt-3 grid gap-3 text-left text-caption sm:grid-cols-2">{fields.map(([label, value]) => <div key={label}><dt className="font-bold text-ink-soft">{label}</dt><dd className="break-words font-bold text-ink">{value}</dd></div>)}</dl>
    <p className="mt-3 text-left text-caption text-ink-soft">{history ? `${history.coverage.complete ? 'Reported complete' : 'Incomplete'} coverage. Empty intervals are not filled. ` : 'History is unavailable. '}Retrieval time does not establish freshness. Source compatibility and units require verification.</p>
  </details>;
}
