import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { classificationLabel, formatMarketUsd, type CatalogInstrument, type Classification } from '../lib/market';
import { dayChange, pointsInRange, weekChange } from '../lib/marketView';
import { useMarketCatalog, useMarketData } from '../lib/useMarketData';
import { Icon } from '../components/Icon';
import { Sparkline } from '../components/Sparkline';
import { MarketSources } from '../components/MarketSources';
import { Button, Card, Chip, Coin, EmptyOrError, Eyebrow, Skeleton, buttonClass, cx } from '../components/ui';

const groups: Record<Classification, string> = {
  'tokenized-equity-exposure': 'equity',
  'crypto-market-reference': 'crypto',
  'native-solana': 'solana',
  'solana-protocol-token': 'solana'
};

const filters = [
  { id: 'all', label: 'All assets' },
  { id: 'equity', label: 'Equity exposure' },
  { id: 'crypto', label: 'Crypto references' },
  { id: 'solana', label: 'Solana ecosystem' }
] as const;

function ReplayEntry() {
  const tipId = useId();
  const group = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<'hover' | 'focus' | 'pinned' | null>(null);

  useEffect(() => {
    if (!tip) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape') setTip(null);
    }
    function outside(event: PointerEvent) {
      if (!group.current?.contains(event.target as Node)) setTip(null);
    }
    document.addEventListener('keydown', dismiss);
    document.addEventListener('pointerdown', outside);
    return () => {
      document.removeEventListener('keydown', dismiss);
      document.removeEventListener('pointerdown', outside);
    };
  }, [tip]);

  return (
    <div
      ref={group}
      className="relative col-start-2 row-start-1 flex max-w-full items-center justify-self-end gap-1 lg:row-start-3 lg:mt-4"
      onPointerEnter={e => { if (e.pointerType === 'mouse' && !tip) setTip('hover'); }}
      onPointerLeave={() => { if (tip === 'hover') setTip(null); }}
      onFocus={e => { if (e.target.matches(':focus-visible')) setTip('focus'); }}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setTip(null); }}
    >
      <Link to="/replay" className={buttonClass('primary', 'md', 'min-w-0 max-[380px]:px-3')} aria-describedby={tipId}>
        Market Replay <Icon name="arrow" size={18} className="max-[380px]:hidden" />
      </Link>
      <button
        type="button"
        className="grid size-11 shrink-0 place-items-center rounded-full text-learn-text hover:bg-learn-tint"
        aria-label="What is Market Replay?"
        aria-describedby={tipId}
        onClick={() => setTip(tip === 'pinned' ? null : 'pinned')}
      >
        <Icon name="help" />
      </button>
      <div role="tooltip" id={tipId} hidden={!tip} className="absolute inset-x-0 top-full z-30 pt-2 lg:bottom-full lg:top-auto lg:pb-2 lg:pt-0">
        <p className="card p-4 text-caption font-bold text-ink-soft">
          Pick two past dates to see how an investment in virtual USD would have changed. No trades are made.
        </p>
      </div>
    </div>
  );
}

/** One registry row. Price/history come from the same cached requests
 * the Market watch table uses — no extra network calls. */
function ExploreRow({ instrument }: { instrument: CatalogInstrument }) {
  const { price, history } = useMarketData(instrument.id);
  const points = history.data?.history.points ?? [];
  const priceText = formatMarketUsd(price.data?.snapshot.decimalPrice);
  return (
    <div><Link
      to={`/explore/${instrument.id}`}
      className="flex flex-wrap items-center gap-3 border-b-2 border-line px-1 py-3 transition-colors hover:bg-surface"
    >
      <Coin symbol={instrument.symbol} />
      <span className="min-w-40 flex-1">
        <span className="block text-body font-extrabold leading-tight">{instrument.name}</span>
        <span className="block text-caption font-bold text-ink-soft">{instrument.symbol}</span>
      </span>
      <span className="hidden text-caption font-bold text-ink-soft lg:inline">{classificationLabel(instrument.classification)}</span>
      <span className="num max-w-full break-all text-num-table">
        {price.status === 'loading' ? <Skeleton className="ml-auto h-4 w-24" /> : priceText}
      </span>
      {history.status === 'loading' ? <Skeleton className="h-6 w-14" /> : <Chip change={instrument.replayEnabled ? dayChange(points) : null} />}
      {history.status === 'loading' ? <Skeleton className="h-6 w-14" /> : <Chip change={instrument.replayEnabled ? weekChange(points) : null} />}
      <Sparkline points={pointsInRange(points, '7D')} />
      <span className="btn btn-secondary btn-sm" aria-hidden="true">
        View chart
        <Icon name="arrow" size={14} />
      </span>
    </Link><MarketSources compact snapshot={price.data?.snapshot} history={history.data?.history} /></div>
  );
}

