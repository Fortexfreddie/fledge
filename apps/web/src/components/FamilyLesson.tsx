import { useEffect, useRef, useState } from 'react';
import { replayAmount, type FamilyLesson, type FamilyLink, type PrivateBuyContent, type ReplayValuation } from '@fledge/contracts';
import { ApiError } from '../lib/api';
import { familyError, type FamilyClient, type FamilyQuote, type LessonAction } from '../lib/family';
import { displayValue, fixed } from '../lib/replay';
import { formatMarketUsd } from '../lib/market';
import { useFamily } from './FamilyProvider';
import { AmountField, labelClass, summaryClass } from './ReplayControls';
import { Credit as SourceCredit } from './ReplayHistory';
import { Credit, usd, when } from './PracticeDetails';
import { Button, Chip } from './ui';

type Send = (action: LessonAction) => void;
const reasonLabels = { learn: 'Learn how it works', 'understand-business': 'Understand the business', diversify: 'Spread practice money out', other: 'Another reason' };

export function GuidedBalance({ value }: { value: ReplayValuation }) {
  return <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-caption text-ink-soft">
    {[
      ['Total', usd(value.portfolioValueUsd)], ['Cash', usd(value.cashUsd)],
      ['In RAY', usd(value.holdingValueUsd)], ['RAY share', displayValue(value.allocationPercent, false)]
    ].map(([name, amount]) => <div key={name}><dt>{name}</dt><dd className="num text-body font-extrabold text-ink">{amount}</dd></div>)}
  </dl>;
}

function Outcome({ lesson }: { lesson: FamilyLesson }) {
  const result = lesson.outcome;
  if (!result) return null;
  if (result.type === 'kept-cash') return <p role="status" className="mt-4 text-body font-extrabold">Lesson complete · Kept the cash.</p>;
  const { receipt } = result;
  const content = lesson.role === 'learner' && lesson.privateContent;
  return <div className="mt-4 space-y-2 text-caption">
    <p role="status" className="text-body font-extrabold">Lesson complete · Bought {usd(receipt.amountUsd)} of RAY</p>
    <p>Simulated buy · {receipt.unitsBought} RAY at {formatMarketUsd(receipt.quote.priceUsd)} per RAY. {receipt.appliedExceptionId && 'One-time approval used.'}</p>
    <details>
      <summary className={summaryClass}>Guided receipt</summary>
      <p>Confirmed {when(receipt.confirmedAt)} · No fees or slippage.</p>
      <p>Historical price: ${receipt.quote.priceUsd} at the {receipt.quote.date} UTC close, retrieved {receipt.quote.source.retrievedOn}.</p>
      <SourceCredit attribution={receipt.quote.source.attribution} />
    </details>
    {content && <details><summary className={summaryClass}>Private to you · Reason and note</summary>
      <p>{reasonLabels[content.reason]}</p>{content.note && <p className="whitespace-pre-wrap">{content.note}</p>}
    </details>}
  </div>;
}

function Request({ lesson, send }: { lesson: FamilyLesson; send: Send }) {
  const [message, setMessage] = useState('');
  const { request, version: expectedVersion } = lesson;
  if (!request) return null;
  const open = !lesson.endedAt && !lesson.outcome;
  const decide = (decision: 'approve' | 'decline') => send({ type: 'decide', expectedVersion, requestId: request.id,
    decision, ...(message.trim() && { guardianMessage: message.trim() }) });
  return <div className="mt-4 space-y-3 rounded-control bg-learn-tint p-4 text-caption">
    <p role="status" className="text-body font-extrabold">Request {request.status} · Up to {usd(request.maximumAmountUsd)} in RAY</p>
    <p>At the requested amount, RAY would make up {displayValue(request.resultingAllocationPercent, false)} of the portfolio. The agreed limit is {lesson.limitPercent}%.</p>
    {request.sharedMessage && <p><strong>From the learner:</strong> {request.sharedMessage}</p>}
    {request.guardianMessage && <p><strong>From the parent:</strong> {request.guardianMessage}</p>}
    {open && request.status === 'approved' && <p>Approval hasn’t spent any cash. The learner must review a fresh preview and confirm.</p>}
    {open && lesson.role === 'guardian' && request.status === 'pending' && <>
      <label className={labelClass}>Reply to learner (optional)
        <textarea className="field mt-1" rows={2} maxLength={400} value={message} onChange={e => setMessage(e.target.value)} />
      </label>
      <p>Approval applies once, up to this amount, for this learner and lesson. It won’t place a trade.</p>
      <div className="flex flex-wrap gap-4">
        <Button onClick={() => decide('approve')}>Approve once</Button>
        <Button variant="secondary" onClick={() => decide('decline')}>Decline</Button>
      </div>
    </>}
    {open && lesson.role === 'learner' && (request.status === 'pending' || request.status === 'approved') &&
      <Button variant="secondary" onClick={() => send({ type: 'cancel-request', requestId: request.id, expectedVersion })}>Cancel request</Button>}
  </div>;
}

