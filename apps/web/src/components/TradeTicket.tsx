import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { instrumentId, type PrivateBuyContent, type Restriction, type TradeCommand } from '@fledge/contracts';
import { ApiError } from '../lib/api';
import { familyError } from '../lib/family';
import { useFamily } from './FamilyProvider';
import { Impact } from './GuidedPractice';
import { practiceNumeric, validateAmount } from '@fledge/simulation-core';
import { capabilities } from '../lib/capabilities';
import { estimateUnits } from '../lib/decimal';
import type { CatalogInstrument } from '../lib/market';
import { readablePrice } from '../lib/marketNumbers';
import { describeDisabledReasons, mapTradeError, type Review } from '../lib/trading';
import { useMarketPrice } from '../lib/useMarketData';
import { Icon } from './Icon';
import { Credit, PracticeStatus, RuleSummary, Terms, usd, when } from './PracticeDetails';
import { usePractice } from './PracticeProvider';
import { Button, ButtonLink, Card, Chip, cx } from './ui';

export function TradeTicket({ instrument }: { instrument: CatalogInstrument }) {
  const { data } = usePractice();
  return <Ticket key={`${instrument.id}:${data?.round.roundId}`} instrument={instrument} />;
}

function Ticket({ instrument }: { instrument: CatalogInstrument }) {
  const practice = usePractice();
  const { data, client, ready, receipt, guest } = practice;
  const family = useFamily();
  const chosen = family.selection?.roundId === data?.round.roundId && family.selection?.asset === instrument.id ? family.selection : undefined;
  const [approval, setApproval] = useState(chosen?.approvalId);
  const [impact, setImpact] = useState<Restriction>();
  const [shared, setShared] = useState('');
  const [sent, setSent] = useState(false);
  const price = useMarketPrice(instrument.id);
  const [action, setAction] = useState<'buy' | 'sell'>('buy');
  const [amount, setAmount] = useState(chosen?.amount ?? '10');
  const [all, setAll] = useState(false);
  const [reason, setReason] = useState<PrivateBuyContent['reason'] | ''>('');
  const [note, setNote] = useState('');
  const [review, setReview] = useState<Review | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [, expire] = useState(0);
  const busy = useRef(false), heading = useRef<HTMLHeadingElement>(null);
  const preview = review?.preview;
  const round = data?.round;
  const position = data?.positions.find(p => p.instrumentId === instrument.id && /[1-9]/.test(p.units));
  const close = action === 'sell' && all;
  const available = capabilities.canReview(instrument, price.data);
  const blocked = pending || practice.busy || !!practice.pending || practice.retryChange || !ready;
  const currentReceipt = receipt?.instrumentId === instrument.id && (!ready || receipt.roundId === round?.roundId) ? receipt : null;
  const expired = preview && Date.now() >= Date.parse(preview.expiresAt);
  const changed = preview && (preview.roundId !== round?.roundId || preview.stateVersion !== round.stateVersion);
  const restriction = action === 'buy' ? round?.paused ? 'Buys are paused. Review your rules in Portfolio.' :
    data?.positions.some(p => /[1-9]/.test(p.units)) && practice.observation?.valuation.status !== 'complete' ? 'A holding price is missing. New buys need a complete valuation.' : '' :
    !position ? `You don’t hold any ${instrument.symbol} to sell.` : '';
  const quote = price.data?.snapshot.decimalPrice;
  const estimate = !close && available && quote && /^\d{1,7}(\.\d{1,2})?$/.test(amount) ? estimateUnits(amount, quote) : null;

  useEffect(() => {
    if (!preview) return;
    const timer = window.setTimeout(() => expire(n => n + 1), Math.max(0, Date.parse(preview.expiresAt) - Date.now() + 1));
    return () => window.clearTimeout(timer);
  }, [preview]);
  useEffect(() => {
    if (preview || currentReceipt || message) heading.current?.focus();
  }, [preview, currentReceipt, message]);

  useEffect(() => { if (chosen) family.clearSelection(); }, [chosen]);
  async function ask() {
    if (!impact?.canRequest || !family.client || busy.current || blocked) return;
    busy.current = true; setPending(true); setMessage('');
    try {
      await family.client.request(impact, shared);
      setShared(''); setImpact(undefined); setSent(true);
      void family.changed(false);
    } catch (err) {
      setMessage(err instanceof ApiError && ['INSUFFICIENT_CASH','PRICE_UNAVAILABLE','PRICE_STALE','VALUATION_INCOMPLETE'].includes(err.code) ? mapTradeError(err) : familyError(err));
      setImpact(undefined); void practice.refresh();
    } finally { busy.current = false; setPending(false); }
  }
  async function submit(approvalId = approval) {
    if (blocked || busy.current || !client || !data || !available || restriction) return;
    if (action === 'buy' && !reason) { setMessage('Choose a reason for this practice buy.'); return; }
    busy.current = true; setPending(true); setMessage('');
    try {
      const command: TradeCommand = { contractVersion: '1', action, instrumentId: instrumentId.parse(instrument.id), closePosition: close,
        ...(approvalId && action === 'buy' && { approvalId }),
        ...(!close && { amountUsd: validateAmount(amount, practiceNumeric) }),
        ...(action === 'buy' && reason && { privateContent: { reason, ...(note && { note }) } }) };
      const next = await client.preview(data, command);
      setReview(next); setImpact(undefined); setApproval(undefined);
      if (next.preview.stateVersion !== data.round.stateVersion) void practice.refresh();
    } catch (error) {
      setApproval(undefined); setImpact(undefined);
      if (error instanceof ApiError && error.impact && error.impact.roundId === data.round.roundId && error.impact.instrumentId === instrument.id) {
        setImpact(error.impact); heading.current?.focus(); return;
      }
      setMessage(mapTradeError(error));
      if (error && typeof error === 'object' && 'code' in error && ['LOSS_PAUSED', 'ROUND_CHANGED', 'REFRESH_REQUIRED', 'ROUND_ARCHIVED'].includes(String(error.code))) void practice.refresh();
    } finally { busy.current = false; setPending(false); }
  }
  async function confirm() {
    if (busy.current || blocked || !review || changed || expired || review.preview.instrumentId !== instrument.id) return;
    busy.current = true; setPending(true); setMessage('');
    try {
      const saved = await practice.confirm(review);
      if (saved) { setReason(''); setNote(''); setAll(false); }
    } catch (error) { setMessage(mapTradeError(error)); }
    finally { busy.current = false; setPending(false); setReview(null); }
  }

  return <div id="tour-trade">
    <Card className="min-w-0 p-6 [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-start gap-2">
        <Icon name="lock" size={20} className="mt-0.5 shrink-0 text-learn-text" />
        <div className="min-w-0 flex-1">
          <h2 className="text-title" tabIndex={-1} ref={heading}>Practice {instrument.symbol}</h2>
          <p className="mt-1 text-caption font-bold text-ink-soft">Virtual USD only · {guest ? 'saved in this browser' : round?.guidedLinkId ? 'guided practice' : ready ? 'your independent practice' : 'checking practice'}</p>
        </div>
        <Chip>Practice</Chip>
      </div>
      <PracticeStatus />
      {round?.guidedLinkId && <details className="mt-3 text-caption"><summary className="cursor-pointer py-2 font-bold text-brand-text">Agreed limits &amp; requests</summary><RuleSummary rules={round.rules} /><ButtonLink to="/family" variant="ghost">Family &amp; invitations</ButtonLink></details>}
      {message && !practice.pending && !currentReceipt && <p className="mt-3 text-caption font-bold text-loss" role="alert">{message}</p>}
      {sent ? <div className="mt-4 space-y-3 text-caption">
        <p role="status">Waiting for parent · No purchase made. Refresh Family to check the decision. Other permitted trades are still available.</p>
        <ButtonLink to="/family">View request</ButtonLink><Button variant="secondary" onClick={() => setSent(false)}>Change amount</Button>
      </div> : impact ? <fieldset disabled={pending} className="mt-4 min-w-0 space-y-3 text-caption">
        <h3 role="status" className="text-body font-extrabold">{usd(impact.amountUsd)} of {instrument.symbol} is outside your limits</h3>
        <Impact value={impact} />
        <details><summary className="min-h-11 cursor-pointer py-3 font-extrabold text-brand-text">Why isn’t cash enough?</summary>
          <p>Your cash is one check. Compare the whole holding after this buy with your limit, including cash in the total. A rising price can leave less room. An exception only gives permission: you still review a fresh price and confirm.</p>
          <ButtonLink to="/learn/portfolio" variant="ghost" size="sm">Explore my rules</ButtonLink>
        </details>
        <p>As prices move, your holdings and portfolio value change. This can change the amount that fits even when cash stays the same.</p>
        <ButtonLink to="/learn/three-dollars" variant="ghost" size="sm">Why did my limit change?</ButtonLink>
        {/[1-9]/.test(impact.maxAllowedBuyUsd) && <Button className="w-full" onClick={() => { setAmount(impact.maxAllowedBuyUsd); setImpact(undefined); }}>Try {usd(impact.maxAllowedBuyUsd)}</Button>}
        {impact.availableApprovalId ? <Button variant="secondary" onClick={() => void submit(impact.availableApprovalId!)}>Review with one-time approval</Button> : impact.canRequest ? <>
          <label className="block font-bold">Message shared with your parent (optional)<textarea className="field mt-1 w-full" maxLength={400} value={shared} onChange={e => setShared(e.target.value)} /></label>
          <p>Shares this financial example and message only. Your reason and note stay private. You still decide after approval.</p>
          <Button variant="secondary" onClick={() => void ask()}>{pending ? 'Checking…' : 'Request an exception'}</Button>
        </> : impact.outstanding ? <ButtonLink to="/family" variant="secondary">Check existing request</ButtonLink> : <p>No exception available under this agreement.</p>}
        <div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={() => setImpact(undefined)}>Change amount</Button>
          <Button variant="ghost" onClick={() => { setImpact(undefined); setNote(''); setShared(''); setReason(''); setAmount(''); }}>Cancel</Button></div>
      </fieldset> : currentReceipt && !approval ? <div className="mt-4 space-y-3">
        <h3 role="status" className="text-title">Practice {currentReceipt.action} recorded</h3>
        <Terms trade={currentReceipt} />
        <ButtonLink to="/portfolio" className="w-full">View portfolio</ButtonLink>
        <Button variant="secondary" className="w-full" onClick={() => { practice.dismiss(); setMessage(''); }}>New practice trade</Button>
      </div> : review && preview ? <div className="mt-4 space-y-3">
        <h3 className="text-title">Review practice {preview.action}</h3>
        <Terms trade={preview} />
        {changed || expired ? <p role="alert" className="text-caption font-bold text-loss">{changed ? 'The round or rules changed.' : 'This preview expired.'} Edit and review again.</p> : null}
        <Button className="w-full" disabled={blocked || expired || changed} onClick={() => void confirm()}>{pending ? 'Confirming…' : `Confirm practice ${preview.action}`}</Button>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={pending} onClick={() => setReview(null)}>Edit</Button>
          <Button variant="ghost" disabled={pending} onClick={() => { setReview(null); setNote(''); setReason(''); setAmount(''); setAll(false); }}>Cancel</Button>
        </div>
      </div> : !capabilities.canTrade(instrument) ? <p className="mt-4 text-caption text-ink-soft">{describeDisabledReasons(instrument.disabledReasons).join(' ')}</p> :
      ready && !round ? <div className="mt-4 space-y-3 text-caption"><p>Choose a starting balance in Portfolio before making a practice trade.</p><ButtonLink to="/portfolio" className="w-full">Start a practice round</ButtonLink></div> :
      round && <form className="mt-4" onSubmit={e => { e.preventDefault(); void submit(); }}>
        <fieldset disabled={blocked} className="min-w-0">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Buy or sell">
            {(['buy', 'sell'] as const).map(option => <button key={option} type="button" className={cx('pill min-h-11 flex-1', action === option && 'pill-active')} aria-pressed={action === option}
              onClick={() => { setAction(option); setApproval(undefined); setMessage(''); setAll(false); }}>Practice {option}</button>)}
          </div>
          <p className="num mt-3 text-caption font-bold">Available cash: {usd(round.cash)}</p>
          <p className="num text-caption text-ink-soft">Held: {position?.units ?? '0'} {instrument.symbol}</p>
          {action === 'sell' && position && <label className="mt-3 flex min-h-11 items-center gap-2 text-caption font-extrabold">
            <input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> Sell all {instrument.symbol}
          </label>}
          {!close && <>
            <label className="mt-4 block text-caption font-extrabold text-ink-soft">Amount in practice dollars
              <input className="field mt-1 block w-full min-w-0" inputMode="decimal" maxLength={10} value={amount} onChange={e => { setApproval(undefined); setAmount(e.target.value); }} />
            </label>
            <div className="mt-2 flex flex-wrap gap-2">{['5', '10', '25'].map(n => <button key={n} type="button" className={cx('pill', amount === n && 'pill-active')} aria-pressed={amount === n} onClick={() => { setApproval(undefined); setAmount(n); }}>${n}</button>)}</div>
          </>}
          {action === 'buy' && <>
            {approval && <p className="mt-2 text-caption">One-time approval selected. Review the latest price before deciding.</p>}
            <label className="mt-4 block text-caption font-extrabold text-ink-soft">{round.guidedLinkId ? 'Your private reason' : 'Why are you practising this buy?'}
              <select className="field mt-1 block w-full min-w-0" value={reason} onChange={e => setReason(e.target.value as typeof reason)}>
                <option value="">Choose a reason</option><option value="learn">I want to learn how it works</option>
                <option value="understand-business">I want to understand the business</option><option value="diversify">I’m spreading practice money out</option><option value="other">Another reason</option>
              </select>
            </label>
            <label className="mt-3 block text-caption font-extrabold text-ink-soft">Private note (optional)
              <textarea rows={2} maxLength={1000} className="field mt-1 block w-full min-w-0" value={note} onChange={e => setNote(e.target.value)} />
            </label>
          </>}
          {available && price.data ? <div className="mt-3 text-caption text-ink-soft">
            <p>Reference: <span className="num">{readablePrice(quote)}</span>{estimate && /[1-9]/.test(estimate) ? ` · about ${estimate} ${instrument.symbol} (estimate)` : ''}</p>
            <details><summary className="cursor-pointer py-2 font-extrabold text-brand-text">Price source and times</summary>
              <p>Exact reference: {quote} USD</p>
              <Credit /><p>Provider update: {when(price.data.snapshot.providerUpdatedAt!)}<br />Retrieved: {when(price.data.snapshot.retrievedAt)}</p>
            </details>
          </div> : <div className="mt-3 text-caption text-ink-soft">
            <p role="status">{price.status === 'loading' ? 'Checking the reference price…' : 'No eligible price right now. Try again later.'}</p>
            {price.status !== 'loading' && <Button size="sm" variant="secondary" className="mt-2" onClick={price.retry}>Check price again</Button>}
          </div>}
          {restriction && <p role="status" className="mt-3 text-caption font-bold text-ink-soft">{restriction}</p>}
          <Button className="mt-4 w-full" type="submit" disabled={!available || !!restriction || blocked}>{pending ? 'Checking…' : 'Review practice trade'}</Button>
        </fieldset>
        <ButtonLink to="/portfolio" variant="ghost" size="sm" className="mt-2">View portfolio</ButtonLink>
      </form>}
    </Card>
  </div>;
}

export function TradeDrawer({ instrument, onClose }: { instrument: CatalogInstrument; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  // Close while the dialog is still in the document so the browser can
  // restore the market row's focus on Escape, backdrop and Close.
  useLayoutEffect(() => {
    const panel = dialog.current!;
    panel.showModal();
    return () => panel.close();
  }, []);
  return createPortal(<dialog ref={dialog} aria-label={`Practice trading ${instrument.name}`} onCancel={onClose}
    className="fixed inset-y-0 right-0 ml-auto h-full max-h-full w-full max-w-md overflow-y-auto bg-transparent p-4 text-ink backdrop:bg-ink/40"
    onClick={e => { if (e.target === dialog.current) onClose(); }}>
    <div className="mb-2 flex justify-end"><Button variant="secondary" size="sm" onClick={onClose}><Icon name="close" size={16} />Close</Button></div>
    <TradeTicket instrument={instrument} />
  </dialog>, document.body);
}
