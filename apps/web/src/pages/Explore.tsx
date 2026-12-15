import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { classificationLabel, type Classification } from '../lib/market';
import { useMarketCatalog } from '../lib/useMarketData';
import { Icon } from '../components/Icon';
import { MarketRows } from '../components/MarketWatch';
import { Button, Card, EmptyOrError, Eyebrow, Skeleton, buttonClass, cx } from '../components/ui';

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
  { id: 'solana', label: 'Solana ecosystem' },
  { id: 'replay', label: 'Replay available' }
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

export function Explore() {
  const catalog = useMarketCatalog();
  const location = useLocation();
  const navigate = useNavigate();
  const [preferences, setPreferences] = useState(() => ({ query: '', category: 'all', sort: 'catalog', ...location.state }) as { query: string; category: string; sort: string });
  const { query, category, sort } = preferences;
  const update = (changes: Partial<typeof preferences>) => {
    const next = { ...preferences, ...changes };
    setPreferences(next);
    void navigate('/explore', { replace: true, state: next });
  };

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    const result =
      catalog.data?.instruments.filter(
        item =>
          item.browseEnabled && (category === 'all' || groups[item.classification] === category || (category === 'replay' && item.replayEnabled)) &&
          `${item.name} ${item.symbol} ${item.id} ${classificationLabel(item.classification)}`.toLowerCase().includes(search)
      ) ?? [];
    if (sort === 'name') return result.sort((first, second) => first.name.localeCompare(second.name));
    if (search && sort === 'catalog') {
      const exact = (symbol: string) => Number(symbol.toLowerCase() === search);
      return result.sort((a, b) => exact(b.symbol) - exact(a.symbol));
    }
    return result;
  }, [catalog.data, query, category, sort]);

  return (
    <>
      <header className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-x-6">
        <Eyebrow className="lg:col-span-2">Markets</Eyebrow>
        <h1 className="col-span-2 mt-2 text-heading sm:text-display">Know what you're looking at.</h1>
        <p className="col-span-2 mt-4 max-w-2xl text-body text-ink-soft lg:col-span-1">
          Explore prices and charts, then pick two past dates to see how the same holding changed.
        </p>
        <ReplayEntry />
      </header>

      <Card className="mt-8 min-w-0 p-4 sm:p-6">
        <div className="flex flex-wrap items-end gap-4">
          <label className="min-w-0 flex-1 basis-56 text-caption font-extrabold text-ink-soft">
            Find an asset
            <input
              type="search"
              className="field mt-1"
              placeholder="Search by name or symbol"
              value={query}
              onChange={event => update({ query: event.target.value })}
              autoComplete="off"
            />
          </label>
          <label className="min-w-0 max-w-full text-caption font-extrabold text-ink-soft">
            Order by
            <select className="field mt-1" value={sort} onChange={event => update({ sort: event.target.value })}>
              <option value="catalog">Asset group</option>
              <option value="name">Name: A to Z</option>
              <option value="price">USD price: highest first</option>
              <option value="day">24h change: highest first</option>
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
              onClick={() => update({ category: item.id })}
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
            <MarketRows instruments={filtered} sort={sort} />
          ) : (
            <div className="mt-4 rounded-control border-2 border-line bg-surface p-6 text-center">
              <h3 className="text-title">No assets match that.</h3>
              <p className="mt-1 text-caption font-bold text-ink-soft">Try another name, symbol, or asset group.</p>
              <Button
                variant="secondary"
                className="mt-4"
                onClick={() => update({ query: '', category: 'all' })}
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
