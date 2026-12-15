import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { classificationLabel, type CatalogInstrument, type MarketAttribution } from '../lib/market';
import { readablePrice, scaledPrice } from '../lib/marketNumbers';
import { seriesChange, windowChange } from '../lib/marketView';
import { selectHistory } from '../lib/chart';
import { useMarketRow } from '../lib/useMarketData';
import { useNearViewport } from '../lib/useNearViewport';
import { Icon } from './Icon';
import { Sparkline } from './Sparkline';
import { MarketSources } from './MarketSources';
import { ButtonLink, Card, Chip, Coin, Skeleton, cx } from './ui';

const TradeDrawer = lazy(() => import('./TradeTicket').then(m => ({ default: m.TradeDrawer })));
type Values = { price?: string; day: number | null };
type Watch = { selectedId: string; onSelect: (id: string) => void };

function Row({ instrument, watch, onTrade, sort, report }: {
  instrument: CatalogInstrument; watch?: Watch; onTrade: (id: string) => void; sort: string;
  report: (id: string, price: string | undefined, day: number | null) => void;
}) {
  const { ref, near } = useNearViewport<HTMLLIElement>('160px', false);
  const { price, history } = useMarketRow(instrument, near, sort);
  const h = history.data?.history;
  const interval = (h?.window?.intervalSeconds ?? (instrument.mint ? 86400 : 3600)) * 1000;
  const recent = useMemo(() => {
    if (!h) return [];
    const end = Date.parse(h.retrievedAt);
    const completed = h.sourceKind === 'solana-token' ? h.points.filter(p => Date.parse(p.at) + interval <= end) : h.points;
    return selectHistory(completed, 'week');
  }, [h, interval]);
  const comparable = instrument.classification !== 'tokenized-equity-exposure';
  const day = comparable ? windowChange(recent, 1) : null;
  const movement = comparable ? seriesChange(recent) : null;
  const snapshot = price.data?.snapshot;
  const { id, name, symbol } = instrument;
  const selected = watch?.selectedId === id;
  useEffect(() => {
    if (sort === 'price' || sort === 'day') report(id, snapshot?.decimalPrice, day);
  }, [sort, id, snapshot, day, report]);
  const identity = <><Coin symbol={symbol} size="sm" /><span className="min-w-0">
    <span className="block text-body font-extrabold leading-tight">{name}</span>
    <span className="block text-caption text-ink-soft">{symbol}{selected && ' · Selected'}</span>
  </span></>;
  const link = `/explore/${id}`;
  const identityClass = 'flex min-h-11 min-w-0 items-center gap-2 rounded-chip text-left hover:text-brand-text';
  const pending = history.status === 'loading';
  return <li ref={ref} data-market-row={id} className={cx('market-grid border-t-2 border-line px-3 py-3 text-caption text-ink-soft transition-colors sm:px-4', selected ? 'bg-brand-tint' : 'hover:bg-surface')}>
    {watch ? <button type="button" className={identityClass} aria-pressed={selected} aria-label={`Show ${name} in your market view`} onClick={() => watch.onSelect(id)}>{identity}</button>
      : <span className={identityClass}>{identity}</span>}
    <span className="market-class">{classificationLabel(instrument.classification)}</span>
    <span className="market-price num min-w-0 text-right text-num-table text-ink">
      {price.status === 'loading' ? <Skeleton className="ml-auto h-5 w-20 max-w-full" /> : readablePrice(snapshot?.decimalPrice)}
    </span>
    <span className="market-change"><span className="market-label">24h</span>{pending ? <Skeleton className="h-6 w-16" /> : <Chip change={day} />}</span>
    <span className="market-change"><span className="market-label">Shown</span>{pending ? <Skeleton className="h-6 w-16" /> : <Chip change={movement} />}</span>
    <span className="market-trend">{pending ? <Skeleton className="h-8 w-24" /> : <Sparkline points={recent} intervalMs={interval} />}</span>
    <span className="market-actions flex flex-wrap items-center justify-end gap-2">
      {watch && instrument.tradeEnabled && <button type="button" className="btn btn-secondary btn-sm" aria-label={`Practice trading ${name}`} onClick={() => onTrade(id)}>Trade</button>}
      {!watch && instrument.replayEnabled ? <Link to={`/replay/${id}?from=/explore`} className="inline-flex min-h-11 items-center font-extrabold text-brand-text underline" aria-label={`Replay ${name}`}>Replay</Link>
        : !instrument.tradeEnabled && <span>{instrument.replayEnabled ? 'Chart & replay' : 'Browse only'}</span>}
      <Link to={link} state={{ fromMarket: !watch }} className="btn btn-secondary btn-sm" aria-label={watch ? `Explore ${name}` : `View chart for ${name}`}>{watch ? 'Explore' : 'View chart'}<Icon name="caret" size={14} /></Link>
    </span>
    <MarketSources compact snapshot={snapshot} history={h} />
  </li>;
}

