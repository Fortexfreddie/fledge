import { useMemo, useState } from 'react';
import type { MarketHistoryPoint } from '../lib/market';
import { formatPercent, seriesChange } from '../lib/marketView';
import { estimateUnits, multiplyRatio } from '../lib/decimal';
import { formatUsd } from '../lib/model';
import { useLearning } from './LearningProvider';
import { PriceChart } from './PriceChart';
import { Button, Card, cx } from './ui';

/** "What if I'd practiced with $10?" — display-only practice maths (5.1). */
export function WhatIfCard({
  points,
  symbol,
  className = ''
}: {
  points: MarketHistoryPoint[];
  symbol: string;
  className?: string;
}) {
  const [amount, setAmount] = useState('10');
  if (points.length < 2) return null;
  const first = points[0]!;
  const last = points.at(-1)!;
  const units = estimateUnits(amount, first.price);
  const value = multiplyRatio(amount, last.price, first.price);
  const pct = seriesChange(points);
  return (
    <Card className={`p-5 ${className}`}>
      <h3 className="text-title">What if you had practised with ${amount}?</h3>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Practice amount">
        {['10', '25', '50'].map(option => (
          <button
            key={option}
            type="button"
            className={cx('pill min-h-11', amount === option && 'pill-active')}
            aria-pressed={amount === option}
            onClick={() => setAmount(option)}
          >
            <span className="num">${option}</span>
          </button>
        ))}
      </div>
      {units && value && pct !== null ? (
        <p className="mt-3 text-body text-ink-soft">
          At the start of this range, <span className="num">${amount}.00</span> would have bought about{' '}
          <span className="num font-extrabold text-ink">{units} {symbol}</span>. At the latest price that is{' '}
          <span className="num font-extrabold text-ink">{formatUsd(value)}</span>{' '}
          (<span className={`font-extrabold ${pct < 0 ? 'text-loss' : 'text-gain'}`}>{pct >= 0 ? '▲' : '▼'} {formatPercent(pct)}</span>).
        </p>
      ) : (
        <p className="mt-3 text-caption font-bold text-ink-soft">Not enough prices in this range to try the maths.</p>
      )}
      <p className="mt-2 text-caption text-ink-muted">Practice maths on past prices. Not advice, not a forecast.</p>
    </Card>
  );
}

/** Replay-and-guess (5.2): hide the last 20%, guess, reveal. Never graded. */
export function ReplayGuessCard({
  points,
  symbol,
  className = ''
}: {
  points: MarketHistoryPoint[];
  symbol: string;
  className?: string;
}) {
  const { recordPrediction } = useLearning();
  const [guess, setGuess] = useState<'higher' | 'lower' | null>(null);
  const [finished, setFinished] = useState(false);
  const visibleCount = Math.ceil(points.length * 0.8);
  const visible = points.slice(0, visibleCount);
  const enough = points.length >= 30;

  if (!enough) return null;
  const lastVisible = visible.at(-1)!;
  const actualLast = points.at(-1)!;
  const actualHigher = Number(actualLast.price) > Number(lastVisible.price);
  const correct = guess !== null && (guess === 'higher') === actualHigher;

  const finish = () => {
    setFinished(true);
    recordPrediction();
  };

  return (
    <Card className={`p-5 ${className}`}>
      <h3 className="text-title">Replay and guess</h3>
      {guess === null ? (
        <>
          <p className="mt-2 text-caption font-bold text-ink-soft">
            Here is {symbol} with the last part hidden. When the line continues, will the price be higher or lower
            than where it stops?
          </p>
          <div className="mt-3">
            <PriceChart points={visible} />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" className="flex-1" onClick={() => setGuess('higher')}>
              Higher
            </Button>
            <Button type="button" variant="secondary" className="flex-1" onClick={() => setGuess('lower')}>
              Lower
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="mt-3">
            <PriceChart points={points} />
          </div>
          <p className="mt-3 text-body font-extrabold text-ink">
            {correct ? 'You called it — this time.' : 'Not this time.'}
          </p>
          <p className="mt-1 text-caption font-bold text-ink-soft">
            Prices are hard to predict, even for experts. The point is noticing how certain it felt before the reveal.
          </p>
          {finished ? (
            <p className="mt-3 text-caption font-extrabold text-brand-text">Finished — thank you for practising. Practice credit added.</p>
          ) : (
            <Button type="button" className="mt-3 w-full" onClick={finish}>
              Finish the exercise
            </Button>
          )}
        </>
      )}
    </Card>
  );
}

/** Resurfacing old reflections on an asset page (5.3). Never claims a cause. */
export function ResurfaceCard({
  instrumentId,
  points,
  className = ''
}: {
  instrumentId: string;
  points: MarketHistoryPoint[];
  className?: string;
}) {
  const { state } = useLearning();
  const [now] = useState(() => Date.now());
  const match = useMemo(() => {
    if (points.length < 2) return null;
    const ordered = [...state.reflections].reverse();
    for (const reflection of ordered) {
      if (reflection.instrumentId !== instrumentId) continue;
      const created = Date.parse(reflection.createdAt);
      if (now - created < 86400000) continue;
      const first = Date.parse(points[0]!.at);
      const last = Date.parse(points.at(-1)!.at);
      if (created < first || created > last) continue;
      const atTime = [...points].reverse().find(point => Date.parse(point.at) <= created);
      if (!atTime) continue;
      const thenPrice = Number(atTime.price);
      const latest = Number(points.at(-1)!.price);
      if (!thenPrice) continue;
      const pct = ((latest - thenPrice) / thenPrice) * 100;
      return { reflection, pct };
    }
    return null;
  }, [state.reflections, points, instrumentId, now]);

  if (!match) return null;
  const excerpt = match.reflection.text.length > 80 ? `${match.reflection.text.slice(0, 80)}…` : match.reflection.text;
  const day = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }).format(
    new Date(match.reflection.createdAt)
  );
  return (
    <Card className={`p-5 ${className}`}>
      <h3 className="text-title">A thought from {day}</h3>
      <p className="mt-2 text-caption font-bold text-ink-soft">
        On {day} you wrote “{excerpt}”. Since then the price is{' '}
        <span className={`font-extrabold ${match.pct < 0 ? 'text-loss' : 'text-gain'}`}>
          {match.pct >= 0 ? '▲' : '▼'} {formatPercent(match.pct)}
        </span>
        .
      </p>
      <Button
        type="button"
        variant="secondary"
        className="mt-3"
        onClick={() => window.dispatchEvent(new CustomEvent('reflection:focus'))}
      >
        Add a follow-up thought
      </Button>
    </Card>
  );
}

