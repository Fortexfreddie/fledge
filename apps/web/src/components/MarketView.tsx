import { historyPeriods, historyPlan, type HistoryRange } from '@fledge/contracts';
import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { formatMarketDate, type CatalogInstrument } from '../lib/market';
import { readablePrice } from '../lib/marketNumbers';
import { formatPercent, intervalName, largestStep, observedRange, seriesChange } from '../lib/marketView';
import { useMarketData } from '../lib/useMarketData';
import { PriceChart } from './PriceChart';
import { MarketSources } from './MarketSources';
import { HistoryTable } from './HistoryTable';
import { Button, Card, Chip, Coin, EmptyOrError, RangePill, Skeleton, StatTile } from './ui';

const ReplayGuessCard = lazy(() => import('./ReplayGuess').then(m => ({ default: m.ReplayGuessCard })));
const WhatIfCard = lazy(() => import('./LearningFeatures').then(m => ({ default: m.WhatIfCard })));
const ChartLearning = lazy(() => import('./ChartLearning').then(m => ({ default: m.ChartLearning })));
const periodNames: Record<HistoryRange, string> = {
  '15m': '15m', '30m': '30m', '1h': '1H', '4h': '4H', '12h': '12H',
  '1': '24H', '7': '7D', '30': '30D', '90': '90D', '365': '1Y'
};

export function ChartSkeleton() {
  return <div role="status" className="mt-4 text-caption text-ink-soft">
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">Loading price history…<Skeleton className="h-6 w-32" /></div>
    <div className="mt-2 flex h-[clamp(210px,38cqw,288px)] flex-col justify-evenly rounded-control bg-surface px-4">
      {[1, 2, 3, 4].map(n => <Skeleton key={n} className="h-1 w-full" />)}
    </div>
  </div>;
}

