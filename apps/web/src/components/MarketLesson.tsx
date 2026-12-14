import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { getDaily, gradeDaily, poolExamples, type LearningCard } from '../lib/learningApi';
import { displayValue, replayAmount } from '../lib/replay';
import { BackLink, CommandError, CourseHeading, courseLink, Quiz, ReadStatus } from './CourseControls';
import { useLearningCommand, useLearningRead } from './CourseProvider';
import { Credit, PoolInfo } from './ReplayHistory';
import { Button, ButtonLink, Card, Coin, Eyebrow } from './ui';

type Comparison = Awaited<ReturnType<typeof poolExamples>>;
type Evidence = Awaited<ReturnType<typeof getDaily>>['examples'][number];

export function Daily() {
  const { data, error, reload } = useLearningRead(getDaily);
  const [result, setResult] = useState<Awaited<ReturnType<typeof gradeDaily>>>();
  const { run, locked, failure } = useLearningCommand('public');
  return <div className="mx-auto max-w-3xl [overflow-wrap:anywhere]">
    <BackLink>Back to Learn</BackLink>
    <CourseHeading>Compare recent price moves</CourseHeading>
    <Card className="mt-4 space-y-3 p-5 sm:p-6">
      {error ? <>
        <p role="alert">We couldn’t get two matching completed days for both markets. Try again later or use the recorded December challenge.</p>
        <Button variant="secondary" onClick={reload}>Try again</Button>
      </> : !data ? <ReadStatus reload={reload} /> : <>
        <Eyebrow>Daily practice · {data.date} UTC</Eyebrow>
        <p>Compare two Solana pools. A $1 move from $10 is 10%, but the same move from $100 is only 1%. Look at the change relative to the starting price.</p>
        <table className="w-full table-fixed text-left text-caption"><caption className="mb-2 text-left font-bold">Completed daily closes · USD per token</caption>
          <thead><tr><th>Market</th><th>{data.examples[0]!.opening.date}</th><th>{data.examples[0]!.comparison.date}</th></tr></thead>
          <tbody>{data.examples.map(e => <tr className="num border-t-2 border-line" key={e.instrument.id}><th className="py-3" scope="row">{e.instrument.symbol}/USDC</th><td>{displayValue(e.opening.priceUsd,true,6)}</td><td>{displayValue(e.comparison.priceUsd,true,6)}</td></tr>)}</tbody>
        </table>
        <EvidenceDetails {...data} />
        <p className="text-caption text-ink-soft">Prices shown rounded. One shared example per UTC day. No XP or saved attempt.</p>
        {result?.correct ? <p className="font-bold" tabIndex={-1} ref={node => { node?.focus(); }} role="status">That’s right. {result.feedback}</p> :
          <Quiz key={data.ticket} question={{ id: 'daily', kind: 'single-choice', prompt: data.prompt, choices: data.choices }} locked={locked || !!failure} feedback={result?.feedback}
            answer={choice => void run(signal => gradeDaily(data.ticket, choice, signal), value => setResult(value))} />}
        <CommandError failure={failure} />
        {failure && !failure.retry && <Button onClick={() => window.location.reload()}>Open a fresh question</Button>}
      </>}
      <div><ButtonLink variant="secondary" to="/learn/three-dollars">Recorded $3 challenge</ButtonLink></div>
      <Link className={courseLink} to="/replay">Explore Market Replay</Link>
    </Card>
  </div>;
}

function EvidenceDetails({ examples, attribution }: { examples: Evidence[]; attribution: Comparison['attribution'] }) {
  return <div className="text-caption text-ink-soft [overflow-wrap:anywhere]">
    <Credit attribution={attribution} /> · <a className={courseLink} href="https://www.geckoterminal.com/" target="_blank" rel="noopener noreferrer">Source: GeckoTerminal</a>
    <details><summary className={courseLink}>Exact prices and Solana pools</summary>
      <p>USD per token at the end of each UTC day. The pool pairs a token with USDC. Your cash is virtual USD, not USDC.</p>
      {examples.map(({ instrument, retrievedAt, opening, comparison }) => <div key={instrument.id} className="my-3 border-t-2 border-line pt-3">
        <strong>{instrument.symbol}/USDC</strong>
        {[opening, comparison].map(o => <p key={o.id} className="num">{o.date}: ${o.priceUsd} · ends {o.periodEnd}</p>)}
        <p>Retrieved {retrievedAt}</p>
        {instrument.source.kind === 'pool-close' && <><PoolInfo source={instrument.source} />
          <a className={courseLink} href={`https://www.geckoterminal.com/solana/pools/${instrument.source.pool}`} target="_blank" rel="noopener noreferrer">View {instrument.symbol} pool</a></>}
      </div>)}
    </details>
  </div>;
}

