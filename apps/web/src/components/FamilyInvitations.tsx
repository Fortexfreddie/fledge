import { useEffect, useRef, useState } from 'react';
import { familyCode, replayLimit, type GuidedTerms, type ParentDashboard } from '@fledge/contracts';
import { Guardrails, Sharing, Summary } from './Guardrails';
import { Link } from 'react-router';
import { ApiError } from '../lib/api';
import { familyError, type FamilyClient, type OfferReview } from '../lib/family';
import { useFamily } from './FamilyProvider';
import { courseLink } from './CourseControls';
import { Credit, usd, when } from './PracticeDetails';
import { AmountField, labelClass } from './ReplayControls';
import { Button, Card } from './ui';

// Offers are private and ephemeral. Never put codes in a route, storage,
// broadcast or error message. Leaving the page discards the only copy here.
function useOfferDeadline(deadline?: string) {
  const [, redraw] = useState(0);
  useEffect(() => {
    if (!deadline) return;
    const delay = Date.parse(deadline) - Date.now();
    if (delay <= 0) return;
    const timer = window.setTimeout(() => redraw(v => v + 1), delay + 10);
    return () => window.clearTimeout(timer);
  }, [deadline]);
  return !!deadline && Date.parse(deadline) <= Date.now();
}

function ShareCode({ token, hide }: { token: string; hide: () => void }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [feedback, setFeedback] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(token);
      setFeedback('Code copied. Send it privately to one learner.');
    } catch {
      field.current?.focus(); field.current?.select();
      setFeedback('Copy the selected code manually, then send it privately.');
    }
  }
  return <div className="mt-5 rounded-control bg-brand-tint p-4">
    <p role="status" className="text-body font-extrabold">Invitation created</p>
    <p className="mt-1 text-caption">Share privately. The learner can sign in, open Family &amp; invitations and paste this code. You won’t see the code again after leaving.</p>
    <label className={`${labelClass} mt-3`}>One-use invitation code
      <textarea ref={field} readOnly autoComplete="off" spellCheck={false} className="field num mt-1 w-full break-all bg-white" rows={3} value={token} />
    </label>
    <div className="mt-2 flex flex-wrap gap-3">
      <Button variant="secondary" onClick={() => void copy()}>Copy code</Button>
      <Button variant="ghost" onClick={hide}>Hide code</Button>
    </div>
    <p className="mt-2 text-caption" role="status">{feedback}</p>
  </div>;
}

