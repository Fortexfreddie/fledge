import { Suspense, lazy, useState } from 'react';
import { Link } from 'react-router';
import { formatMarketUsd, type CatalogInstrument, type MarketAttribution } from '../lib/market';
import { dayChange, pointsInRange, weekChange } from '../lib/marketView';
import { useMarketData } from '../lib/useMarketData';
import { Icon } from './Icon';
import { Sparkline } from './Sparkline';
import { MarketSources } from './MarketSources';
import { ButtonLink, Card, Chip, Coin, Skeleton, cx } from './ui';

const TradeDrawer = lazy(() => import('./TradeTicket').then(m => ({ default: m.TradeDrawer })));

/**
 * Data shown here comes from the market API, so there is no “Sample data”
 * chip. The chip belongs on screens that present mocked values instead.
 */
function MarketWatchRow({
  index,
  instrument,
  selected,
  onSelect,
  onTrade
}: {
  index: number;
  instrument: CatalogInstrument;
  selected: boolean;
  onSelect: () => void;
  onTrade: (instrument: CatalogInstrument, priceDecimal: string | null) => void;
}) {
  const { price, history } = useMarketData(instrument.id);
  const points = history.data?.history.points ?? [];
  const day = dayChange(points);
  const week = weekChange(points);
  const recent = pointsInRange(points, '7D');
  const priceText = formatMarketUsd(price.data?.snapshot.decimalPrice);

  return (
    <li
      className={cx(
        'market-grid border-t-2 border-line px-4 py-3 transition-colors sm:px-6',
        selected ? 'bg-brand-tint' : 'hover:bg-surface'
      )}
    >
      <span className="num text-caption font-bold text-ink-muted">{index + 1}</span>
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        aria-label={`Show ${instrument.name} in your market view`}
        className="flex min-w-0 items-center gap-3 rounded-chip text-left"
      >
        <Coin symbol={instrument.symbol} size="sm" />
        <span className="min-w-0">
          <span className="block truncate text-body font-extrabold leading-tight">{instrument.name}</span>
          <span className="block text-caption font-bold text-ink-soft">{instrument.symbol}</span>
        </span>
      </button>
      <div className="min-w-0 text-right"><span className="num block break-all text-num-table">{price.status === 'loading' ? <Skeleton className="ml-auto h-4 w-24" /> : priceText}</span><MarketSources compact snapshot={price.data?.snapshot} history={history.data?.history} /></div>
      <span className="flex justify-end">
        {history.status === 'loading' ? <Skeleton className="h-6 w-14" /> : <Chip change={history.status === 'error' ? null : day} />}
      </span>
      <span className="flex justify-end">
        {history.status === 'loading' ? <Skeleton className="h-6 w-14" /> : <Chip change={history.status === 'error' ? null : week} />}
      </span>
      <span className="flex items-center">
        <Sparkline points={recent} />
      </span>
      <span className="flex items-center justify-end gap-2">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          aria-label={`Practice trading ${instrument.name}`}
          onClick={() =>
            onTrade(instrument, price.data?.snapshot.decimalPrice ?? null)
          }
        >
          Trade
        </button>
        <Link to={`/explore/${instrument.id}`} className="btn btn-secondary btn-sm">
          Explore
          <Icon name="caret" size={14} />
        </Link>
      </span>
    </li>
  );
}

export function MarketWatch({
  instruments,
  attribution,
  selectedId,
  onSelect,
  className = ''
}: {
  instruments: CatalogInstrument[];
  attribution: MarketAttribution;
  selectedId: string;
  onSelect: (id: string) => void;
  className?: string;
}) {
  const [drawer, setDrawer] = useState<{ instrument: CatalogInstrument; priceDecimal: string | null } | null>(null);
  return (
    <Card className={`overflow-hidden ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-5">
        <h2 className="text-title">Market watch</h2>
        <ButtonLink to="/explore" variant="ghost" size="sm">
          All assets
          <Icon name="arrow" size={16} />
        </ButtonLink>
      </div>
      <div className="market-scroll overflow-x-auto pb-1" role="region" aria-label="Market watch table" tabIndex={0}>
        <div className="market-grid border-t-2 border-line bg-surface px-4 py-2 sm:px-6">
          <span className="text-eyebrow text-ink-soft">#</span>
          <span className="text-eyebrow text-ink-soft">Asset</span>
          <span className="text-right text-eyebrow text-ink-soft">Price (USD)</span>
          <span className="text-right text-eyebrow text-ink-soft">24h</span>
          <span className="text-right text-eyebrow text-ink-soft">7d</span>
          <span className="text-eyebrow text-ink-soft">Last 7 days</span>
          <span />
        </div>
        <ol aria-label="Market watch">
          {instruments.map((instrument, index) => (
            <MarketWatchRow
              key={instrument.id}
              index={index}
              instrument={instrument}
              selected={selectedId === instrument.id}
              onSelect={() => onSelect(instrument.id)}
              onTrade={(target, priceDecimal) => setDrawer({ instrument: target, priceDecimal })}
            />
          ))}
        </ol>
      </div>
      <div className="px-6 py-3 text-caption"><a className="inline-flex min-h-9 items-center font-bold text-brand-text underline" href={attribution.url} target="_blank" rel="noreferrer">{attribution.label}</a></div>
      {drawer && (
        <Suspense fallback={null}>
          <TradeDrawer instrument={drawer.instrument} priceDecimal={drawer.priceDecimal} onClose={() => setDrawer(null)} />
        </Suspense>
      )}
    </Card>
  );
}
