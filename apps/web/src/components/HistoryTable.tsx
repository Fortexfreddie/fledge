import { useState } from 'react';
import { formatMarketUsd, type CatalogInstrument, type MarketHistory } from '../lib/market';
import { Button } from './ui';

const size = 25;
export function HistoryTable({ instrument, history, period }: { instrument: CatalogInstrument; history: MarketHistory; period: string }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const { points, coverage, sourceKind } = history;
  const starts = sourceKind === 'solana-token';
  const bars = starts || history.window?.basis === 'candle-end';
  const pages = Math.ceil(points.length / size);
  const rows = points.slice(Math.max(0, points.length - (page + 1) * size), points.length - page * size).reverse();
  return <details className="mt-3 rounded-control border-2 border-line bg-surface px-3 text-caption text-ink-soft" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer py-3 font-extrabold">View price data · {points.length} observations</summary>
    {open && <>
      <p>{instrument.name} · {period} · USD per {history.unitBasis} · {history.sourceId}</p>
      <p>{coverage.from} – {coverage.to} · {coverage.complete ? 'Reported complete' : 'Completeness unverified'}. Gaps are left empty. Scroll for more columns.</p>
      {bars && <p>{starts ? 'Times mark candle starts. The current interval may still be forming. Volume is in USD per interval.' : 'Times mark candle ends. CoinGecko does not supply volume for these candles.'}</p>}
      {pages > 1 && <div className="my-2 flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" disabled={!page} onClick={() => setPage(page - 1)}>Newer</Button>
        <span role="status" className="num">{page + 1} / {pages}</span>
        <Button variant="secondary" size="sm" disabled={page + 1 === pages} onClick={() => setPage(page + 1)}>Older</Button>
      </div>}
      <div key={page} className="my-3 max-h-80 overflow-auto" role="region" aria-label="Price history table" tabIndex={0}>
        <table className="w-full whitespace-nowrap text-right text-ink">
          <caption className="sr-only">{instrument.symbol} · {period} · exact returned USD values, newest first</caption>
          <thead className="sticky top-0 bg-surface"><tr><th scope="col" className="text-left">{starts ? 'Start' : bars ? 'End' : 'Sample'} (UTC)</th>
            {(bars ? ['Open', 'High', 'Low', 'Close', ...(starts ? ['Volume (USD)'] : [])] : ['Price (USD)']).map(label => <th scope="col" className="px-2" key={label}>{label}</th>)}</tr></thead>
          <tbody>{rows.map(p => <tr key={p.at} className="num border-t-2 border-line">
            <th scope="row" className="py-2 pr-3 text-left"><time dateTime={p.at}>{p.at.replace('T', ' ').replace('Z', '')}</time></th>
            {(bars ? [p.open, p.high, p.low, p.price, ...(starts ? [p.volume] : [])] : [p.price]).map((value, i) => <td key={i} className="px-2">{formatMarketUsd(value)}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
    </>}
  </details>;
}
