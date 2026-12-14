import { useState } from 'react';
import { guidedTerms, instrumentId, type GuidedTerms } from '@fledge/contracts';
import { multiplyRatio } from '../lib/decimal';
import { useMarketCatalog } from '../lib/useMarketData';
import { RuleSummary, usd } from './PracticeDetails';
import { Button, cx } from './ui';

export function Sharing() {
  return <div className="space-y-2 rounded-control bg-learn-tint p-4 text-caption">
    <h3 className="text-body font-extrabold">What the parent can see</h3>
    <p>The learner’s sign-in email, the active round’s starting balance, cash, holdings, costs, results and recent transactions, including those from before linking. Also the agreed settings, requests, decisions and messages deliberately shared here.</p>
    <h3 className="pt-1 font-extrabold">What stays private</h3>
    <p>Buy reasons and notes, notebook entries, personal reflections, quiz answers, progress, XP, guest data and other independent rounds.</p>
    <p>The parent can change future limits, pause or resume purchases and start a separate new round. Only the learner can confirm a practice trade. Either person can end the link, which archives the guided round for the learner.</p>
  </div>;
}

export function Summary({ terms }: { terms: GuidedTerms }) {
  return <div className="space-y-2 text-caption">
    <RuleSummary rules={terms.rules} />
    <p>New rounds only: <strong>{usd(terms.startingCash)} virtual USD</strong>. An existing round keeps its own starting balance, cash, holdings and history.</p>
    <p>{terms.exceptions ? 'One-time requests allowed for purchase and allocation limits. A request lasts 24 hours. Approval lasts 24 hours from the decision and never spends cash.' : 'No one-time exceptions. The parent can change future limits.'}</p>
  </div>;
}