export function MarketView({ instrument, onAskWhy, className = '' }: {
  instrument: CatalogInstrument; onAskWhy: (question: string) => void; className?: string;
}) {
  const token = instrument.sourcePattern === 'solana-token';
  const location = useLocation();
  const navigate = useNavigate();
  const view = location.state?.market;
  const style = view?.style === 'line' || view?.style === 'candles' ? view.style as 'line' | 'candles' : token ? 'candles' : 'line';
  const periods = historyPeriods[instrument.sourcePattern];
  const availablePeriods = periods[style];
  const range = availablePeriods.find(option => option === view?.range) ?? historyPlan(instrument.sourcePattern)!.range;
  function update(nextRange: HistoryRange, variant: 'line' | 'candles') {
    setStudy(undefined);
    const options = periods[variant];
    const selected = options.find(option => option === nextRange) ?? options[0];
    void navigate({ search: location.search }, { replace: true, state: { ...location.state, market: { range: selected, style: variant } } });
  }
  const [guide, setGuide] = useState(() => {
    try { return window.localStorage.getItem('fledge.chart-guide.v1') === '1'; } catch { return false; }
  });
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [study, setStudy] = useState<{ data: NonNullable<typeof data>; style: 'line' | 'candles' }>();
  const studyButton = useRef<HTMLButtonElement>(null);
  const exitStudy = () => { setStudy(undefined); requestAnimationFrame(() => studyButton.current?.focus()); };
  useLayoutEffect(() => {
    if (expanded) dialog.current?.showModal();
  }, [expanded]);
  const coinBars = !token && style === 'candles';
  const { price, history } = useMarketData(instrument, range, true, coinBars);
  const snapshot = price.data?.snapshot, data = history.data?.history;
  const points = data?.points;
  const interval = data?.window?.intervalSeconds ?? historyPlan(instrument.sourcePattern, range, coinBars)!.intervalSeconds;
  const step = interval * 1000;
  const extremes = useMemo(() => points && observedRange(points), [points]);
  const comparable = instrument.classification !== 'tokenized-equity-exposure';
  const change = comparable && points ? seriesChange(points) : null;
  const jump = useMemo(() => comparable && points ? largestStep(points, step) : null, [comparable, points, step]);
  const attribution = history.data?.attribution ?? price.data?.attribution;
  const sent = useRef('');
  useEffect(() => {
    if (!jump || sent.current === jump.at) return;
    sent.current = jump.at;
    window.dispatchEvent(new CustomEvent('pip:big-move', { detail: { day: formatMarketDate(jump.at), asset: instrument.id } }));
  }, [jump, instrument.id]);
  useEffect(() => {
    const timer = window.setTimeout(() => window.dispatchEvent(new CustomEvent('pip:idle-chart')), 45000);
    const scrub = () => window.clearTimeout(timer);
    window.addEventListener('chart-scrubbed', scrub);
    return () => { scrub(); window.removeEventListener('chart-scrubbed', scrub); };
  }, []);
  const failed = price.status === 'error' && history.status === 'error';
  useEffect(() => {
    if (failed) window.dispatchEvent(new CustomEvent('pip:api-error'));
    const retry = () => { price.retry(); history.retry(); };
    window.addEventListener('pip:retry-requested', retry);
    return () => window.removeEventListener('pip:retry-requested', retry);
  }, [failed, range, coinBars]);

  const periodControls = <div className="chart-periods" role="group" aria-label="Chart period">
    {availablePeriods.map(option => <RangePill key={option} active={range === option} onClick={() => update(option, style)}>{periodNames[option]}</RangePill>)}
  </div>;
  const types = <div className="flex gap-1" role="group" aria-label="Chart type">
    {(['line', 'candles'] as const).map(option => <RangePill key={option} active={option === style} onClick={() => update(range, option)}>{option === 'line' ? 'Line' : 'Candles'}</RangePill>)}
  </div>;
  const partial = token && data && data.coverage.to && Date.parse(data.coverage.to) + step > Date.parse(data.retrievedAt);
  const plot = history.status === 'loading' ? <ChartSkeleton /> : !data ?
    <div className="mt-4"><EmptyOrError title="The chart needs a moment." message={history.error} retry={history.retry} /></div> : <>
      <PriceChart key={range} className="mt-3" points={data.points} symbol={instrument.symbol} intervalMs={step} retrievedAt={token ? data.retrievedAt : undefined}
        guide={guide} variant={style} marker={jump?.at} expanded={expanded} />
      {!!data.points.length && <p className="mt-2 text-caption text-ink-soft" role="status">
        {periodNames[range]} · {token || coinBars ? `${intervalName(interval)} candle ${token ? 'starts' : 'ends'}` : `~${intervalName(interval)} samples`} · {formatMarketDate(data.coverage.from)} – {formatMarketDate(data.coverage.to)}.
        {partial && ' Final candle still forming at retrieval.'} Coverage may be incomplete.{' '}
        {token ? 'GeckoTerminal selects the most liquid pool for this mint.' : 'CoinGecko coin-wide prices.'}
      </p>}
      {extremes && <HistoryTable key={`table-${range}`} instrument={instrument} history={data} period={periodNames[range]} />}
    </>;

  return <Card className={`min-w-0 p-4 [container-type:inline-size] [overflow-wrap:anywhere] sm:p-8 ${className}`}>
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-title">Your market view</h2>{periodControls}</div>
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <Coin symbol={instrument.symbol} size="lg" />
      <div className="min-w-0"><p className="text-body font-extrabold leading-tight">{instrument.name}</p><p className="text-caption text-ink-soft">{instrument.symbol}</p></div>
      <div className="ml-auto min-w-0 max-w-full text-right max-sm:ml-0">
        {price.status === 'loading' ? <span role="status"><span className="sr-only">Loading reference price</span><Skeleton className="h-10 w-40" /></span> :
          <p className="num text-num-md sm:text-num-lg" data-reference-price>{readablePrice(snapshot?.decimalPrice)}</p>}
        <p className="text-caption text-ink-soft">Reference · USD per {instrument.unitBasis === 'raw-token' ? 'raw token' : instrument.symbol}</p>
      </div>
    </div>
    {snapshot && <p className="mt-2 text-caption text-ink-soft">{snapshot.providerUpdatedAt ? `Provider updated ${formatMarketDate(snapshot.providerUpdatedAt)}` : `Retrieved ${formatMarketDate(snapshot.retrievedAt)} · update time unknown`}
      {snapshot.validationStatus === 'unvalidated' && ' · Source validation pending'}</p>}
    {price.status === 'error' && <div className="mt-2 text-caption text-ink-soft" role="alert">Reference unavailable. {price.error} <Button variant="secondary" size="sm" onClick={price.retry}>Retry price</Button></div>}
    <div className="mt-3 flex flex-wrap items-center gap-2 text-caption text-ink-soft">
      {types}
      {!study && data && comparable && <span className="flex flex-wrap items-center gap-2">First to last {token || coinBars ? 'close' : 'sample'} <Chip change={change} /></span>}
      {!study && <button ref={opener} type="button" className="btn btn-ghost btn-sm ml-auto" onClick={() => setExpanded(true)}>Expand chart</button>}
      {!study && data?.lessons?.[style] && <button type="button" ref={studyButton} className="inline-flex min-h-11 items-center font-extrabold text-brand-text underline" onClick={() => setStudy({ data, style })}>Learn from this chart</button>}
    </div>
    {!expanded && <div hidden={!!study}>{plot}</div>}
    {study && <Suspense fallback={<ChartSkeleton />}><ChartLearning lesson={study.data.lessons![study.style]!} history={study.data} instrument={instrument} candles={study.style === 'candles'} close={exitStudy} refresh={() => { exitStudy(); history.retry(); }} /></Suspense>}
    {!study && history.status !== 'loading' && !data?.lessons?.[style] && <div className="mt-3 text-caption text-ink-soft">
      {data && <p>Chart questions need a supported source and completed observations.</p>}
      <Link className="inline-flex min-h-11 items-center font-bold text-brand-text underline" to="/learn/portfolio/portfolio-demo">Try a recorded RAY chart instead</Link>
    </div>}
    <dialog ref={dialog} aria-label="Expanded historical chart" className="fixed inset-0 m-auto max-h-[94dvh] w-[96vw] max-w-6xl overflow-auto rounded-card bg-white p-4 text-ink [container-type:inline-size] backdrop:bg-ink/40 sm:p-7"
      onClose={() => { setExpanded(false); opener.current?.focus({ preventScroll: true }); }}>
      {expanded && <>
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-title">{instrument.name} · USD per {instrument.symbol}</h2>
          <Button variant="secondary" onClick={() => dialog.current?.close()}>Close chart</Button></div>
        <div className="mt-2 flex flex-wrap gap-3">{periodControls}{types}</div>
        {plot}
        {attribution && <a href={attribution.url} className="text-caption text-brand-text underline">{attribution.label}</a>}
      </>}
    </dialog>
    <MarketSources snapshot={snapshot} history={study?.data ?? data} />
    {!study && <>
    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-caption text-ink-soft">
      <button type="button" className="btn btn-ghost btn-sm" aria-pressed={guide} onClick={() => {
        setGuide(!guide);
        try { window.localStorage.setItem('fledge.chart-guide.v1', guide ? '0' : '1'); } catch { /* this visit only */ }
        if (!guide) window.dispatchEvent(new CustomEvent('chart-guide-opened'));
      }}>How to read this</button>
      {attribution && <a className="font-bold text-brand-text underline underline-offset-2" href={attribution.url} target="_blank" rel="noreferrer">{attribution.label}</a>}
    </div>
    {!comparable && <p className="mt-4 text-caption text-ink-soft">Tokenized equity exposure, not company shares. Splits and other unit changes are unverified. Practice and replay unavailable.</p>}
    {(extremes || instrument.replayEnabled) && <div className="mt-4 grid gap-3 sm:grid-cols-2">
      {extremes && <StatTile label="Observed low to high" value={`${readablePrice(extremes.low)} – ${readablePrice(extremes.high)}`} hint={`${token || coinBars ? 'Candle extremes' : 'Samples only'} in the displayed history.`} />}
      {comparable && <div className="rounded-control border-2 border-line bg-surface px-4 py-3 text-caption text-ink-soft">
        {points && extremes && <p>{points.length === 1 ? `One ${instrument.symbol} observation. A change needs two prices.` : `${instrument.symbol} moved from ${readablePrice(points[0]!.price)} to ${readablePrice(points.at(-1)!.price)} across ${points.length} ${token || coinBars ? 'candle readings' : 'samples'}.`}</p>}
        {instrument.replayEnabled && <>
          <p>Replay uses {token ? `completed daily closes from one fixed ${instrument.symbol}/USDC pool.` : 'coin-wide samples at 00:00 UTC.'}</p>
          <Link to={`/replay/${instrument.id}`} state={{ returnToChart: true }} className="inline-flex min-h-11 items-center font-extrabold text-brand-text underline">Open Market Replay Lab</Link>
        </>}
      </div>}
    </div>}
    {jump && <button type="button" className="mt-3 text-left text-caption font-bold text-learn-text underline" onClick={() => onAskWhy(`What might explain the ${instrument.symbol} move at ${formatMarketDate(jump.at)}?`)}>
      Marked move: {jump.percent < 0 ? 'down' : 'up'} {formatPercent(jump.percent)} between observations · {formatMarketDate(jump.at)}. Ask about it in your notebook.
    </button>}
    {points && points.length >= 2 && comparable && <Suspense fallback={<Skeleton className="mt-5 h-16" />}>
      <WhatIfCard points={points} symbol={instrument.symbol} className="mt-5" />
      {points.length >= 30 && <ReplayGuessCard key={range} points={points} intervalMs={step} retrievedAt={token ? data?.retrievedAt : undefined} symbol={instrument.symbol} className="mt-5" />}
    </Suspense>}
    </>}
  </Card>;
}
