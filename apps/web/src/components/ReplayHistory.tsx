import { useMemo } from 'react';
import { readablePrice } from '../lib/marketNumbers';
import type { ReplayHistory, ReplayObservation } from '../lib/replay';
import { PriceChart } from './PriceChart';
import { labelClass, summaryClass } from './ReplayControls';
import { courseLink } from './CourseControls';
import { Button } from './ui';

export function Credit({ attribution }: { attribution: { url: string; label: string } }) {
  return <a className={courseLink} href={attribution.url} target="_blank" rel="noopener noreferrer">{attribution.label}</a>;
}

export function PoolInfo({ source }: { source: { mint: string; pool: string; quoteMint: string } }) {
  return <dl className="mt-2 space-y-2 text-caption [overflow-wrap:anywhere]">
    {([['Solana pool', source.pool], ['Base mint', source.mint], ['USDC mint', source.quoteMint]] as const).map(([name, address]) =>
      <div key={name}><dt className="font-extrabold">{name}</dt><dd className="num">{address}</dd></div>)}
  </dl>;
}

export function HistoryInfo({ history }: { history: ReplayHistory }) {
  const { instrument: { source, symbol }, coverage, observations } = history;
  return <div className="mt-2 text-caption font-bold text-ink-soft">
    <p role="status">{observations.length} of {coverage.days} days available{coverage.from && ` · ${coverage.from} to ${coverage.to} UTC`}.{coverage.missing.length > 0 && ' Missing dates are left out.'}</p>
    <Credit attribution={history.attribution} />
    <details>
      <summary className={summaryClass}>Source, dates and exact prices</summary>
      <p>Requested {coverage.requestedFrom} to {coverage.requestedTo} UTC. Retrieved {history.retrievedAt}.</p>
      {source.kind === 'pool-close' ? <>
        <p className="mt-2">GeckoTerminal by CoinGecko. USD per raw {symbol} at the completed daily close of this {symbol}/USDC pool only. The exact last trade time is unknown.</p>
        <PoolInfo source={source} />
      </> : <p className="mt-2">CoinGecko coin-wide {source.unitBasis === 'native-SOL' ? 'native SOL' : symbol} reference samples at 00:00 UTC. No specific pool or exchange.</p>}
      {coverage.missing.length > 0 && <p className="mt-3">Missing: {coverage.missing.join(', ')}.</p>}
      <table className="mt-3 w-full table-fixed break-words text-left [overflow-wrap:anywhere]">
        <caption className="sr-only">All returned daily prices, USD per {symbol}</caption>
        <thead><tr><th>UTC day</th><th>USD per {symbol}</th></tr></thead>
        <tbody>{observations.map(o => <tr key={o.id} className="num border-t-2 border-line"><th scope="row" className="py-2">{o.date}</th><td>{o.priceUsd}</td></tr>)}</tbody>
      </table>
    </details>
  </div>;
}

function SelectedChart({ selected, symbol }: { selected: ReplayObservation[]; symbol: string }) {
  const points = useMemo(() => selected.map(o => ({ at: o.periodEnd ?? o.at, price: o.priceUsd })), [selected]);
  return <PriceChart key={`${points[0]?.at}:${points.at(-1)?.at}`} points={points} symbol={symbol} intervalMs={86400000} className="my-2" />;
}

export function DateChoices({ history, first, second, change }: {
  history: ReplayHistory; first: ReplayObservation; second: ReplayObservation; change: (first: string, second: string) => void
}) {
  const { observations, instrument: { symbol, source } } = history;
  const selected = useMemo(() => observations.filter(o => o.date >= first.date && o.date <= second.date), [observations, first, second]);
  const index = observations.findIndex(o => o.id === second.id);
  const next = observations[index + 1];
  const previous = observations[index - 1];
  return <>
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <Button variant="secondary" disabled={!previous || previous.date <= first.date} onClick={() => previous && change(first.id, previous.id)}>Previous replay date</Button>
      <Button disabled={!next} onClick={() => next && change(first.id, next.id)}>Next replay date</Button>
    </div>
    <p role="status" className="mt-3 text-caption font-bold">{second.date} · Observation {index + 1} of {observations.length}. {previous && Date.parse(second.at) - Date.parse(previous.at) > 86400000 && 'There is a gap before this date. We don’t know the missing prices.'}</p>
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      {[first, second].map((point, i) => <div key={i} className="min-w-0">
        <label className={labelClass}>{i === 0 ? 'Opening date' : 'Compare with'}
          <select className="field num mt-1" value={point.id} onChange={e => i === 0 ? change(e.target.value, second.id) : change(first.id, e.target.value)}>
            {observations.map(o => <option key={o.id} value={o.id} disabled={i === 0 ? o.date >= second.date : o.date <= first.date}>{o.date}</option>)}
          </select>
        </label>
        <p className="num mt-2 text-caption font-bold [overflow-wrap:anywhere]">{readablePrice(point.priceUsd)} per {symbol}</p>
      </div>)}
    </div>
    <p className="mt-3 text-caption text-ink-soft">{source.kind === 'pool-close'
      ? `GeckoTerminal · One fixed Solana ${symbol}/USDC pool. Each daily USD close is plotted at 00:00 UTC the next day.`
      : `Coin-wide ${symbol} price in USD · daily samples at 00:00 UTC`}</p>
    <SelectedChart selected={selected} symbol={symbol} />
    <HistoryInfo history={history} />
  </>;
}
