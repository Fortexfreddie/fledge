import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import type { CatalogInstrument, MarketHistoryPoint } from '../lib/market';
import {
  dayLabel,
  formatAmount,
  formatCompactUsd,
  largestStep,
  pointsInRange,
  range24h,
  type RangeKey,
  seriesChange,
  volume24h
} from '../lib/marketView';
import { useMarketData } from '../lib/useMarketData';
import { useNearViewport } from '../lib/useNearViewport';
import { Icon } from './Icon';
import { PriceChart } from './PriceChart';
import { MarketSources } from './MarketSources';
const ReplayGuessCard = lazy(() => import('./ReplayGuess').then(m => ({ default: m.ReplayGuessCard })));
const WhatIfCard = lazy(() => import('./LearningFeatures').then(m => ({ default: m.WhatIfCard })));
import { Callout, Card, Chip, Coin, EmptyOrError, RangePill, Skeleton, StatTile } from './ui';
import { formatMarketDate, formatMarketUsd } from '../lib/market';

function StatTiles({ points }: { points: MarketHistoryPoint[] }) {
  const range = range24h(points);
  const volume = volume24h(points);
  if (!range && volume === null) return null;
  return (
    <div className="mt-5 grid gap-3 sm:grid-cols-2">
      {range && (
        <StatTile
          label="Observed 24h range"
          value={`${formatAmount(range.low)} – ${formatAmount(range.high)}`}
          hint="Returned prices in the final observed 24 hours, in USD."
        />
      )}
      {volume !== null && (
        <StatTile label="Latest daily volume" value={formatCompactUsd(volume)} hint="USD volume for the final returned daily observation." />
      )}
    </div>
  );
}

