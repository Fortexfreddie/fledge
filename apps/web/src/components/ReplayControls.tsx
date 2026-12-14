import { useEffect, useState, type ReactNode } from 'react';
import { ApiError } from '../lib/api';
import { displayValue, fixed, replayAmount, replayMessage, type ReplayValuation } from '../lib/replay';
import { Button, Card, Eyebrow, Skeleton } from './ui';

export const summaryClass = 'min-h-11 cursor-pointer py-3 text-caption font-extrabold text-brand-text';
export const labelClass = 'block min-w-0 text-caption font-extrabold';

/** Render only the current choice, even between a keystroke and effect cleanup. */
export function useReplayRead<T>(load: ((signal: AbortSignal) => Promise<T>) | null, delay = 0) {
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<{ load: typeof load; retry: number; data?: T; error?: string; changed?: boolean }>();
  useEffect(() => {
    if (!load) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const data = await load(controller.signal);
        if (!controller.signal.aborted) setState({ load, retry, data });
      } catch (e) {
        if (!controller.signal.aborted) setState({ load, retry, error: replayMessage(e), changed: e instanceof ApiError && e.code === 'REPLAY_OBSERVATION_CHANGED' });
      }
    }, delay);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [load, retry, delay]);
  const current = state?.load === load && state.retry === retry ? state : undefined;
  return { data: current?.data, previous: state?.data, error: current?.error, changed: current?.changed, reload: () => setRetry(v => v + 1) };
}

export function ReplayStatus({ error, reload, changed, loading = 'Loading historical prices…' }: {
  error?: string; reload: () => void; changed?: boolean; loading?: string
}) {
  return error ? <div className="mt-3">
    <p role="alert" className="text-caption font-bold text-ink-soft">{error}</p>
    <Button variant="secondary" size="sm" className="mt-3" onClick={reload}>{changed ? 'Reload history' : 'Try again'}</Button>
  </div> : <div className="mt-3" role="status"><p className="text-caption text-ink-soft">{loading}</p><Skeleton className="mt-3 h-16 w-full" /></div>;
}

export function AmountField({ label, value, set, percent = false, invalid = false }: {
  label: string; value: string; set: (v: string) => void; percent?: boolean; invalid?: boolean
}) {
  return <label className={labelClass}>{label}
    <input className="field num mt-1" type="text" inputMode={percent ? 'numeric' : 'decimal'} maxLength={percent ? 3 : 10}
      value={value} aria-invalid={invalid} onChange={e => set(e.target.value)} />
  </label>;
}

export function Comparison({ initial, before, symbol, first, second, children }: {
  initial: ReplayValuation; before: ReplayValuation; symbol: string; first: string; second: string; children: ReactNode
}) {
  return <div className="mt-5 border-t-2 border-line pt-5">
    <h2 className="text-title">What changed?</h2>
    <p className="mt-2 text-caption font-bold text-ink-soft">You held the same amount of {symbol} on both dates. Only the price could change.</p>
    <details><summary className={summaryClass}>Exact fractional quantity</summary><p className="num break-all">{initial.units} {symbol}</p></details>
    <table className="mt-3 w-full table-fixed text-left text-caption [overflow-wrap:anywhere] max-[360px]:text-[12px]">
      <caption className="sr-only">Practice portfolio in virtual USD and share invested in {symbol}</caption>
      <thead><tr><th className="py-2 max-sm:w-[24%]">Virtual USD</th><th className="text-right">{first}</th><th className="text-right">{second}</th></tr></thead>
      <tbody>{([
        ['Cash', 'cashUsd'], ['Holding', 'holdingValueUsd'], ['Total', 'portfolioValueUsd'], [`${symbol} share`, 'allocationPercent']
      ] as const).map(([label, key]) => <tr key={key} className="border-t-2 border-line">
        <th scope="row" className="py-2">{label}</th>
        {[initial, before].map((v, i) => <td key={i} className="num pl-0.5 text-right font-bold sm:pl-1" title={v[key]}>{displayValue(v[key], key !== 'allocationPercent')}</td>)}
      </tr>)}</tbody>
    </table>
    <div className="mt-3 text-body text-ink-soft [overflow-wrap:anywhere]">{children}</div>
  </div>;
}

type Proposal = { allowed: boolean; reason: string | null; after: ReplayValuation | null; unitsBought: string | null; roundingResidualUsd: string | null };
export interface Preview {
  before: ReplayValuation; maxAllowedBuyUsd: string; purchase: Proposal | null; alreadyOverLimit?: boolean; availableAllocationPercent?: string
}

