import { useState } from 'react';
import { attribution, type FinancialReceipt, type PracticePreview, type Rules } from '@fledge/contracts';
import { assets } from '../lib/content';
import { formatMarketUsd } from '../lib/market';
import { displayValue } from '../lib/replay';
import { mapTradeError } from '../lib/trading';
import { usePractice } from './PracticeProvider';
import { Button } from './ui';

export const symbol = (id: string) => assets.find(asset => asset.id === id)?.symbol ?? id;
export const when = (iso: string) => new Date(iso).toLocaleString();
export const usd = (amount?: string | null) => amount == null ? 'Unavailable' : displayValue(amount);
export const percent = (amount?: string | null) => amount == null ? 'Unavailable' : displayValue(amount, false, 2);
export function Credit() {
  return <a href={attribution.url} target="_blank" rel="noreferrer" className="text-caption font-bold text-brand-text underline">{attribution.label}</a>;
}
export function RuleSummary({ rules }: { rules: Rules }) {
  return <p className="text-caption text-ink-soft">
    {rules.allowlist === null ? 'All eligible assets' : rules.allowlist.map(symbol).join(', ') || 'No assets allowed for buys'}
    {rules.maxBuyUsd ? ` · up to ${usd(rules.maxBuyUsd)} per buy` : ' · no buy limit'}
    {rules.maxAllocationPercent ? ` · ${rules.maxAllocationPercent}% per asset` : ' · no allocation limit'}
    {rules.lossThresholdUsd ? ` · pause at ${usd(rules.lossThresholdUsd)} loss` : ' · no loss threshold'}
  </p>;
}

export function Terms({ trade }: { trade: FinancialReceipt | PracticePreview }) {
  const quote = trade.snapshot, ticker = symbol(trade.instrumentId), buy = trade.action === 'buy';
  return <div className="space-y-2 text-caption [overflow-wrap:anywhere]">
    <p className="font-extrabold">{buy ? 'Spend' : 'Receive'} <span className="num">{formatMarketUsd(trade.amountUsd)}</span> in virtual USD</p>
    <p>{buy ? 'Buy' : 'Sell'} <span className="num">{trade.units} {ticker}</span> at <span className="num">{formatMarketUsd(trade.acceptedPrice)}</span> per unit.</p>
    <p>Cash after: <strong className="num">{usd(trade.resultingCash)}</strong></p>
    {!buy && <p>Realized gain or loss: <strong className="num">{usd(trade.realizedPnlUsd)}</strong></p>}
    {'position' in trade ? <>
      <p>Holding after: <strong className="num">{trade.position.units} {ticker}</strong></p>
      <p>Share of portfolio at review: {percent(trade.resultingAllocationPercent)}</p>
      {buy && <><p className="font-bold">{trade.approvalId ? 'Uses a one-time exception only if you confirm.' : 'Within your buy rules at review.'}</p><RuleSummary rules={trade.rules} /></>}
      <p>Review valid until <time dateTime={trade.expiresAt}>{when(trade.expiresAt)}</time>. The price stays fixed for this preview. Rules are checked again.</p>
    </> : <p>Simulated fill: <time dateTime={trade.filledAt}>{when(trade.filledAt)}</time></p>}
    {'receiptId' in trade && trade.approvalId && <p>One-time approval used.</p>}
    <p>{quote.mint ? 'Solana token aggregate' : quote.instrumentId === 'solana' ? 'Native SOL reference' : 'Coin-wide reference'} · <Credit /></p>
    <p>Provider update: {quote.providerUpdatedAt ? when(quote.providerUpdatedAt) : 'Unavailable'}<br />Retrieved: {when(quote.retrievedAt)}</p>
    <p>Practice only. No fees or slippage modeled.</p>
    <details><summary className="cursor-pointer py-2 font-extrabold text-brand-text">Exact amounts and source</summary>
      <div className="space-y-1 text-ink-soft">
        <p>Cash after: {trade.resultingCash} USD</p>
        {'position' in trade && <p>Remaining cost: {trade.position.remainingBasisUsd} USD</p>}
        {!buy && <p>Cost removed: {trade.basisRemovedUsd} USD · Realized: {trade.realizedPnlUsd} USD</p>}
        <p>Amount minus units × price: {trade.roundingResidualUsd} USD. Fractional buys round down, partial sales round up. Selling all uses exact units.</p>
        <p>{quote.sourceId} · {quote.unitBasisVersion}{quote.mint && ` · ${quote.mint}`}</p>
        {'receiptId' in trade && <p>Receipt: {trade.receiptId}</p>}
      </div>
    </details>
  </div>;
}

export function PracticeStatus() {
  const p = usePractice();
  const [message, setMessage] = useState('');
  async function recover() {
    setMessage('');
    try { if (p.pending) await p.confirm(); else await p.change(); }
    catch (error) { setMessage(mapTradeError(error)); }
  }
  return <>
    {p.error ? <div role="alert" className="my-3 text-caption text-ink-soft">{p.error} {p.client && <Button size="sm" variant="secondary" disabled={p.busy} onClick={() => void p.refresh()}>Refresh portfolio</Button>}</div> :
      !p.ready && <p role="status" className="my-3 text-caption">Checking your practice round…</p>}
    {(p.pending || p.retryChange) && <div role="status" className="my-3 space-y-2 text-caption">
      <p>The last {p.pending ? 'trade confirmation' : 'round change'} may have gone through. Retry the same request to check before continuing.</p>
      <Button variant="secondary" disabled={p.busy} onClick={() => void recover()}>{p.busy ? 'Checking…' : 'Retry original request'}</Button>
    </div>}
    {message && <p role="alert" className="text-caption text-loss">{message}</p>}
  </>;
}
