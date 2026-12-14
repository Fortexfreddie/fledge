import { useEffect, useState } from 'react';
import type { FinancialReceipt, PracticeRead, PracticeRound, observationHistorySchema } from '@fledge/contracts';
import { mapTradeError } from '../lib/trading';
import { usePractice } from './PracticeProvider';
import { Holdings } from './PracticePortfolio';
import { Credit, RuleSummary, symbol, Terms, usd, when } from './PracticeDetails';
import { Button } from './ui';

function Receipt({ row }: { row: FinancialReceipt }) {
  const { client } = usePractice();
  const [detail, setDetail] = useState<FinancialReceipt>();
  const [error, setError] = useState('');
  return <details className="border-t-2 border-line py-2" onToggle={e => {
    if (!e.currentTarget.open || detail) return;
    setError('');
    void client?.receipt(row.receiptId, row.roundId).then(setDetail).catch(err => setError(mapTradeError(err)));
  }}>
    <summary className="cursor-pointer py-2 font-extrabold text-brand-text">
      {row.action === 'buy' ? 'Bought' : 'Sold'} {symbol(row.instrumentId)} · {usd(row.amountUsd)} · {when(row.filledAt)}
    </summary>
    {detail ? <Terms trade={detail} /> : <p role="status">{error || 'Loading receipt…'}</p>}
  </details>;
}

function SavedValues({ roundId }: { roundId: string }) {
  const { client, guest } = usePractice();
  const [rows, setRows] = useState<ReturnType<typeof observationHistorySchema.parse>['observations']>([]);
  const [cursor, setCursor] = useState<string | null>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function load() {
    if (!client || busy || cursor === null) return;
    setBusy(true); setError('');
    try {
      const page = await client.observations(roundId, cursor);
      setRows(old => [...old, ...page.observations]); setCursor(page.nextCursor);
    } catch (err) { setError(mapTradeError(err)); } finally { setBusy(false); }
  }
  return <details className="mt-3" onToggle={e => { if (e.currentTarget.open && cursor === undefined) void load(); }}>
    <summary className="cursor-pointer py-2 font-extrabold text-brand-text">Saved valuations</summary>
    <p>These are individual checks while you used Fledge. Gaps aren’t filled in.{guest && ' This browser keeps up to 100 checks per round.'}</p>
    {rows.map(o => <p key={o.observationId} className="mt-2 num">{when(o.observedAt)} · {usd(o.valuation.totalValue)}</p>)}
    {!rows.length && cursor === null && <p>No saved checks yet.</p>}
    {error && <p role="alert">{error}</p>}
    {cursor !== null && <Button size="sm" variant="secondary" disabled={busy} onClick={() => void load()}>{busy ? 'Loading…' : 'Load valuations'}</Button>}
    <div className="mt-2"><Credit /></div>
  </details>;
}

export function PracticeHistory({ round }: { round: PracticeRound }) {
  const { client } = usePractice();
  const [rows, setRows] = useState<FinancialReceipt[]>([]);
  const [cursor, setCursor] = useState<string | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const id = round.roundId;
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      void client?.history(id).then(page => {
        if (active) { setRows(page.receipts); setCursor(page.nextCursor); setError(''); }
      }).catch(err => { if (active) setError(mapTradeError(err)); });
    });
    return () => { active = false; };
  }, [client, id, attempt]);
  async function more() {
    if (!cursor || !client || busy) return;
    setBusy(true);
    try {
      const page = await client.history(id, cursor);
      setRows(old => [...old, ...page.receipts]); setCursor(page.nextCursor); setError('');
    } catch (err) { setError(mapTradeError(err)); } finally { setBusy(false); }
  }
  return <div className="mt-4 text-caption text-ink-soft [overflow-wrap:anywhere]">
    <h3 className="mb-2 text-body font-extrabold text-ink">Transaction history</h3>
    {error ? <p role="alert">{error} <Button variant="ghost" size="sm" onClick={() => setAttempt(n => n + 1)}>Reload history</Button></p> :
      cursor === undefined ? <p>Loading history…</p> : !rows.length && <p>No transactions yet.</p>}
    {rows.map(row => <Receipt key={row.receiptId} row={row} />)}
    {cursor && <Button size="sm" variant="secondary" disabled={busy} onClick={() => void more()}>Older transactions</Button>}
    <SavedValues roundId={id} />
  </div>;
}

export function ArchivedRound({ round }: { round: PracticeRound }) {
  const { client } = usePractice();
  const [data, setData] = useState<PracticeRead>();
  const [error, setError] = useState('');
  return <details className="mt-3 border-t-2 border-line text-caption text-ink-soft" onToggle={e => {
    if (!e.currentTarget.open || data) return;
    setError('');
    void client?.detail(round.roundId).then(setData).catch(err => setError(mapTradeError(err)));
  }}>
    <summary className="cursor-pointer py-3 font-extrabold text-brand-text">Archived {when(round.archivedAt!)} · {usd(round.startingCash)} start</summary>
    {data ? <>
      <p className="mb-2">Read-only · Cash at archive: {usd(round.cash)}. Archiving didn’t sell your holdings.</p>
      <RuleSummary rules={round.rules} />
      <Holdings data={data} />
      <PracticeHistory round={round} />
    </> : <p>{error || 'Loading round…'}</p>}
  </details>;
}