export function Guardrails({ initial, save, close, busy, upgrade, baseline }: {
  initial?: GuidedTerms; save: (terms: GuidedTerms) => void; close: () => void; busy: boolean; upgrade?: string; baseline?: string;
}) {
  const catalog = useMarketCatalog();
  const [start, setStart] = useState(initial?.startingCash ?? '100');
  const [max, setMax] = useState(initial?.rules.maxBuyUsd ?? '15');
  const [cap, setCap] = useState(initial?.rules.maxAllocationPercent ?? '25');
  const [loss, setLoss] = useState(initial?.rules.lossThresholdUsd ?? '');
  const [example, setExample] = useState('100');
  const [exceptions, setExceptions] = useState(initial?.exceptions ?? true);
  const [chosen, choose] = useState(initial?.rules.allowlist);
  const [review, setReview] = useState<GuidedTerms>();
  const items = catalog.data?.instruments ?? [];
  const list = chosen ?? items.filter(i => i.tradeEnabled).map(i => instrumentId.parse(i.id));
  const result = guidedTerms.safeParse({ mode: 'guided-v1', startingCash: start, exceptions,
    rules: { maxBuyUsd: max, maxAllocationPercent: cap, lossThresholdUsd: loss || null, allowlist: list } });
  const invalid = (name: string) => !result.success && result.error.issues.some(issue => issue.path.includes(name));
  const amount = (label: string, key: string, value: string, set: (s: string) => void) => <label className="block text-body font-extrabold">{label}
    <input inputMode="decimal" className="field mt-1 w-full min-w-0" value={value} maxLength={10} onChange={e => set(e.target.value)} aria-invalid={invalid(key)} />
    {invalid(key) && <span className="block text-caption text-loss">{key === 'maxAllocationPercent' ? 'Use 0.01 to 100%.' : 'Use $0.01 to $1,000,000.'} Up to two decimal places.</span>}
  </label>;
  const title = initial ? 'Future guardrails' : upgrade ? 'Extend this link' : 'Practice settings';
  return <fieldset className="mt-4 min-w-0 space-y-4 text-caption" disabled={busy}>
    <legend className="text-title">{review ? 'Review the agreement' : title}</legend>
    {upgrade && <p data-contact>For {upgrade}. The historical exercise keeps its original terms. Current practice starts only if this learner accepts a new code.</p>}
    {review ? <>
      <Summary terms={review} />
      {!initial ? <><Sharing /><p>Your sign-in email is visible to anyone reviewing this code. Share it privately with one learner. It works once and expires in 72 hours.</p></> :
        <p>Saving changes future purchases and cancels open requests, approvals and previews. Existing holdings and receipts stay intact. No purchase will be made. A pause needs a separate review to resume.</p>}
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => save(review)}>{busy ? 'Saving…' : initial ? 'Save future rules' : 'Create invitation'}</Button>
        <Button variant="secondary" onClick={() => setReview(undefined)}>Edit settings</Button>
      </div>
    </> : <>
      <p>Choose examples that suit this learner. These are practice limits, not investment advice.</p>
      <div>{amount('New starting balance (virtual USD)', 'startingCash', start, setStart)}
        <div className="my-2 flex flex-wrap gap-2">{['25','50','100'].map(n => <button key={n} type="button" className={cx('pill min-h-11', n === start && 'pill-active')} aria-pressed={n === start} onClick={() => setStart(n)}>${n}</button>)}</div>
        Only for a new round. An existing portfolio continues without a top-up.</div>
      <div>{amount('Maximum per purchase (USD)', 'maxBuyUsd', max, setMax)}
        {!invalid('maxBuyUsd') && <p>Each purchase can be up to {usd(max)} if cash and other rules allow.</p>}</div>
      <div>{amount('Maximum per asset (%)', 'maxAllocationPercent', cap, setCap)}
        <p>After a buy, one asset can take up at most this share of the whole portfolio, including cash.</p>
        {!invalid('maxAllocationPercent') && <div className="mt-2 rounded-control bg-learn-tint p-3">
          <label className="block font-bold">Try a portfolio value
            <select className="field my-2 w-full bg-white" value={example} onChange={e => setExample(e.target.value)}>{['50','100','120','200'].map(n => <option key={n} value={n}>${n}</option>)}</select>
          </label>
          {cap}% of ${example} is about <strong>{usd(multiplyRatio(example, cap, '100'))}</strong>. Count what’s already held. Prices can change the room left. Nothing sells automatically.
        </div>}</div>
      <fieldset className="min-w-0">
        <legend className="text-body font-extrabold">Allowed purchases</legend>
        <p>Uncheck an asset to restrict new buys. Eligible sales stay available. Each trade needs a fresh price.</p>
        {catalog.status === 'loading' ? <p role="status">Checking supported assets…</p> : catalog.status === 'error' ? <><p role="alert">Asset list unavailable.</p><Button variant="secondary" onClick={catalog.retry}>Retry assets</Button></> :
          items.map(item => {
            const id = instrumentId.parse(item.id), selected = list.includes(id);
            const supported = !item.disabledReasons.includes('OPEN-02_UNIT_VALIDATION');
            return <label key={id} className="flex min-h-11 items-center gap-2 border-b border-line">
              <input type="checkbox" disabled={!item.tradeEnabled && !selected} checked={selected} onChange={() => choose(selected ? list.filter(i => i !== id) : [...list, id])} />
              <span><strong>{item.symbol}</strong> · {item.name} — {!supported ? 'Browse only' : !item.tradeEnabled ? 'Currently unavailable' : selected ? 'Allowed' : 'Restricted'}</span>
            </label>;
          })}
        {!list.length && <p className="mt-2 font-bold">No new purchases will be allowed.</p>}
      </fieldset>
      <div>{amount('Pause at a loss of (USD, optional)', 'lossThresholdUsd', loss, setLoss)}
        <p>Leave blank for no loss limit. Example: a $10 loss on a $100 start pauses purchases at $90 or less. {baseline && `This round started at ${usd(baseline)}. `}Review before resuming. A pause never sells assets or restores cash.</p></div>
      <div><label className="flex min-h-11 items-center gap-2 font-extrabold"><input type="checkbox" checked={exceptions} onChange={e => setExceptions(e.target.checked)} />Allow one-time requests</label>
        <p>For purchase size or allocation only. Approval leaves future rules in place. It cannot bypass cash, prices, excluded assets or a pause.</p></div>
      <Button disabled={!result.success || catalog.status !== 'ready'} onClick={() => result.success && setReview(result.data)}>Review agreement</Button>
    </>}
    <Button variant="ghost" onClick={close}>Cancel setup</Button>
  </fieldset>;
}