export function MarketRows({ instruments, watch, sort = 'catalog' }: { instruments: CatalogInstrument[]; watch?: Watch; sort?: string }) {
  const [drawerId, setDrawer] = useState<string | null>(null);
  const drawer = instruments.find(item => item.id === drawerId);
  const [values, setValues] = useState<Record<string, Values>>({});
  const report = useCallback((id: string, price: string | undefined, day: number | null) => {
    setValues(previous => previous[id]?.price === price && previous[id]?.day === day ? previous : { ...previous, [id]: { price, day } });
  }, []);
  const sorted = sort === 'price' || sort === 'day';
  const list = useMemo(() => {
    if (!sorted) return instruments;
    const value = ({ id }: CatalogInstrument) => {
      const v = values[id];
      return sort === 'day' ? v?.day : v?.price ? scaledPrice(v.price) : null;
    };
    return [...instruments].sort((a, b) => {
      const x = value(a), y = value(b);
      return x == null ? y == null ? 0 : 1 : y == null ? -1 : x === y ? 0 : x > y ? -1 : 1;
    });
  }, [instruments, values, sort, sorted]);
  return <>
    <div className="market-scroll" role="region" aria-label={watch ? 'Market watch table' : 'Market registry'}>
      <p className="px-4 py-3 text-caption text-ink-soft">USD per unit. 24h compares prices exactly a day apart. Shown compares the first and last prices in each mini chart, up to seven days. Token charts use finished candles.</p>
      <div className="market-grid market-head border-t-2 border-line bg-surface px-4 py-2 text-caption text-ink-soft" aria-hidden="true">
        <span>Asset</span><span className="market-class">Type</span><span className="text-right">Price (USD)</span>
        <span className="text-right">24h</span><span className="text-right">Shown</span><span>Past week</span>
      </div>
      <ol aria-label={watch ? 'Market watch' : 'Market registry'}>
        {list.map(instrument => <Row key={instrument.id} instrument={instrument} watch={watch} onTrade={setDrawer} sort={sort} report={report} />)}
      </ol>
    </div>
    {drawer && <Suspense fallback={<p role="status">Opening practice…</p>}><TradeDrawer instrument={drawer} onClose={() => setDrawer(null)} /></Suspense>}
  </>;
}

export function MarketWatch({ instruments, attribution, selectedId, onSelect, className = '' }: Watch & {
  instruments: CatalogInstrument[]; attribution: MarketAttribution; className?: string;
}) {
  return <Card className={className}>
    <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-5">
      <h2 className="text-title">Market watch</h2>
      <ButtonLink to="/explore" variant="ghost" size="sm">All assets <Icon name="arrow" size={16} /></ButtonLink>
    </div>
    <MarketRows instruments={instruments} watch={{ selectedId, onSelect }} />
    <div className="px-6 py-3 text-caption"><a className="inline-flex min-h-9 items-center font-bold text-brand-text underline" href={attribution.url} target="_blank" rel="noreferrer">{attribution.label}</a></div>
  </Card>;
}
