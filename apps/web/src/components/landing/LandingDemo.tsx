import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ChartPieSlice, ClockCounterClockwise } from '@phosphor-icons/react';
import { useLearningRead } from '../CourseProvider';
import { Icon } from '../Icon';
import { Credit, PoolInfo } from '../ReplayHistory';
import { Button, ButtonLink, Coin } from '../ui';
import { poolExamples } from '../../lib/learningApi';
import { displayValue } from '../../lib/replay';

type Lesson = Awaited<ReturnType<typeof poolExamples>>;
const day = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

// The illustration and invitation refer to this specific, versioned exercise.
// Don't combine a different exercise or changed observations with a visitor's choice.
async function readLesson(signal: AbortSignal, initial?: Lesson) {
  const data = await poolExamples(signal, initial?.proposedUsd);
  const [first, second] = data.examples;
  if (data.proposedUsd !== '3' || data.limitPercent !== '25' || data.openingBuyUsd !== '20' || data.startingCashUsd !== '100'
    || first.instrument.id !== 'raydium' || second.instrument.id !== 'jupiter-exchange-solana'
    || data.examples.some(({ opening, comparison, before }, index) => {
      const expected = initial?.examples[index];
      return before.cashUsd !== '80' || opening.date !== '2026-12-05' || comparison.date !== '2026-12-06'
        || (expected && (opening.id !== expected.opening.id || comparison.id !== expected.comparison.id));
    })) throw new Error('Unexpected recorded exercise.');
  return data;
}

function Sources({ examples, attribution }: Lesson) {
  return <div className="fl-sources">
    <div><Credit attribution={attribution} /> <a href="https://www.geckoterminal.com/" target="_blank" rel="noreferrer">Source: GeckoTerminal</a></div>
    <details>
      <summary>See historical prices and sources</summary>
      <p>USD per token at the close of each UTC day, from two specific Solana pools. The exact last trade times are unknown. Cash here is virtual USD, not USDC.</p>
      {examples.map(({ instrument, opening, comparison, retrievedAt }) => <div key={instrument.id}>
        <a href={`https://www.geckoterminal.com/solana/pools/${instrument.source.pool}`} target="_blank" rel="noreferrer">{instrument.symbol}/USDC pool</a>
        {[opening, comparison].map(o => <p className="num" key={o.id}>{o.date}: ${o.priceUsd}</p>)}
        <p>Retrieved {retrievedAt}</p>
        {instrument.source.kind === 'pool-close' && <PoolInfo source={instrument.source} />}
      </div>)}
      <p>Portfolio figures are rounded for display. The simulation excludes fees and slippage.</p>
    </details>
  </div>;
}

function Comparison({ examples, amountUsd }: Lesson) {
  const value = amountUsd ? 'New share' : 'Value';
  const total = amountUsd ? 'Result' : 'With cash';
  return <table>
    <caption className="sr-only">{amountUsd ? 'Share of portfolio after the proposed purchase' : 'Value at the second close, before the proposed purchase'}, virtual USD</caption>
    <thead><tr><th scope="col">Asset</th><th scope="col">{value}</th><th scope="col">{total}</th></tr></thead>
    <tbody>{examples.map(({ instrument, before, decision }) => {
      const purchase = decision?.purchase;
      return <tr key={instrument.id}>
        <th scope="row"><span><Coin symbol={instrument.symbol} size="sm" /><span>{instrument.name} <span className="sr-only">({instrument.symbol})</span></span></span></th>
        <td className="num"><span aria-hidden="true">{value}</span>{!purchase ? displayValue(before.holdingValueUsd) : purchase.after ? displayValue(purchase.after.allocationPercent, false, 2) : 'Unavailable'}</td>
        {purchase ? <td className={purchase.allowed ? 'text-brand-text' : 'text-loss'}>
          <span aria-hidden="true">{total}</span>
          {purchase.allowed ? 'Fits' : purchase.after ? 'Over limit' : 'Not enough cash'}</td>
          : <td className="num"><span aria-hidden="true">{total}</span>{displayValue(before.portfolioValueUsd)}</td>}
      </tr>;
    })}</tbody>
  </table>;
}

