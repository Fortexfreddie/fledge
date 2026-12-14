import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { FamilyLink, GuidedAction, GuidedPractice, GuidedRequest, Restriction } from '@fledge/contracts';
import { familyError, type FamilyClient } from '../lib/family';
import { displayValue } from '../lib/replay';
import { useFamily } from './FamilyProvider';
import { Guardrails, Summary } from './Guardrails';
import { Credit, symbol, Terms, usd, when } from './PracticeDetails';
import { Holdings } from './PracticePortfolio';
import { Button, ButtonLink, Chip } from './ui';

export function Impact({ value: i }: { value: Restriction }) {
  const name = symbol(i.instrumentId);
  return <div className="space-y-2 text-caption [overflow-wrap:anywhere]">
    {i.breaches.includes('ASSET_ALLOWLIST') && <p><strong>{name} is excluded from new purchases.</strong> Only a rule change can allow it.</p>}
    {i.breaches.includes('MAX_BUY') && <p><strong>{usd(i.overByUsd)} above the agreed purchase limit</strong> of {usd(i.rules.maxBuyUsd)}.</p>}
    {i.breaches.includes('MAX_ALLOCATION') && <p><strong>Over the {i.rules.maxAllocationPercent}% per-asset limit.</strong></p>}
    <p>{usd(i.heldUsd)} in {name} out of {usd(i.totalValue)} including cash. This buy would change its share from {displayValue(i.allocationPercent, false)} to <strong>{displayValue(i.resultingAllocationPercent, false)}</strong>.</p>
    <p>Cash: {usd(i.cash)} → {usd(i.resultingCash)}. Up to {usd(i.maxAllowedBuyUsd)} fits all rules at this price.</p>
    <details><summary className="cursor-pointer py-2 font-bold text-brand-text">Price and exact impact</summary>
      <p>${i.price.decimalPrice} per {name}. Provider update: {i.price.providerUpdatedAt ? when(i.price.providerUpdatedAt) : 'Unavailable'}. Retrieved: {when(i.price.retrievedAt)}.</p>
      <p>Would hold {i.resultingUnits} {name} · {i.resultingAllocationPercent}% of the portfolio. Rules use the unrounded share.</p>
    </details>
    <Credit />
  </div>;
}

const statuses = { pending: 'Waiting for parent', approved: 'Approved', declined: 'Declined', cancelled: 'Cancelled',
  expired: 'Expired', invalidated: 'No longer applicable', used: 'Used' };
type Send = (action: GuidedAction | 'unlink') => void;

function Request({ request: r, data, send }: { request: GuidedRequest; data: GuidedPractice; send: Send }) {
  const { choose } = useFamily();
  const [message, setMessage] = useState('');
  const learner = data.role === 'learner';
  const { amountUsd, instrumentId } = r.impact;
  const active = r.status === 'pending' || r.status === 'approved';
  const scope = { requestId: r.id, roundId: data.roundId, revision: data.revision };
  const decide = (decision: 'approve' | 'decline') => send({ type: 'decide', ...scope, decision, guardianMessage: message.trim() || undefined });
  return <div className="mt-3 space-y-2 border-t-2 border-line pt-3 text-caption">
    <p role="status" className="text-body font-extrabold">{statuses[r.status]} · Up to {usd(amountUsd)} in {symbol(instrumentId)}</p>
    <p>Requested {when(r.createdAt)} · Agreement {r.revision}{active && ` · Expires ${when(r.expiresAt)}`}</p>
    {active && <><p className="font-bold">At the time of the request</p><Impact value={r.impact} /></>}
    {r.sharedMessage && <p>From learner: {r.sharedMessage}</p>}
    {r.guardianMessage && <p>From parent: {r.guardianMessage}</p>}
    {r.status === 'pending' && !learner && <>
      <label className="block font-bold">Reply to learner (optional)<textarea className="field mt-1 w-full" rows={2} maxLength={400} value={message} onChange={e => setMessage(e.target.value)} /></label>
      <p>Approve only the listed limits for one purchase within 24 hours. Prices may change. Approval never spends cash or changes future rules.</p>
      <div className="flex flex-wrap gap-3"><Button disabled={data.round.paused} onClick={() => decide('approve')}>Approve once</Button><Button variant="secondary" onClick={() => decide('decline')}>Decline</Button></div>
    </>}
    {r.status === 'approved' && (learner ? <>
      <p>Your parent approved this exception. Review the latest practice price before deciding whether to continue. Nothing has been bought.</p>
      <Link className="btn btn-primary" to={`/explore/${instrumentId}`} onClick={() => choose(data.roundId, instrumentId, amountUsd, r.id)}>Review {symbol(instrumentId)} purchase</Link>
    </> : <p>Approval hasn’t spent cash. Only the learner can confirm.</p>)}
    {active && learner && <div><Button variant="secondary" onClick={() => send({ type: 'cancel', ...scope })}>Cancel request</Button></div>}
  </div>;
}