function Compare({ data }: { data: Comparison }) {
  return <>
    <div className="mt-4 grid min-w-0 gap-5 sm:grid-cols-2 sm:gap-8">
      {data.examples.map(({ instrument, before, initial, decision }) => <section key={instrument.id} className="min-w-0 border-t-2 border-line pt-4">
        <h3 className="flex flex-wrap items-center gap-2 text-title"><Coin symbol={instrument.symbol} />{instrument.symbol}/USDC</h3>
        <dl className="mt-3 space-y-2 text-caption font-bold">
          {[[`Dec 5 · ${instrument.symbol}`, initial.holdingValueUsd], [`Dec 6 · ${instrument.symbol}`, before.holdingValueUsd], ['Cash', before.cashUsd], ['Dec 6 total', before.portfolioValueUsd]].map(([label, amount]) => <div key={label} className="flex flex-wrap justify-between gap-1"><dt>{label}</dt><dd className="num">{displayValue(amount!)}</dd></div>)}
        </dl>
        {decision && <div className="mt-3 rounded-control bg-surface p-3 text-caption font-bold">
          <p className="text-body font-extrabold">{displayValue(data.amountUsd!)} · {decision.purchase.allowed ? 'Fits' : decision.purchase.after ? 'Over the limit' : 'Not enough cash'}</p>
          {decision.purchase.after && <p>New share: {displayValue(decision.purchase.after.allocationPercent, false)}</p>}
          <p>Most that fits: <strong>{displayValue(decision.maxAllowedBuyUsd)}</strong></p>
        </div>}
      </section>)}
    </div>
    <EvidenceDetails {...data} />
  </>;
}

export function PoolLesson({ card, reveal, children }: { card: LearningCard; reveal: boolean; children?: ReactNode }) {
  const [amount, setAmount] = useState('3');
  const [submitted, setSubmitted] = useState('3');
  const [show, setShow] = useState(reveal);
  const load = useCallback((signal: AbortSignal) => poolExamples(signal, reveal ? submitted : undefined), [reveal, submitted]);
  const query = useLearningRead(load);
  const data = query.data;
  const valid = replayAmount.safeParse(amount).success;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (reveal && data) {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'start' });
    }
  }, [reveal, data]);
  return <div className="grid min-w-0 items-start gap-5 lg:grid-cols-3">
    <Card className="min-w-0 p-5 sm:p-6 lg:col-span-2">
    <h2 className="text-title">{card.title}</h2>
    <p className="mt-2 text-body text-ink-soft">{card.story}</p>
    <p className="mt-3 text-caption font-bold">Dec 5–6, 2026 · Recorded historical prices · Simulated investments</p>
    {!show && !reveal ? <Button className="mt-4" onClick={() => { setShow(true); requestAnimationFrame(() => heading.current?.focus()); }}>See what changed</Button> : <>
      <h3 ref={heading} tabIndex={-1} className="mt-4 scroll-mt-24 text-body font-extrabold">{reveal ? `Would ${displayValue(submitted)} fit under the 25% rule?` : 'You didn’t trade. The same units now have different values.'}</h3>
      {data ? <Compare data={data} /> : <ReadStatus {...query} />}
      {data && reveal && <>
        <p className="mt-2 text-body">{card.note}</p>
        <details><summary className={courseLink}>How the limit works</summary>
          <p className="text-caption">Divide the new holding by cash plus holdings after the purchase. Compare that share with {data.limitPercent}%. Buying moves money out of cash; it doesn’t increase the total.</p>
          {data.examples.map(e => <p key={e.instrument.id} className="num mt-2 text-caption">{e.instrument.symbol}: {e.decision?.purchase.after ? `${displayValue(e.decision.purchase.after.holdingValueUsd)} ÷ ${displayValue(e.decision.purchase.after.portfolioValueUsd)} ≈ ${displayValue(e.decision.purchase.after.allocationPercent, false)}` : 'Insufficient cash'}</p>)}
          <p className="mt-2 text-caption">Amounts shown are rounded. Checks use unrounded values with units rounded down to 12 places, without fees or slippage.</p>
        </details>
        <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); if (valid) setSubmitted(amount); }}>
          <label className="min-w-0 flex-1 text-caption font-bold">Try another amount (virtual USD)<input inputMode="decimal" className="field mt-1" value={amount} maxLength={10} onChange={e => setAmount(e.target.value)} /></label>
          <Button type="submit" variant="secondary" disabled={!valid}>Compare</Button>
        </form>
        {!valid && <p role="alert" className="mt-2 text-caption">Enter $0.01 to $1,000,000 in whole cents.</p>}
        <p role="status" className="mt-2 text-caption text-ink-soft">Showing {displayValue(submitted)}. You can also keep the cash.</p>
      </>}
    </>}
    </Card>
    {(show || reveal) && children && <Card className="min-w-0 p-5 sm:p-6">{data || reveal ? children : 'Loading the comparison…'}</Card>}
  </div>;
}
