import { useState } from 'react';
import { Link } from 'react-router';
import { practiceNumeric, validateAmount } from '@fledge/simulation-core';
import type { PracticeRead } from '@fledge/contracts';
import { Icon } from './Icon';
import { AllocationBar, Button, ButtonLink, Card, Chip, Coin, cx } from './ui';
import { assets } from '../lib/content';
import { readablePrice } from '../lib/marketNumbers';
import { mapTradeError } from '../lib/trading';
import { usePractice } from './PracticeProvider';
import { Credit, percent, PracticeStatus, usd, when } from './PracticeDetails';

export function StartingBalance({ reset = false, onDone }: { reset?: boolean; onDone?: () => void }) {
  const p = usePractice();
  const [amount, setAmount] = useState('100');
  const [error, setError] = useState('');
  return <form onSubmit={async e => {
    e.preventDefault(); setError('');
    try { await p.change({ action: reset ? 'reset' : 'create', startingCash: validateAmount(amount, practiceNumeric) }); onDone?.(); }
    catch (err) { setError(mapTradeError(err)); }
  }}>
    <fieldset className="mt-4 min-w-0 space-y-3" disabled={p.busy || !p.ready || !!p.pending || p.retryChange}>
      <legend className="text-body font-extrabold">{reset ? 'Choose a new starting balance' : 'Choose your starting balance'}</legend>
      <div className="flex flex-wrap gap-2">{['25', '50', '100'].map(value => <button type="button" key={value} className={cx('pill', value === amount && 'pill-active')} aria-pressed={value === amount} onClick={() => setAmount(value)}>${value}</button>)}</div>
      <label className="block text-caption font-bold text-ink-soft">Starting balance in virtual USD
        <input className="field mt-1 block w-full min-w-0 max-w-xs" inputMode="decimal" value={amount} maxLength={10} onChange={e => setAmount(e.target.value)} />
      </label>
      <p className="text-caption text-ink-soft">{reset ? 'Your current round and holdings will be archived without a sale. Your rules carry over. The new balance starts a separate round.' : 'Use a preset or enter your own amount from $0.01 to $1,000,000. Practice dollars have no cash value.'}</p>
      {error && <p role="alert" className="text-caption text-loss">{error}</p>}
      <Button type="submit">{p.busy ? 'Saving…' : reset ? 'Confirm reset' : 'Start practice round'}</Button>
    </fieldset>
  </form>;
}

export function Holdings({ data, compact = false, readOnly = false }: { data: PracticeRead; compact?: boolean; readOnly?: boolean }) {
  const { positions, observation, round } = data;
  const held = positions.filter(pos => /[1-9]/.test(pos.units));
  if (!held.length) return <p className="mt-4 text-caption text-ink-soft">No assets held in this round.</p>;
  return <ul className="mt-4 border-t-2 border-line">{held.map(pos => {
    const id = pos.instrumentId, asset = assets.find(item => item.id === id)!;
    const mark = observation?.valuation.holdings.find(h => h.instrumentId === id);
    const quote = mark && observation?.snapshots.find(s => s.instrumentId === id);
    return <li key={id} className="border-b-2 border-line py-3 text-caption [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center gap-3">
        <Coin symbol={asset.symbol} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="font-extrabold leading-tight">{asset.name}</p>
          <p className="text-ink-soft">{mark?.allocationPercent != null ? `${percent(mark.allocationPercent)} of portfolio` : `${pos.units} ${asset.symbol}`}</p>
        </div>
        {round.status === 'active' && <p className="num font-extrabold">{usd(mark?.valueUsd)}</p>}
      </div>
      {!compact && <div className="mt-2 space-y-1 text-ink-soft">
        {mark?.allocationPercent != null && <p>Held: <span className="num">{pos.units} {asset.symbol}</span></p>}
        <p>Remaining cost: {usd(pos.remainingBasisUsd)}{pos.averageCostUsd && ` · Average cost: ${usd(pos.averageCostUsd)} per unit`}</p>
        <p>Realized: {usd(pos.realizedPnlUsd)}{round.status === 'active' && ` · Unrealized: ${usd(mark?.unrealizedPnlUsd)}`}</p>
        {round.status === 'active' && <p>Reference price: {readablePrice(quote?.decimalPrice)}</p>}
        <details><summary className="cursor-pointer py-2 font-extrabold text-brand-text">Exact amounts{quote && ' and times'}</summary>
          {quote && <p>Reference: {quote.decimalPrice} USD</p>}
          <p>Cost: {pos.remainingBasisUsd} USD{pos.averageCostUsd && ` · Average: ${pos.averageCostUsd} USD`}</p>
          {quote && <><p>Value: {mark?.valueUsd} USD</p><p>Provider update: {when(quote.providerUpdatedAt!)} · Retrieved: {when(quote.retrievedAt)}</p></>}
        </details>
        {!readOnly && round.status === 'active' && <Link className="inline-flex min-h-10 items-center font-extrabold text-brand-text underline" to={`/explore/${id}`}>Explore {asset.symbol} or practise a trade</Link>}
      </div>}
    </li>;
  })}</ul>;
}