export function Explore() {
  const catalog = useMarketCatalog();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<(typeof filters)[number]['id']>('all');
  const [sort, setSort] = useState('catalog');

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    const result =
      catalog.data?.instruments.filter(
        item =>
          (category === 'all' || groups[item.classification] === category) &&
          `${item.name} ${item.symbol} ${classificationLabel(item.classification)}`.toLowerCase().includes(search)
      ) ?? [];
    return sort === 'name' ? [...result].sort((first, second) => first.name.localeCompare(second.name)) : result;
  }, [catalog.data, query, category, sort]);

  return (
    <>
      <header className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-x-6">
        <Eyebrow className="lg:col-span-2">Markets</Eyebrow>
        <h1 className="col-span-2 mt-2 text-display">Know what you’re looking at.</h1>
        <p className="col-span-2 mt-4 max-w-2xl text-body text-ink-soft lg:col-span-1">
          Eight different starting points. Explore their prices, history, and what each asset represents.
        </p>
        <ReplayEntry />
      </header>

      <Card className="mt-8 p-6">
        <div className="flex flex-wrap items-end gap-4">
          <label className="min-w-56 flex-1 text-caption font-extrabold text-ink-soft">
            Find an asset
            <input
              type="search"
              className="field mt-1"
              placeholder="Search by name or symbol"
              value={query}
              onChange={event => setQuery(event.target.value)}
              autoComplete="off"
            />
          </label>
          <label className="text-caption font-extrabold text-ink-soft">
            Order by
            <select className="field mt-1" value={sort} onChange={event => setSort(event.target.value)}>
              <option value="catalog">Asset group</option>
              <option value="name">Name: A to Z</option>
            </select>
          </label>
        </div>

        <fieldset className="mt-4 flex flex-wrap gap-2">
          <legend className="sr-only">Filter assets by group</legend>
          {filters.map(item => (
            <button
              key={item.id}
              type="button"
              className={cx('pill', category === item.id && 'pill-active')}
              aria-pressed={category === item.id}
              onClick={() => setCategory(item.id)}
            >
              {item.label}
            </button>
          ))}
        </fieldset>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-title">The asset registry</h2>
          <p className="num text-caption font-bold text-ink-soft" role="status">
            {catalog.status === 'ready'
              ? `${filtered.length} ${filtered.length === 1 ? 'asset' : 'assets'}`
              : catalog.status === 'loading'
                ? 'Loading assets'
                : 'Unavailable'}
          </p>
        </div>

        {catalog.status === 'loading' && (
          <div className="mt-4 space-y-2" aria-hidden="true">
            {[0, 1, 2, 3].map(index => (
              <Skeleton key={index} className="h-16 w-full" />
            ))}
          </div>
        )}

        {catalog.status === 'error' && (
          <div className="mt-4">
            <EmptyOrError
              title="Markets are taking a breather."
              message="We couldn’t reach the asset registry. Try again in a moment."
              retry={catalog.retry}
            />
          </div>
        )}

        {catalog.status === 'ready' &&
          (filtered.length ? (
            <ul className="mt-4 border-t-2 border-line">
              {filtered.map(instrument => (
                <li key={instrument.id}>
                  <ExploreRow instrument={instrument} />
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-4 rounded-control border-2 border-line bg-surface p-6 text-center">
              <h3 className="text-title">No assets match that.</h3>
              <p className="mt-1 text-caption font-bold text-ink-soft">Try another name, symbol, or asset group.</p>
              <Button
                variant="secondary"
                className="mt-4"
                onClick={() => {
                  setQuery('');
                  setCategory('all');
                }}
              >
                Clear search and filters
              </Button>
            </div>
          ))}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-caption text-ink-muted">
          <p className="inline-flex items-center gap-1">
            <Icon name="info" size={14} />
            Practice uses virtual USD and eligible reference prices. Charts show past observations.
          </p>
          {catalog.data && (
            <a
              className="inline-flex min-h-9 items-center px-1 font-bold text-brand-text underline underline-offset-2"
              href={catalog.data.attribution.url}
              target="_blank"
              rel="noreferrer"
            >
              {catalog.data.attribution.label}
            </a>
          )}
        </div>
      </Card>
    </>
  );
}