export function MarketView({
  instrument,
  onAskWhy,
  className = ''
}: {
  instrument: CatalogInstrument;
  onAskWhy: (question: string) => void;
  className?: string;
}) {
  const [range, setRange] = useState<RangeKey | 'available'>('available');
  const { ref: nearRef, near } = useNearViewport<HTMLDivElement>('0px');
  const [chartStyle, setChartStyle] = useState<'line' | 'candles'>(instrument.sourcePattern === 'solana-token' ? 'candles' : 'line');
  const [guideOpen, setGuideOpen] = useState(() => {
    try {
      return window.localStorage.getItem('fledge.chart-guide.v1') === '1';
    } catch {
      return false;
    }
  });
  const { price, history } = useMarketData(instrument.id);

  const allPoints = history.data?.history.points ?? [];
  const points = range === 'available' ? allPoints : pointsInRange(allPoints, range);
  const snapshot = price.data?.snapshot;
  const priceText = formatMarketUsd(snapshot?.decimalPrice);
  const change = instrument.replayEnabled ? seriesChange(points) : null;
  const jump = instrument.replayEnabled ? largestStep(points) : null;
  const jumpIndex = jump ? points.findIndex(point => point.at === jump.at) : -1;
  const jumpLeft = jumpIndex < 0 ? 50 : Math.min(82, Math.max(18, (jumpIndex / Math.max(1, points.length - 1)) * 100));
  const attribution = history.data?.attribution ?? price.data?.attribution;
  const hasCandleColumns = allPoints.some(point => point.open !== undefined);
  const bigMoveSentRef = useRef<string | null>(null);
  const scrubbedRef = useRef(false);
  const errorSentRef = useRef(false);

  useEffect(() => {
    if (jump && bigMoveSentRef.current !== `${instrument.id}:${jump.at}`) {
      bigMoveSentRef.current = `${instrument.id}:${jump.at}`;
      window.dispatchEvent(new CustomEvent('pip:big-move', { detail: { day: dayLabel(jump.at), asset: instrument.id } }));
    }
  }, [jump, instrument.id]);

  useEffect(() => {
    const onScrubbed = () => {
      scrubbedRef.current = true;
    };
    const onRetry = () => {
      price.retry();
      history.retry();
    };
    const timer = window.setTimeout(() => {
      if (!scrubbedRef.current) window.dispatchEvent(new CustomEvent('pip:idle-chart'));
    }, 45000);
    window.addEventListener('chart-scrubbed', onScrubbed);
    window.addEventListener('pip:retry-requested', onRetry);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('chart-scrubbed', onScrubbed);
      window.removeEventListener('pip:retry-requested', onRetry);
    };
  }, [instrument.id]);

  useEffect(() => {
    if (price.status === 'error' && history.status === 'error' && !errorSentRef.current) {
      errorSentRef.current = true;
      window.dispatchEvent(new CustomEvent('pip:api-error'));
    }
  }, [price.status, history.status]);

  const failed = price.status === 'error' && history.status === 'error';
  if (failed) {
    return (
      <Card className={`p-7 ${className}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-title">Your market view</h2>
        </div>
        <div className="mt-4">
          <EmptyOrError
            title="Markets are taking a breather."
            message="We couldn’t reach the market service. Your practice portfolio is safe."
            retry={() => {
              price.retry();
              history.retry();
            }}
          />
        </div>
      </Card>
    );
  }

  return (
    <Card className={`p-7 sm:p-8 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-title">Your market view</h2>
        <div className="flex items-center gap-1" role="group" aria-label="Chart period">
          {(['available', '1D', '7D', ...(instrument.sourcePattern === 'solana-token' ? ['1M' as const] : [])] as const).map(option => (
            <RangePill key={option} active={range === option} onClick={() => setRange(option)}>
              {option === 'available' ? 'Available' : option === '1M' ? '30D' : option}
            </RangePill>
          ))}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Coin symbol={instrument.symbol} size="lg" />
        <div className="min-w-0">
          <p className="text-body font-extrabold leading-tight">{instrument.name}</p>
          <p className="text-caption font-bold text-ink-soft">{instrument.symbol}</p>
        </div>
        <div className="ml-auto flex min-h-[83px] flex-wrap items-center gap-3 max-sm:basis-full sm:min-h-9">
          {price.status === 'loading' ? (
            <span role="status"><span className="sr-only">Loading reference price</span><Skeleton className="h-9 w-44 max-sm:w-[199px]" /></span>
          ) : (
            <p className="num max-w-full break-all text-num-lg" data-reference-price>{priceText}</p>
          )}
          <Chip change={change} className="min-w-24 justify-center" />
        </div>
      </div>
      <p className="mt-2 text-caption text-ink-soft">Reference price in USD per {instrument.unitBasis === 'raw-token' ? 'raw token unit' : instrument.unitBasis === 'native-SOL' ? 'native SOL' : 'coin'}. {instrument.validationStatus === 'unvalidated' ? 'Source validation pending.' : ''}</p>
      {price.status === 'error' && <div className="mt-3" role="alert"><p className="text-caption font-bold text-ink-soft">The reference price is unavailable. History is shown separately.</p><button type="button" className="btn btn-secondary btn-sm mt-2" onClick={price.retry}>Retry price</button></div>}
      {hasCandleColumns && <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Chart type">{(['line', 'candles'] as const).map(option => <RangePill key={option} active={chartStyle === option} onClick={() => setChartStyle(option)}>{option === 'line' ? 'Line' : 'Candles'}</RangePill>)}</div>}

      <div className="relative mt-4">
        {jump && (
          <div className="absolute top-0 z-10 -translate-x-1/2" style={{ left: `${jumpLeft}%` }}>
            <Callout onClick={() => onAskWhy(`Why did it jump on ${dayLabel(jump.at)}?`)}>Why the jump?</Callout>
          </div>
        )}
        {history.status === 'loading' ? (
          <div className="flex h-64 flex-col justify-between" role="status"><span className="sr-only">Loading price history</span>
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-4/5" />
            <Skeleton className="h-3 w-2/3" />
            <Skeleton className="h-3 w-full" />
          </div>
        ) : history.status === 'error' ? (
          <div className="mt-8">
            <EmptyOrError
              title="The chart needs a moment."
              message="We couldn’t load the price history. Your practice portfolio is safe."
              retry={history.retry}
            />
          </div>
        ) : (
          <PriceChart key={`${instrument.id}:${range}:${chartStyle}`} points={points} className="mt-2" guide={guideOpen} variant={chartStyle} />
        )}
      </div>

      {history.status === 'loading' && (
        <div aria-hidden="true">
          <div className="mt-5 grid min-h-[158px] gap-3 sm:min-h-[129px] sm:grid-cols-2">
            <Skeleton className="h-full min-h-[158px] sm:min-h-[129px]" />
            <Skeleton className="hidden h-full min-h-[129px] sm:block" />
          </div>
          <div className="mt-5 min-h-[322px] max-[400px]:min-h-[349px] sm:min-h-[222px]">
            <Skeleton className="h-full min-h-[322px] max-[400px]:min-h-[349px] sm:min-h-[222px]" />
          </div>
          <div className="mt-5 min-h-[447px] sm:min-h-[429px]">
            <Skeleton className="h-full min-h-[447px] sm:min-h-[429px]" />
          </div>
          <div className="mt-4 h-16">
            <Skeleton className="h-full" />
          </div>
        </div>
      )}

      {history.status === 'ready' && <StatTiles points={allPoints} />}

      {!instrument.replayEnabled && <p className="mt-4 text-caption text-ink-soft">Raw token prices only. Splits and other unit changes haven’t been verified for practice returns.</p>}
      {history.status === 'ready' && instrument.replayEnabled && (
        <div ref={nearRef}>
        {near ? (
          <Suspense fallback={<div className="mt-5 min-h-[322px] max-[400px]:min-h-[349px] sm:min-h-[222px]" aria-hidden="true"><Skeleton className="h-full min-h-[322px] max-[400px]:min-h-[349px] sm:min-h-[222px]" /></div>}>
            <WhatIfCard points={points} symbol={instrument.symbol} className="mt-5" />
          </Suspense>
        ) : (
          <div className="mt-5 min-h-[322px] max-[400px]:min-h-[349px] sm:min-h-[222px]" aria-hidden="true"><Skeleton className="h-full min-h-[322px] max-[400px]:min-h-[349px] sm:min-h-[222px]" /></div>
        )}
        {near ? (
          <Suspense
            fallback={
              <div className="mt-5 min-h-[447px] sm:min-h-[429px]" aria-hidden="true">
                <Skeleton className="h-full min-h-[447px] sm:min-h-[429px]" />
              </div>
            }
          >
            <ReplayGuessCard key={`${instrument.id}:${range}`} points={points} symbol={instrument.symbol} className="mt-5" />
          </Suspense>
        ) : (
          <div className="mt-5 min-h-[447px] sm:min-h-[429px]" aria-hidden="true">
            <Skeleton className="h-full min-h-[447px] sm:min-h-[429px]" />
          </div>
        )}
        </div>
      )}

      {history.status === 'ready' && (
        <details className="mt-4 rounded-control border-2 border-line bg-surface px-4 py-3">
          <summary className="inline-flex min-h-9 cursor-pointer items-center text-caption font-extrabold text-ink-soft">
            View price data <span className="num">({points.length} observations)</span>
          </summary>
          <div className="mt-3 max-h-64 overflow-auto" role="region" aria-label="Price history table" tabIndex={0}>
            <table className="w-full text-left text-caption">
              <caption className="sr-only">
                {instrument.name} observations in USD, UTC. Decimal values are preserved as returned.
              </caption>
              <thead>
                <tr className="text-eyebrow text-ink-soft">
                  <th scope="col" className="py-1 pr-3">Time</th>
                  {hasCandleColumns && <th scope="col" className="py-1 pr-3 text-right">Open</th>}
                  <th scope="col" className="py-1 pr-3 text-right">Price</th>
                  {hasCandleColumns && (
                    <>
                      <th scope="col" className="py-1 pr-3 text-right">High</th>
                      <th scope="col" className="py-1 pr-3 text-right">Low</th>
                      <th scope="col" className="py-1 text-right">Volume (USD)</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {points.map(point => (
                  <tr key={point.at} className="border-t-2 border-line">
                    <td className="py-1 pr-3">
                      <time dateTime={point.at}>{formatMarketDate(point.at)}</time>
                    </td>
                    {hasCandleColumns && <td className="num py-1 pr-3 text-right">{formatMarketUsd(point.open)}</td>}
                    <td className="num py-1 pr-3 text-right">{formatMarketUsd(point.price)}</td>
                    {hasCandleColumns && (
                      <>
                        <td className="num py-1 pr-3 text-right">{formatMarketUsd(point.high)}</td>
                        <td className="num py-1 pr-3 text-right">{formatMarketUsd(point.low)}</td>
                        <td className="num py-1 text-right">{formatMarketUsd(point.volume)}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-caption text-ink-muted">
            {history.data?.history.coverage.complete ? 'The source reports complete coverage.' : 'Coverage is incomplete.'} Empty intervals are not filled. Period controls select returned observations relative to the latest observation.
          </p>
        </details>
      )}
      <MarketSources snapshot={snapshot} history={history.data?.history} />

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-caption text-ink-muted">
        <span className="inline-flex items-center gap-1">
          <Icon name="lock" size={14} />
          {price.data?.tradeEnabled ? 'Reference price · virtual USD only' : 'Reference data · practice unavailable'}
        </span>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          aria-pressed={guideOpen}
          onClick={() => {
            const next = !guideOpen;
            setGuideOpen(next);
            try {
              window.localStorage.setItem('fledge.chart-guide.v1', next ? '1' : '0');
            } catch {
              // Storage unavailable: the toggle still works for this visit.
            }
            if (next) window.dispatchEvent(new CustomEvent('chart-guide-opened'));
          }}
        >
          How to read this
        </button>
        {attribution && (
          <a className="inline-flex min-h-9 items-center px-1 font-bold text-brand-text underline underline-offset-2" href={attribution.url} target="_blank" rel="noreferrer">
            {attribution.label}
          </a>
        )}
      </div>
    </Card>
  );
}