function ReviewBuy({ lesson, quote, send, edit }: { lesson: FamilyLesson; quote: FamilyQuote; send: Send; edit: () => void }) {
  const [reason, setReason] = useState<PrivateBuyContent['reason'] | ''>('');
  const [note, setNote] = useState('');
  const [shared, setShared] = useState('');
  const { request, version: expectedVersion } = lesson;
  const { amountUsd, after, unitsBought, reason: block } = quote;
  const approved = block === 'MAX_ALLOCATION' && request?.status === 'approved' &&
    BigInt(amountUsd.replace('.', '')) <= BigInt(request.maximumAmountUsd.replace('.', ''));
  const canAsk = request?.status !== 'pending' && request?.status !== 'approved';
  const confirm = () => {
    if (!reason || (!quote.allowed && !approved)) return;
    send({ type: 'confirm-buy', expectedVersion, date: quote.date, acceptedPriceUsd: quote.priceUsd, amountUsd,
      ...(approved && { exceptionId: request.id }), privateContent: { reason, ...(note.trim() && { note: note.trim() }) } });
  };
  return <div className="mt-4 space-y-3 text-caption">
    <h3 className="text-body font-extrabold" role="status">Review {usd(amountUsd)} of RAY · Simulated buy</h3>
    <p>${quote.priceUsd} per RAY at the {quote.date} UTC close. Retrieved {quote.source.retrievedOn}. No fees or slippage.</p>
    <SourceCredit attribution={quote.source.attribution} />
    {!after ? <p role="alert">You don’t have enough guided cash. Try a smaller amount.</p> : <>
      <p className="num">{unitsBought} RAY · {usd(after.cashUsd)} cash left · {displayValue(after.allocationPercent, false)} in RAY after this buy.</p>
      {quote.allowed || approved ? <>
        <p>{approved ? 'Uses your one-time approval.' : `Within the ${lesson.limitPercent}% limit.`} This ends the lesson and closes any open request.</p>
        <label className={labelClass}>Private buy reason
          <select className="field mt-1" value={reason} onChange={e => setReason(e.target.value as typeof reason)}>
            <option value="">Choose a reason</option>
            {Object.entries(reasonLabels).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
          </select>
        </label>
        <label className={labelClass}>Private note (optional)
          <textarea className="field mt-1" rows={2} maxLength={1000} value={note} onChange={e => setNote(e.target.value)} />
        </label>
        <p>The parent won’t see your reason or private note.</p>
        <Button disabled={!reason} onClick={confirm}>Confirm guided buy</Button>
      </> : <>
        <p>This exceeds the {lesson.limitPercent}% limit. Up to {usd(quote.maxAllowedBuyUsd)} fits without an exception.</p>
        {canAsk ? <>
          <label className={labelClass}>Message shared with parent (optional)
            <textarea className="field mt-1" rows={2} maxLength={400} value={shared} onChange={e => setShared(e.target.value)} />
          </label>
          <p>Asking doesn’t spend any money. Review the decision here after your parent responds.</p>
          <Button onClick={() => send({ type: 'request-exception', expectedVersion, amountUsd,
            ...(shared.trim() && { sharedMessage: shared.trim() }) })}>Request exception</Button>
        </> : <p>Check your existing request above. Cancel it first to ask for a different amount.</p>}
      </>}
    </>}
    <div><Button variant="secondary" onClick={edit}>Edit amount</Button></div>
  </div>;
}

function LearnerChoice({ client, link, lesson, send, refresh }: {
  client: FamilyClient; link: FamilyLink; lesson: FamilyLesson; send: Send; refresh: () => void;
}) {
  const [amount, setAmount] = useState(lesson.request?.maximumAmountUsd ?? '5');
  const [quote, setQuote] = useState<FamilyQuote>();
  const [keep, setKeep] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const read = useRef<AbortController | null>(null);
  useEffect(() => () => read.current?.abort(), []);
  const valid = replayAmount.safeParse(amount).success;
  async function preview() {
    if (!valid || busy) return;
    const controller = new AbortController();
    read.current = controller;
    setBusy(true); setError('');
    try {
      const result = await client.preview(link, lesson, fixed(amount, 2), controller.signal);
      if (!controller.signal.aborted) setQuote(result);
    }
    catch (err) {
      if (controller.signal.aborted) return;
      setError(familyError(err));
      if (err instanceof ApiError && [404, 409].includes(err.status)) refresh();
    } finally { setBusy(false); }
  }
  if (quote) return <ReviewBuy {...{ lesson, quote, send }} edit={() => setQuote(undefined)} />;
  return <fieldset className="mt-5 min-w-0 space-y-4" disabled={busy}>
    {keep ? <>
      <p className="text-body">Finish this lesson without buying? Your cash stays at {usd(lesson.portfolio.cashUsd)}. This closes any open request or approval.</p>
      <div className="flex flex-wrap gap-4">
        <Button onClick={() => send({ type: 'keep-cash', expectedVersion: lesson.version })}>Confirm keep cash</Button>
        <Button variant="secondary" onClick={() => setKeep(false)}>Go back</Button>
      </div>
    </> : <>
      <AmountField label="Guided RAY buy (virtual USD)" value={amount} set={setAmount} invalid={!valid} />
      {!valid && <p className="text-caption text-loss">Enter $0.01 to $1,000,000 with at most two decimal places.</p>}
      <div className="flex flex-wrap gap-4">
        <Button disabled={!valid} onClick={() => void preview()}>{busy ? 'Checking…' : 'Preview guided buy'}</Button>
        <Button variant="secondary" onClick={() => setKeep(true)}>Keep cash</Button>
      </div>
      {error && <p className="text-caption text-loss" role="alert">{error}</p>}
    </>}
  </fieldset>;
}

// A link change always remounts this component. Version changes also discard
// an open preview, confirmation or draft for the previous decision.
export function GuidedLesson({ client, link }: { client: FamilyClient; link: FamilyLink }) {
  const { refresh, changed } = useFamily();
  const [lesson, setLesson] = useState<FamilyLesson>();
  const [ending, setEnding] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const reading = useRef<AbortController | null>(null);
  const writing = useRef(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (writing.current) return;
    const controller = new AbortController();
    reading.current = controller;
    queueMicrotask(async () => {
      if (controller.signal.aborted) return;
      try {
        const next = await client.lesson(link, controller.signal);
        if (controller.signal.aborted) return;
        if (next.endedAt !== link.endedAt) { void refresh(true); return; }
        setLesson(next);
      } catch (err) {
        if (controller.signal.aborted) return;
        setLesson(undefined); setError(familyError(err));
        if (err instanceof ApiError && err.status === 404) void refresh(true);
      }
    });
    return () => controller.abort();
  }, [client, link, revision, refresh]);

  async function save(command: LessonAction | 'unlink') {
    if (writing.current || link.endedAt || !lesson) return;
    writing.current = true;
    reading.current?.abort();
    setBusy(true); setError('');
    try {
      if (command === 'unlink') { await client.unlink(link.id); await changed(); }
      else { setLesson(await client.act(link, command)); await changed(false); }
    } catch (err) {
      setError(familyError(err));
      // Never repeat a possibly committed decision. Clear the old review,
      // reconcile its version (or receipt) and require a new explicit action.
      setLesson(undefined);
      if (err instanceof ApiError && err.status === 404) void changed();
      else {
        if (err instanceof ApiError && err.uncertain) await changed(false);
        setRevision(v => v + 1);
      }
    } finally { writing.current = false; setBusy(false); setEnding(false); }
  }
  const send: Send = action => void save(action);
  return <div className="mt-3 text-caption [overflow-wrap:anywhere]">
    {error && <div role="alert" className="my-3 text-loss">{error}
      <Button className="mt-2" variant="ghost" disabled={busy} onClick={() => { setError(''); setRevision(v => v + 1); }}>Check lesson</Button>
    </div>}
    {!lesson && !error && <p role="status">Checking the guided lesson…</p>}
    {lesson && <fieldset disabled={busy} className="min-w-0" aria-busy={busy}>
      <Chip tone={lesson.endedAt ? 'neutral' : 'learn'}>{lesson.endedAt ? 'Ended · Read only' : `Linked · ${lesson.role === 'guardian' ? 'Parent' : 'Learner'}`}</Chip>
      <p className="mt-3">Historical RAY · {lesson.decisionDate} UTC close · {lesson.limitPercent}% limit</p>
      <GuidedBalance value={lesson.portfolio} />
      <p className="mt-2">{lesson.portfolio.units} RAY · Virtual USD · <Credit /></p>
      <Request key={`request-${lesson.version}`} lesson={lesson} send={send} />
      <Outcome lesson={lesson} />
      {!lesson.endedAt && !lesson.outcome && lesson.role === 'learner' &&
        <LearnerChoice key={lesson.version} {...{ client, link, lesson, send }} refresh={() => void refresh(true)} />}
      {busy && <p role="status" className="mt-3">Saving your decision…</p>}
      {!lesson.endedAt && !link.guided && <div className="mt-5 border-t-2 border-line pt-3">
        {ending ? <div className="space-y-3">
          <p role="status">End this link? The parent loses access. Open requests and unused approvals are cancelled. The learner keeps a read-only archive. Anything already copied can’t be recalled. Solo practice stays separate.</p>
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" onClick={() => setEnding(false)}>Stay linked</Button>
            <Button variant="danger" onClick={() => void save('unlink')}>Confirm unlink</Button>
          </div>
        </div> : <Button size="sm" variant="secondary" onClick={() => setEnding(true)}>End family link</Button>}
      </div>}
    </fieldset>}
  </div>;
}