function Controls({ data, send }: { data: GuidedPractice; send: Send }) {
  const [mode, setMode] = useState<'rules' | 'pause' | 'resume' | 'reset' | 'unlink'>();
  const { round, roundId, revision, terms } = data;
  const scope = { roundId, revision, expectedStateVersion: round.stateVersion, confirmed: true } as const;
  const close = () => setMode(undefined);
  if (mode === 'rules') return <Guardrails initial={terms} baseline={round.startingCash} close={close} busy={false}
    save={next => send({ type: 'rules', ...scope, terms: next })} />;
  if (mode) return <div className="mt-4 space-y-3 text-caption">
    <p role="status">{mode === 'unlink' ? 'End this link? The parent loses access. The learner keeps the archived round, holdings and receipts and can start independent practice. Open requests and approvals are cancelled. Copies already seen cannot be recalled.' :
      mode === 'reset' ? `Archive the current round without selling? Holdings and receipts stay in history. Requests and approvals close. A separate round starts at ${usd(terms.startingCash)} with the agreed limits. This is not a gain.` :
      mode === 'pause' ? 'Pause new purchases? Eligible sales can continue. No holdings will be sold automatically.' : 'Resume after review? This restores no lost cash. A loss limit that is still reached must be changed first.'}</p>
    <div className="flex flex-wrap gap-3"><Button variant="secondary" onClick={close}>Go back</Button>
      <Button variant="danger" onClick={() => send(mode === 'unlink' ? 'unlink' : { type: mode, ...scope })}>Confirm {mode}</Button></div>
  </div>;
  return <div className="mt-4 flex flex-wrap gap-3">
    {data.role === 'guardian' ? <>
      <Button variant="secondary" onClick={() => setMode('rules')}>Change future rules</Button>
      <Button variant="secondary" onClick={() => setMode(round.paused ? 'resume' : 'pause')}>{round.paused ? 'Review pause' : 'Pause purchases'}</Button>
      <Button variant="secondary" onClick={() => setMode('reset')}>Start a new round</Button>
    </> : <ButtonLink to="/portfolio">My guided portfolio</ButtonLink>}
    <Button variant="ghost" onClick={() => setMode('unlink')}>End family link</Button>
  </div>;
}

export function GuidedPanel({ link, client }: { link: FamilyLink; client: FamilyClient }) {
  const { changed, refresh } = useFamily();
  const [data, setData] = useState<GuidedPractice>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const reading = useRef<AbortController | null>(null);
  const saving = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    reading.current = controller;
    void client.practice(link, controller.signal).then(next => {
      if (!controller.signal.aborted) { setData(next); setError(''); }
    }).catch(err => {
      if (!controller.signal.aborted) { setData(undefined); setError(familyError(err)); }
    });
    return () => controller.abort();
  }, [link, client]);
  async function send(action: GuidedAction | 'unlink') {
    if (saving.current) return;
    saving.current = true; reading.current?.abort(); setBusy(true); setError('');
    try {
      if (action === 'unlink') await client.unlink(link.id, link.guided);
      else await client.control(link.id, action);
      setData(undefined);
      await changed(action === 'unlink');
    } catch (err) { setError(familyError(err)); setData(undefined); }
    finally { setBusy(false); saving.current = false; }
  }
  if (error) return <div role="alert" className="mt-4 text-caption text-loss">{error} <Button variant="secondary" onClick={() => void refresh()}>Refresh status</Button></div>;
  if (!data) return <p role="status" className="mt-4 text-caption">Checking guided practice…</p>;
  const { observation, round, requests } = data;
  const open = requests.filter(r => ['pending','approved'].includes(r.status));
  const past = requests.filter(r => !open.includes(r));
  const summary = 'cursor-pointer py-2 font-extrabold text-brand-text';
  const rows = (items: GuidedRequest[]) => items.map(r => <Request key={`${r.id}:${r.status}`} request={r} data={data} send={send} />);
  return <fieldset className="mt-4 min-w-0 space-y-4 text-caption [overflow-wrap:anywhere]" disabled={busy} aria-busy={busy}>
    <Chip tone="learn">Linked · {data.role === 'learner' ? 'Learner' : 'Parent'}</Chip>
    <p>Last refreshed {when(data.refreshedAt)} · Virtual USD · <Credit /></p>
    <p className="text-body font-extrabold">{round.paused ? `${round.pauseReason === 'loss' ? 'Loss limit reached' : 'Paused for review'} · Purchases paused` : 'Purchases active'}</p>
    {round.paused && <p>Eligible sales can continue. Prices recovering won’t restart purchases. A parent must review and resume.</p>}
    <dl className="flex flex-wrap gap-x-6 gap-y-2">{[['Started with', round.startingCash],['Cash available',round.cash],['Portfolio value',observation?.valuation.totalValue]].map(([label, value]) =>
      <div key={label}><dt>{label}</dt><dd className="num text-body font-extrabold">{usd(value)}</dd></div>)}</dl>
    {observation?.valuation.status !== 'complete' && <p>Missing prices prevent a total and new purchases. Cash and units are preserved.</p>}
    <details><summary className={summary}>Holdings &amp; recent transactions</summary>
      <Holdings data={data} readOnly />
      <p className="mt-2">Latest 10 transactions in this round, including before linking.</p>
      {!data.receipts.length && <p>No recorded trades yet.</p>}
      {data.receipts.map(r => <details key={r.receiptId}><summary className={summary}>{when(r.filledAt)} · {r.action} {usd(r.amountUsd)} {symbol(r.instrumentId)}</summary><Terms trade={r} /></details>)}
    </details>
    <h3 className="text-body font-extrabold">Agreement {data.revision} · {when(data.updatedAt)}</h3>
    <Summary terms={data.terms} />
    {data.revisions.length > 1 && <details><summary className={summary}>Recent rule history</summary>{data.revisions.map(r => <div className="mt-2" key={r.revision}><strong>Agreement {r.revision} · {when(r.changedAt)}</strong><Summary terms={r.terms} /></div>)}</details>}
    <div><h3 className="text-body font-extrabold">One-time requests</h3>
      {!open.length && <p>No requests waiting for a decision or purchase.</p>}{rows(open)}
      {past.length > 0 && <details open><summary className={summary}>Recent decisions</summary>{rows(past)}</details>}
    </div>
    <Controls key={`${round.roundId}:${round.stateVersion}`} data={data} send={send} />
    {busy && <p role="status">Saving…</p>}
  </fieldset>;
}