function Outcome({ purchase, symbol, limit }: { purchase: Proposal; symbol: string; limit: string }) {
  if (!purchase.after) return <p><strong>Not enough cash.</strong> The amount exceeds your virtual cash, so there’s no projected purchase.</p>;
  const raw = purchase.after.allocationPercent;
  const tooClose = !purchase.allowed && fixed(raw, 4) === `${limit}.0000`;
  return <>
    <p><strong>{purchase.allowed ? 'It fits.' : 'Over the limit.'}</strong> {symbol} would make up <strong className="num">{tooClose ? `just over ${limit}%` : displayValue(raw, false)}</strong> of the portfolio. Your limit is {limit}%.</p>
    <p className="mt-2 text-caption font-bold text-ink-soft">That would add <span className="num">{purchase.unitsBought} {symbol}</span> and leave {displayValue(purchase.after.cashUsd)} in cash.</p>
    <details className="mt-1 text-caption text-ink-soft"><summary className={summaryClass}>See the calculation</summary>
      Holding {displayValue(purchase.after.holdingValueUsd)} ÷ total {displayValue(purchase.after.portfolioValueUsd)} × 100. The server checks the unrounded values.
      <p className="num mt-2">Allocation: {raw}%</p><p className="num mt-1">Unit rounding difference: ${purchase.roundingResidualUsd}</p>
    </details>
  </>;
}

export function Decision({ symbol, limit, amount, setAmount, preview, status, reset, date, kept, setKept }: {
  symbol: string; limit: string; amount: string; setAmount: (value: string) => void; preview?: Preview; status: ReactNode;
  reset: () => void; date: string; kept: boolean; setKept: (value: boolean) => void
}) {
  const invalid = !replayAmount.safeParse(amount).success;
  return <Card tone="learn" className="min-w-0 p-5 sm:p-6 [overflow-wrap:anywhere]">
    <Eyebrow tone="learn">{date} · Virtual USD</Eyebrow>
    <h2 className="mt-2 text-title">{kept ? 'You kept your cash.' : 'How much more fits?'}</h2>
    {!kept && <div className="mt-4">
      <AmountField label="Additional purchase (virtual USD)" value={amount} set={setAmount} invalid={invalid} />
      {invalid && <p className="mt-2 text-caption font-bold" role="alert">Enter $0.01 to $1,000,000, with up to two decimal places.</p>}
    </div>}
    <div role="status" className="mt-4 text-body">
      {preview ? kept ? <p>You still have {displayValue(preview.before.cashUsd)} available. Keeping it leaves your {symbol} holding unchanged.</p> : <>
        {preview.purchase && <Outcome purchase={preview.purchase} symbol={symbol} limit={limit} />}
        <dl className="mt-3 space-y-2 border-t-2 border-learn pt-4 text-caption font-extrabold">
          {[[ 'Available cash', displayValue(preview.before.cashUsd) ], [ 'Share invested', displayValue(preview.before.allocationPercent, false) ],
            ...(preview.availableAllocationPercent ? [['Room under limit', `${displayValue(preview.availableAllocationPercent, false).replace('%', '')} pp`]] : []),
            [ `Most that fits (${limit}% limit)`, displayValue(preview.maxAllowedBuyUsd) ]].map(([key, value]) =>
            <div key={key} className="flex flex-wrap justify-between gap-1"><dt>{key}</dt><dd className="num">{value}</dd></div>)}
        </dl>
        <p className="mt-3 text-caption font-bold text-ink-soft">{preview.alreadyOverLimit ? 'Your holding already exceeds the limit. You can keep it without adding more.' :
          'Cash is what you have left. Your limit caps the share in one asset.'} {preview.availableAllocationPercent && 'Room is measured in percentage points (pp).'}</p>
      </> : status}
    </div>
    <div className="mt-4 grid gap-3">
      {!kept && preview && preview.maxAllowedBuyUsd !== '0.00' && (invalid || fixed(amount, 2) !== preview.maxAllowedBuyUsd) && <Button variant="secondary" onClick={event => { event.currentTarget.closest('section')?.querySelector('input')?.focus(); setAmount(preview.maxAllowedBuyUsd); }}>Try {displayValue(preview.maxAllowedBuyUsd)}</Button>}
      {preview && <Button variant="secondary" onClick={() => setKept(!kept)}>{kept ? 'Try another amount' : 'Keep cash'}</Button>}
      <Button variant="ghost" size="sm" onClick={reset}>Start again</Button>
    </div>
  </Card>;
}
