import { useState } from 'react';
import { instrumentId, rulesSchema, type PracticeRound, type Rules } from '@fledge/contracts';
import { practiceNumeric, validateRules } from '@fledge/simulation-core';
import { useMarketCatalog } from '../lib/useMarketData';
import { mapTradeError, type RoundChange } from '../lib/trading';
import { usePractice } from './PracticeProvider';
import { RuleSummary } from './PracticeDetails';
import { StartingBalance } from './PracticePortfolio';
import { Button } from './ui';

const fields = [
  ['maxBuyUsd', 'Maximum per buy (USD)'], ['maxAllocationPercent', 'Maximum per asset (%)'], ['lossThresholdUsd', 'Pause at a loss of (USD)']
] as const;

function RuleEditor({ rules, resume, save }: { rules: Rules; resume: boolean; save: (input: RoundChange) => Promise<void> }) {
  const catalog = useMarketCatalog();
  const [draft, setDraft] = useState(rules);
  const [invalid, setInvalid] = useState(false);
  const choices = catalog.data?.instruments.filter(item => item.tradeEnabled || draft.allowlist?.includes(instrumentId.parse(item.id))) ?? [];
  return <form className="space-y-3 text-caption" onSubmit={event => {
    event.preventDefault();
    try {
      validateRules(rulesSchema.parse(draft), practiceNumeric);
    } catch { setInvalid(true); return; }
    setInvalid(false);
    void save({ action: resume ? 'resume' : 'rules', rules: draft });
  }}>
    <p>Leave a limit blank to turn it off. Limits apply to new buys. Your mix includes cash.</p>
    {fields.map(([key, label]) => <label className="block font-bold" key={key}>{label}
      <input className="field mt-1 block w-full min-w-0" inputMode="decimal" maxLength={10} placeholder="No limit" value={draft[key] ?? ''}
        onChange={e => setDraft({ ...draft, [key]: e.target.value || null })} />
    </label>)}
    <label className="flex min-h-10 items-center gap-2 font-bold">
      <input type="checkbox" checked={draft.allowlist !== null} onChange={e => setDraft({ ...draft, allowlist: e.target.checked ? choices.map(c => instrumentId.parse(c.id)) : null })} />Limit assets for buys
    </label>
    {draft.allowlist && <fieldset className="flex flex-wrap gap-x-4">
      <legend>Allowed assets (none selected blocks all buys)</legend>
      {choices.map(item => {
        const id = instrumentId.parse(item.id), list = draft.allowlist!;
        return <label key={id} className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={list.includes(id)}
          onChange={e => setDraft({ ...draft, allowlist: e.target.checked ? [...list, id] : list.filter(v => v !== id) })} />{item.symbol}</label>;
      })}
      {!choices.length && <p>Eligible assets are unavailable.</p>}
    </fieldset>}
    {resume && <p>Resuming won’t restore lost practice dollars. Your current value must be above any loss limit you keep.</p>}
    {invalid && <p role="alert" className="text-loss">Use positive values, up to $1,000,000 or 100%, with at most two decimal places.</p>}
    <Button type="submit" className="w-full">{resume ? 'Confirm resume' : 'Save rules'}</Button>
  </form>;
}

export function PracticeRules({ round }: { round: PracticeRound }) {
  const p = usePractice();
  const [mode, setMode] = useState<'resume' | 'rules' | 'archive' | 'reset' | null>(null);
  const [error, setError] = useState('');
  async function save(input: RoundChange) {
    setError('');
    try { await p.change(input); setMode(null); }
    catch (err) { setError(mapTradeError(err)); }
  }
  return <fieldset disabled={!p.ready || p.busy || p.retryChange || !!p.pending} className="mt-3 min-w-0 space-y-3">
    <p className="text-caption font-extrabold">{round.paused ? `${round.pauseReason === 'loss' ? 'Loss limit reached' : 'Paused by you'} · eligible sells are still available.` : 'Active solo round'}</p>
    <RuleSummary rules={round.rules} />
    {!mode ? <div className="flex flex-wrap gap-2">
      <Button variant="secondary" size="sm" onClick={() => setMode('rules')}>Edit rules</Button>
      {round.paused ? <Button variant="secondary" size="sm" onClick={() => setMode('resume')}>Review and resume</Button> :
        <Button variant="secondary" size="sm" onClick={() => void save({ action: 'pause' })}>Pause buys</Button>}
      <Button variant="ghost" size="sm" onClick={() => setMode('archive')}>Archive round</Button>
      <Button variant="ghost" size="sm" onClick={() => setMode('reset')}>Reset round</Button>
    </div> : <>
      {mode === 'archive' ? <>
        <p className="text-caption">Keep the holdings and receipts as read-only history? No assets will be sold.</p>
        <Button onClick={() => void save({ action: 'archive' })}>Confirm archive</Button>
      </> : mode === 'reset' ? <StartingBalance reset /> : <RuleEditor rules={round.rules} save={save} resume={mode === 'resume'} />}
      <Button variant="ghost" size="sm" onClick={() => { setMode(null); setError(''); }}>Cancel</Button>
    </>}
    {error && <p role="alert" className="text-caption text-loss">{error}</p>}
  </fieldset>;
}