export function ParentInvitations({ client, canCreate, invitations, historical }: {
  client: FamilyClient; canCreate: boolean; invitations: ParentDashboard['openInvitations']; historical: ParentDashboard['linkedLearners'];
}) {
  const { changed } = useFamily();
  const [setup, setSetup] = useState<string>();
  const upgrade = historical.find(l => l.id === setup);
  const [limit, setLimit] = useState('25');
  const [issued, setIssued] = useState<{ id: string; token: string }>();
  const [cancel, setCancel] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const valid = replayLimit.safeParse(limit).success;
  const deadlines = invitations.map(i => i.expiresAt).filter(t => Date.parse(t) > Date.now()).sort();
  useOfferDeadline(deadlines[0]);
  const open = invitations.filter(i => Date.parse(i.expiresAt) > Date.now());
  const pending = issued && open.find(i => i.id === issued.id);
  useEffect(() => {
    // The creation response arrives before the refreshed dashboard. Don't
    // discard the one-use code against the previous invitation list.
    if (!busy && issued && !pending) setIssued(undefined);
    if (cancel && !invitations.some(i => i.id === cancel)) setCancel('');
  }, [issued, pending, busy, cancel, invitations]);

  async function save(id?: string, terms?: GuidedTerms) {
    if (busy || (!id && ((!terms && !valid) || pending))) return;
    setBusy(true); setMessage(''); setError('');
    try {
      if (id) {
        await client.cancel(id);
        if (id === issued?.id) setIssued(undefined);
        setMessage('Invitation cancelled. The code can’t be used.');
      } else {
        const { invitation, token } = await client.invite(terms ?? limit, upgrade?.id);
        setIssued({ id: invitation.id, token });
        setSetup(undefined);
      }
    } catch (err) { setError(familyError(err)); }
    finally {
      setCancel('');
      await changed(false);
      setBusy(false);
    }
  }
  return <Card className="min-w-0 p-5 sm:p-6">
    <h2 className="text-title">Family invitations</h2>
    {canCreate ? pending ? null : !setup ? <div className="mt-3 space-y-3">
      <Button className="w-full" onClick={() => setSetup('new')}>Invite a learner</Button>
      {historical.map(l => <Button key={l.id} variant="secondary" data-contact onClick={() => setSetup(l.id)}>Offer guided practice to {l.learner.email}</Button>)}
      <details><summary className="cursor-pointer py-2 text-caption font-extrabold text-brand-text">Just want a historical exercise?</summary>
        <p className="text-caption">Share one RAY decision instead. This link gives no access to current practice.</p>
        <Button variant="secondary" className="mt-2" onClick={() => setSetup('lesson')}>Invite for RAY only</Button>
      </details>
    </div> : setup !== 'lesson' ? (setup === 'new' || upgrade ? <Guardrails key={setup} busy={busy} upgrade={upgrade?.learner.email} save={terms => void save(undefined, terms)} close={() => setSetup(undefined)} /> : <Button onClick={() => setSetup(undefined)}>Return to invitations</Button>) : <form onSubmit={e => { e.preventDefault(); void save(); }}>
      <fieldset className="mt-3 min-w-0 space-y-3" disabled={busy}>
        <p className="text-caption text-ink-soft">Propose a limit for the share of the guided portfolio in RAY after a buy. Your sign-in email is visible when someone reviews the code.</p>
        <AmountField label="Maximum in RAY (%)" percent value={limit} set={setLimit} invalid={!valid} />
        <p className={valid ? 'text-caption text-ink-soft' : 'text-caption text-loss'}>Choose a whole number from 1 to 100. Each code lasts 72 hours and works once.</p>
        <Button className="w-full" type="submit" disabled={!valid || !!cancel || !!pending}>{busy && !cancel ? 'Creating…' : 'Create invitation'}</Button>
        <Button variant="ghost" onClick={() => setSetup(undefined)}>Cancel setup</Button>
      </fieldset>
    </form> : <p className="text-caption">Choose the <Link to="/account" className={courseLink}>Parent starting view</Link> to create invitations. Existing links keep their permissions.</p>}
    {issued && pending && <ShareCode key={issued.id} token={issued.token} hide={() => setIssued(undefined)} />}
    <p className="mt-3 text-caption" role="status">{message}</p>
    {error && <p className="mt-3 text-caption text-loss" role="alert">{error}</p>}
    <h3 className="mt-5 text-body font-extrabold">Open invitations ({open.length})</h3>
    {open.length > 0 && <p className="mt-1 text-caption text-ink-soft">Lost a code? Cancel it and create a new invitation.</p>}
    {open.map(i => <div key={i.id} className="mt-3 border-t-2 border-line pt-3 text-caption">
      <p><strong>{i.proposal ? `${i.proposal.upgradeLinkId ? 'Upgrade' : 'Guided practice'} · ${usd(i.proposal.terms.rules.maxBuyUsd)} per buy · ${i.proposal.terms.rules.maxAllocationPercent}% per asset` : `Historical RAY · ${i.limitPercent}% limit`}</strong>{i.id === issued?.id && ' · Code shown above'}</p>
      <p>Created {when(i.createdAt)}<br />Expires {when(i.expiresAt)}</p>
      {cancel === i.id ? <div className="mt-2">
        <p>Cancel this code? The learner won’t be able to accept it.</p>
        <div className="mt-2 flex flex-wrap gap-3">
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => setCancel('')}>Keep invitation</Button>
          <Button variant="danger" size="sm" disabled={busy} onClick={() => void save(i.id)}>{busy ? 'Cancelling…' : 'Confirm cancellation'}</Button>
        </div>
      </div> : <Button variant="ghost" className="mt-1" disabled={busy} onClick={() => setCancel(i.id)}>Cancel invitation</Button>}
    </div>)}
  </Card>;
}

