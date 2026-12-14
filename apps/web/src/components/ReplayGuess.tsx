import { useMemo, useState } from 'react';
import { scaledPrice } from '../lib/marketNumbers';
import type { MarketHistoryPoint } from '../lib/market';
import { useLearning } from './LearningProvider';
import { PriceChart } from './PriceChart';
import { Button, Card } from './ui';

/** Replay-and-guess (Phase 5.2, code-split in Phase A4): hide the last 20%, guess, reveal. Never graded. */
export function ReplayGuessCard({
  points,
  symbol,
  intervalMs,
  retrievedAt,
  className = ''
}: {
  points: MarketHistoryPoint[];
  symbol: string;
  intervalMs?: number;
  retrievedAt?: string;
  className?: string;
}) {
  const { recordPrediction } = useLearning();
  const [guess, setGuess] = useState<'higher' | 'lower' | null>(null);
  const [finished, setFinished] = useState(false);
  const visibleCount = Math.ceil(points.length * 0.8);
  const visible = useMemo(() => points.slice(0, visibleCount), [points, visibleCount]);
  const enough = points.length >= 30;

  if (!enough) return null;
  const lastVisible = visible.at(-1)!;
  const actualLast = points.at(-1)!;
  const difference = scaledPrice(actualLast.price) - scaledPrice(lastVisible.price);
  const actualHigher = difference > 0n;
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
            <PriceChart compact points={visible} symbol={symbol} intervalMs={intervalMs} retrievedAt={retrievedAt} />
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
            <PriceChart compact points={points} symbol={symbol} intervalMs={intervalMs} retrievedAt={retrievedAt} />
          </div>
          <p className="mt-3 text-body font-extrabold text-ink">
            {difference === 0n ? 'The last price was unchanged.' : correct ? 'You called it — this time.' : 'Not this time.'}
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