export function PracticePortfolio({ className = '', showLink = true }: { className?: string; showLink?: boolean }) {
  const p = usePractice(), { data, observation } = p;
  const v = observation?.valuation, complete = v?.status === 'complete' ? v : null;
  return <Card className={`min-w-0 p-6 [overflow-wrap:anywhere] ${className}`}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-title">Practice portfolio</h2>
      <Chip>{data?.round.paused ? 'Buys paused' : p.guest ? 'This browser' : data?.round.guidedLinkId ? 'Guided practice' : 'Virtual USD'}</Chip>
    </div>
    <PracticeStatus />
    {data ? <>
      <p className="num mt-2 text-num-xl">{usd(complete?.totalValue)}</p>
      <p className="text-caption font-bold text-ink-soft">virtual USD · started with {usd(data.round.startingCash)}</p>
      {complete ? <div className="mt-4">
        {/* Only the decorative bar needs pixel proportions. */}
        <AllocationBar label={`${usd(data.round.cash)} available cash and ${usd(complete.holdingsValue)} in assets`} segments={[
          { key: 'cash', label: 'Available cash', value: Number(data.round.cash), className: 'bg-learn' },
          { key: 'assets', label: 'In assets', value: Number(complete.holdingsValue), className: 'bg-brand' }
        ].filter(segment => segment.value > 0)} />
      </div> : <p className="mt-3 text-caption font-bold text-ink-soft" role="status">Some prices are unavailable. Your units and cash are preserved. Totals, returns and new buys need fresh prices.</p>}
      <dl className="mt-3 flex flex-wrap justify-between gap-3">
        <div><dt className="flex items-center gap-1.5 text-caption font-bold text-ink-soft"><span className="size-2 rounded-full bg-learn" aria-hidden="true" />Available cash</dt>
          <dd className="num mt-0.5 text-num-md">{usd(data.round.cash)}</dd></div>
        <div><dt className="flex items-center gap-1.5 text-caption font-bold text-ink-soft"><span className="size-2 rounded-full bg-brand" aria-hidden="true" />In assets</dt>
          <dd className="num mt-0.5 text-num-md">{usd(complete?.holdingsValue)}</dd></div>
      </dl>
      <Holdings data={{ ...data, observation }} compact={showLink} />
      {observation && <p className="mt-3 text-caption text-ink-muted">Valued {when(observation.observedAt)} · <Credit /></p>}
      {!showLink && <>
        <details className="mt-2 text-caption text-ink-soft"><summary className="cursor-pointer py-2 font-extrabold text-brand-text">Exact cash and totals</summary>
          <p>Cash: {data.round.cash} USD</p>{complete && <p>Holdings: {complete.holdingsValue} USD · Total: {complete.totalValue} USD</p>}
        </details>
        <div className="mt-3 flex flex-wrap gap-2"><ButtonLink to="/explore">Explore markets</ButtonLink><Button variant="secondary" disabled={p.busy} onClick={() => void p.refresh()}>Refresh values</Button></div>
      </>}
    </> : p.ready && (showLink ? <p className="mt-3 text-body text-ink-soft">Choose a virtual starting balance. You can explore prices before deciding what to practise.</p> : <StartingBalance />)}
    {showLink && <ButtonLink to="/portfolio" variant="secondary" className="mt-4 w-full">{data ? 'View portfolio' : 'Set up practice'}<Icon name="arrow" size={16} /></ButtonLink>}
    <p className="mt-3 flex items-start gap-1 text-caption text-ink-muted"><Icon name="lock" size={14} className="mt-1 shrink-0" />
      {p.guest ? 'Saved only in this browser. Clearing data, private browsing or losing this device can erase guest rounds. Signing in keeps them separate.' : 'Simulation only. Practice dollars have no cash value.'}
    </p>
  </Card>;
}