export function ReviewInvitation({ client, email, upgrade = false }: { client: FamilyClient; email: string; upgrade?: boolean }) {
  const { changed, overview } = useFamily();
  const [code, setCode] = useState('');
  const [review, setReview] = useState<OfferReview & { checked: typeof overview }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const offer = review?.offer;
  const expired = useOfferDeadline(offer?.invitation.expiresAt);
  const rechecking = !!review && review.checked !== overview;
  const heading = useRef<HTMLHeadingElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const reviewing = !!offer;
  useEffect(() => { if (reviewing) heading.current?.focus(); }, [reviewing]);
  useEffect(() => {
    if (!review || busy || !rechecking || expired) return;
    const controller = new AbortController();
    const { signal } = controller;
    void client.review(review.token, signal).then(next => {
      if (!signal.aborted) {
        if ('consent' in review.offer && (!('consent' in next.offer) || next.offer.consent !== review.offer.consent)) {
          setReview(undefined); setCode(review.token); setError('Your portfolio or terms changed. Review the invitation again.');
        } else setReview({ ...next, checked: overview });
      }
    }).catch(err => {
      if (!signal.aborted) { setReview(undefined); setError(familyError(err)); }
    });
    return () => controller.abort();
  }, [client, overview, review, busy, rechecking, expired]);

  async function preview() {
    if (busy) return;
    if (!familyCode.safeParse(code.trim()).success) { setError('Enter the complete 43-character code.'); field.current?.focus(); return; }
    setError(''); setBusy(true);
    try { setReview({ ...await client.review(code), checked: overview }); setCode(''); }
    catch (err) { setError(familyError(err)); }
    finally { setBusy(false); }
  }
  async function accept() {
    if (busy || !review || expired || rechecking) return;
    setBusy(true); setError('');
    try { await client.accept(review); await changed(); }
    catch (err) {
      setReview(undefined); setError(familyError(err));
      if (err instanceof ApiError && (err.uncertain || err.status === 404 || err.status === 409)) await changed(false);
    } finally { setBusy(false); }
  }
  return <Card className="min-w-0 p-5 sm:p-6">
    <h2 ref={heading} tabIndex={-1} className="text-title">{offer ? 'Review before linking' : upgrade ? 'Extend this link' : 'No parent linked'}</h2>
    {!offer ? <form className="mt-3 space-y-4" onSubmit={e => { e.preventDefault(); void preview(); }}>
      <p className="text-body text-ink-soft">{upgrade ? 'Have a new code from this parent? Review it to add current practice. Your historical lesson keeps its own terms.' : 'You can keep practising on your own. If a parent sent you a code, check the invitation here. Reviewing it won’t link your account.'}</p>
      <label className={labelClass}>Invitation code
        <input ref={field} className="field mt-1" spellCheck={false} autoCapitalize="none" autoComplete="off" value={code} maxLength={100}
          disabled={busy} aria-invalid={!!error} aria-describedby="invitation-error" onChange={e => { setCode(e.target.value); setError(''); }} />
      </label>
      <Button type="submit" disabled={busy || !code.trim()}>{busy ? 'Checking…' : 'Review invitation'}</Button>
    </form> : <div className="mt-3 space-y-4 text-body">
      <p role="status" className="text-caption text-learn-text">{rechecking && !expired ? 'Checking invitation…' : 'Invitation reviewed · No link yet'}</p>
      <p>Invited by <strong data-contact>{offer.guardian.email}</strong>. Check that you know this person. Fledge doesn’t verify guardianship.</p>
      {'consent' in offer ? <>
        <p data-contact>Accept as <strong>{email}</strong> to share guided practice on this account. Guest rounds stay separate.</p>
        {offer.existing ? <p>Your current round continues: {usd(offer.existing.startingCash)} originally, {usd(offer.existing.cash)} cash now, {offer.existing.positions} assets held. You keep all units, costs, results and receipts. Your past trades in this round become visible. {offer.existing.paused && 'Purchases stay paused.'}</p> : <p>You’ll start a new round with {usd(offer.terms.startingCash)} virtual cash.</p>}
        <Summary terms={offer.terms} />
        <p className="text-caption">These rules replace your own for future purchases. A loss limit uses the original balance and can pause purchases immediately. Eligible sales are still possible.</p>
        <Sharing />
      </> : <><p>Historical RAY lesson · ${offer.terms.startingCashUsd} virtual USD to start, including a ${offer.terms.openingBuyUsd} opening buy. The proposed limit is <strong>{offer.terms.limitPercent}% in RAY</strong> after a buy.</p>
      <div className="rounded-control bg-learn-tint p-4 text-caption">
        <p>Accepting shares your email (<strong data-contact>{email}</strong>) with this parent.</p>
        <p className="mt-2"><strong>Shared:</strong> {offer.visibility.sharedWithGuardian.join(' · ')}.</p>
        <p className="mt-2"><strong>The parent can:</strong> {offer.visibility.guardianCan.join(' · ')}.</p>
        <p className="mt-2"><strong>Private:</strong> {offer.visibility.privateToLearner.join(' · ')} · Solo portfolio · Notebook · XP and learning history.</p>
      </div>
      <p className="text-caption">Only you can confirm a buy. Either person can end the link. Your solo rounds won’t change. <Credit /></p></>}
      <p className="text-caption">Expires {when(offer.invitation.expiresAt)}. The code is checked again when you accept.</p>
      {expired && <p role="alert">This review has expired. Ask for a new code.</p>}
      <div className="flex flex-wrap gap-4">
        <Button disabled={busy || expired || rechecking} onClick={() => void accept()}>{busy ? 'Linking…' : 'Accept invitation'}</Button>
        <Button variant="secondary" disabled={busy} onClick={() => { setReview(undefined); requestAnimationFrame(() => field.current?.focus()); }}>Leave unaccepted</Button>
      </div>
    </div>}
    <p id="invitation-error" className="mt-3 text-caption text-loss" role="alert">{error}</p>
  </Card>;
}
