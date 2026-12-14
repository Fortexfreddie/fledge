import { useState } from 'react';
import { formatMarketDate, type MarketHistory, type MarketSnapshot } from '../lib/market';

export function MarketSourcesPanel({ snapshot, history, compact = false }: { snapshot?: MarketSnapshot; history?: MarketHistory; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const fields = open ? [
    ['Exact reference (USD)', snapshot?.decimalPrice ?? 'Unavailable'],
    ['Provider updated', formatMarketDate(snapshot?.providerUpdatedAt)],
    ['Last trade reported', formatMarketDate(snapshot?.lastTradeAt)],
    ['Price retrieved', formatMarketDate(snapshot?.retrievedAt)],
    ['History retrieved', formatMarketDate(history?.retrievedAt)],
    ['Price source', snapshot?.sourceId ?? 'Unavailable'],
    ['History source', history?.sourceId ?? 'Unavailable'],
    ['History begins', formatMarketDate(history?.coverage.from)],
    ['History ends', formatMarketDate(history?.coverage.to)],
    ['Requested from', formatMarketDate(history?.window?.requestedFrom)],
    ['Requested to', formatMarketDate(history?.window?.requestedTo)],
    ['Solana mint', history?.mint ?? snapshot?.mint ?? 'Not applicable'],
    ['Price unit', snapshot?.unitBasis ?? 'Unavailable'],
    ['History unit', history?.unitBasis ?? 'Unavailable']
  ] : [];
  return <details onToggle={e => setOpen(e.currentTarget.open)} className={`market-sources ${compact ? 'market-sources-compact' : 'mt-2 rounded-control border-2 border-line bg-surface px-3'}`}>
    <summary className="cursor-pointer py-3 text-caption font-extrabold text-ink-soft">{compact ? 'Source' : 'Source, timestamps & coverage'}</summary>
    <dl className="mt-3 grid gap-3 text-left text-caption sm:grid-cols-2">{fields.map(([label, value]) => <div key={label}><dt className="font-bold text-ink-soft">{label}</dt><dd className="break-words font-bold text-ink">{value}</dd></div>)}</dl>
    <p className="my-3 text-left text-caption text-ink-soft">{history?.sourceKind === 'solana-token' ? 'GeckoTerminal via CoinGecko selects the most liquid pool for this token. It can change and can differ from the reference or Replay Lab pool. ' : history ? 'Coin-wide historical prices, not individual exchange trades. ' : 'History is unavailable. '}History is for exploration only. Retrieval time does not establish freshness.</p>
  </details>;
}
