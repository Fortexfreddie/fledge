import { useMemo, useState } from 'react';
import type { MarketHistoryPoint } from '../lib/market';
import { formatPercent, seriesChange } from '../lib/marketView';
import { observedChange } from '../lib/marketNumbers';
import { estimateUnits, multiplyRatio } from '../lib/decimal';
import { formatUsd } from '../lib/model';
import { useLearning } from './LearningProvider';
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
          <span className="num font-extrabold text-ink">{units === '0' ? 'under 0.00000001' : units} {symbol}</span>. At the last observed price that is{' '}
          <span className="num font-extrabold text-ink">{value === '0.00' ? 'under $0.01' : formatUsd(value)}</span>{' '}
          (<span className={`font-extrabold ${pct < 0 ? 'text-loss' : 'text-gain'}`}>{pct > 0 ? '+' : pct < 0 ? '−' : '='} {formatPercent(pct)}</span>).
        </p>
      ) : (
        <p className="mt-3 text-caption font-bold text-ink-soft">Not enough prices in this range to try the maths.</p>
      )}
      <p className="mt-2 text-caption text-ink-muted">Practice maths on past prices. Not advice, not a forecast.</p>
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
      const pct = observedChange(atTime.price, points.at(-1)!.price);
      if (pct === null) continue;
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