function Unavailable({ retry }: { retry: () => void }) {
  return <div className="fl-unavailable">
    <p role="alert">The recorded comparison is unavailable. You can still try the first money lesson.</p>
    <Button variant="secondary" onClick={retry}><Icon name="refresh" size={18} />Try again</Button>
    <Link to="/learn/practice-money">Open the lesson</Link>
  </div>;
}

function Exercise({ initial }: { initial: Lesson }) {
  const [pick, setPick] = useState('');
  const read = useCallback((signal: AbortSignal) => readLesson(signal, initial), [initial]);
  const { data, error, reload } = useLearningRead(pick ? read : null);
  const feedback = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (data) feedback.current?.focus();
  }, [data]);
  const { opening, comparison } = initial.examples[0];
  const period = day.formatRange(new Date(opening.at), new Date(comparison.at));
  const fits = data?.examples.filter(e => e.decision?.purchase.allowed) ?? [];
  const result = fits.length === 1 ? `Only ${fits[0]!.instrument.symbol} fits.` : fits.length ? 'Both fit.' : 'Neither fits.';
  return <>
    <p className="fl-period"><ClockCounterClockwise size={19} weight="bold" aria-hidden="true" />Historical · {period} · Virtual USD</p>
    {data ? <>
      <h3 ref={feedback} tabIndex={-1}>{result} <span className="sr-only">You chose {pick}.</span></h3>
      <Comparison {...data} />
      <p className="fl-lesson">You picked <strong>{pick}</strong>. Both had enough cash. But the investment that grew more already took up more of its portfolio, leaving less room under the 25% limit.</p>
      <p className="fl-room">Most you could add: {data.examples.map(e => <strong className="num" key={e.instrument.id}>{e.instrument.symbol} {displayValue(e.decision!.maxAllowedBuyUsd)}</strong>)}</p>
      <ButtonLink to="/learn/three-dollars">Try the full challenge <Icon name="arrow" size={17} /></ButtonLink>
    </> : <>
      <h3>Where would another ${initial.proposedUsd} fit?</h3>
      <Comparison {...initial} />
      {error ? <Unavailable retry={reload} /> : <fieldset disabled={!!pick}>
        <legend>{pick ? 'Checking both portfolios…' : 'Pick one to see what happens.'}</legend>
        <div>{[...initial.examples.map(e => `${e.instrument.symbol} only`), 'Both', 'Neither'].map(choice =>
          <Button key={choice} variant="secondary" onClick={() => setPick(choice)}>{choice}</Button>)}</div>
      </fieldset>}
      <span role="status" className="sr-only">{pick && !error ? 'Checking both portfolios…' : ''}</span>
    </>}
    <Sources {...(data ?? initial)} />
  </>;
}

export function LandingDemo() {
  const { data, error, reload } = useLearningRead(readLesson);
  return <section className="fl-demo" id="challenge" tabIndex={-1} aria-labelledby="challenge-title">
    <div className="fl-wrap">
      <div className="fl-setup">
        <p className="fl-kicker"><Icon name="bolt" weight="fill" />The $3 challenge</p>
        <h2 id="challenge-title">You have $80 left. <span>Can you spend $3?</span></h2>
        <p>Imagine two $100 portfolios. In each, you invest $20 and keep $80 in virtual cash. The next day, prices change.</p>
        <p className="fl-rule"><ChartPieSlice size={34} weight="fill" aria-hidden="true" /><span><strong>Example rule:</strong> after a purchase, one investment can be at most 25% of the total, including cash.</span></p>
        <p className="fl-context">See what each $20 became using CoinGecko’s historical prices for two tokens on Solana: Raydium (RAY) and Jupiter (JUP).</p>
      </div>
      <div className="fl-sheet">
        {error ? <Unavailable retry={reload} /> : data ? <Exercise initial={data} /> : <p role="status">Loading the historical comparison…</p>}
      </div>
    </div>
  </section>;
}
