import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation, useMatch } from 'react-router';
import type { FinancialReceipt, PracticeRead, PracticeRound } from '@fledge/contracts';
import { eligibleUntil, practicePolicy } from '@fledge/simulation-core';
import { ApiError, type AccountScope } from '../lib/api';
import { deviceStore, guestPractice } from '../lib/guest';
import { accountPractice, definiteRejection, mapTradeError, pendingConfirmation, type Confirmation, type PracticeClient, type Review, type RoundChange } from '../lib/trading';
import { subscribePrices } from '../lib/useMarketData';
import { useSession } from './SessionProvider';

interface State {
  client: PracticeClient | null;
  data: PracticeRead | null;
  archived: PracticeRound[];
  ready: boolean;
  busy: boolean;
  error: string;
  pending: Confirmation | null;
  receipt: FinancialReceipt | null;
  retryChange: boolean;
}
const empty: State = { client: null, data: null, archived: [], ready: false, busy: false, error: '', pending: null, receipt: null, retryChange: false };
type Change = { input: RoundChange; round: PracticeRound | null; key: string };

// One owner, one set of reads and one writer. Late responses cannot replace a
// newer projection, repopulate a signed-out account, or mutate a new round.
function practiceSession(scope: AccountScope | undefined, update: (s: State) => void) {
  const controller = new AbortController();
  const client = scope ? accountPractice(scope) : guestPractice(deviceStore(controller.signal));
  const storage = `fledge.confirm.v1.${scope?.accountId ?? 'guest'}`;
  let state: State = { ...empty, client }, sequence = 0, reading = false;
  let uncertain: Change | null = null;
  const alive = () => !controller.signal.aborted && !scope?.signal.aborted;
  function publish(patch: Partial<State>) {
    if (!alive()) return;
    state = { ...state, ...patch };
    update(state);
  }
  function saved() {
    if (!scope) return null;
    try { return pendingConfirmation(localStorage.getItem(storage)); }
    catch { throw new ApiError(0, 'STORAGE', 'Cannot safely restore the last confirmation.'); }
  }
  async function refresh(force = false, expected?: PracticeRound): Promise<void> {
    if (!alive() || (!force && (reading || state.busy || document.hidden))) return;
    const serial = ++sequence;
    reading = true;
    try {
      const pending = saved();
      if (pending?.key !== state.pending?.key) publish({ pending });
      let archived = state.archived;
      let round = expected;
      // Observe is version-checked under the writer lock. For a known round it
      // returns the entire active portfolio without reloading every archive.
      if (!round) {
        let page = await client.list();
        const id = page.activeRoundId, rounds = [...page.rounds];
        while (page.nextCursor && alive() && serial === sequence) {
          page = await client.list(page.nextCursor);
          rounds.push(...page.rounds);
        }
        if (!alive() || serial !== sequence) return;
        archived = rounds.filter(r => r.status === 'archived').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        if (id) round = rounds.find(r => r.roundId === id) ?? (await client.detail(id)).round;
      }
      if (!alive() || serial !== sequence) return;
      let data: PracticeRead | null = null;
      if (round) {
        const id = round.roundId;
        if (round.status !== 'active') throw new ApiError(409, 'ROUND_CHANGED', 'Round changed');
        const prior = state.data;
        // A cash-only round doesn't need repeated valuation writes.
        if (!force && prior?.round.roundId === id && prior.round.stateVersion === round.stateVersion &&
          prior.observation && !prior.positions.some(p => /[1-9]/.test(p.units))) data = prior;
        else {
          try { data = await client.observe(round); }
          catch (error) {
            if (!alive() || serial !== sequence) return;
            if (error instanceof ApiError && ['ROUND_CHANGED', 'ROUND_ARCHIVED'].includes(error.code) && (expected || !force)) return refresh(true);
            if (error instanceof ApiError && (error.status === 429 || error.status === 0)) throw error;
            const detail = await client.detail(id);
            if (detail.round.status !== 'active') throw error;
            if (serial === sequence) publish({ data: detail, archived, pending: saved(), ready: true, error: mapTradeError(error) });
            return;
          }
        }
      }
      if (serial === sequence) publish({ data, archived, pending: saved(), ready: true, error: '' });
    } catch (error) {
      if (serial === sequence) publish({ ready: false, error: mapTradeError(error), data: null });
    } finally { if (serial === sequence) reading = false; }
  }
  function begin() {
    if (!alive() || state.busy) throw new ApiError(409, 'ROUND_CHANGED', 'Command already pending');
    sequence++; reading = false;
    publish({ busy: true });
  }
  async function change(input?: RoundChange) {
    if (state.pending || saved() || (!uncertain && (!input || !state.ready))) throw new ApiError(409, 'REFRESH_REQUIRED', 'Refresh before continuing');
    const command = uncertain ?? { round: state.data?.round ?? null, input: input!, key: crypto.randomUUID() };
    begin();
    let expected: PracticeRound | undefined;
    try {
      const result = await client.change(command.round, command.input, command.key);
      if (!uncertain && result && result.status === 'active' && command.input.action !== 'reset') expected = result;
      uncertain = null;
      publish({ retryChange: false, receipt: null });
    } catch (error) {
      if (scope && error instanceof ApiError && (error.uncertain || error.code === 'RETRY_REQUIRED' || (uncertain && !definiteRejection(error)))) uncertain = command;
      else uncertain = null;
      publish({ retryChange: !!uncertain });
      throw error;
    } finally {
      await refresh(true, expected);
      publish({ busy: false });
    }
  }
  async function confirm(review?: Review) {
    if (uncertain) return;
    begin();
    let expected: PracticeRound | undefined;
    try {
      if (!scope) return await sendConfirmation(review);
      // Serialize the read/reserve/retire sequence for this account across tabs.
      // A tab crash releases the lock but leaves the durable retry pair intact.
      if (!navigator.locks) throw new ApiError(0, 'STORAGE', 'Cannot reserve confirmation.');
      const receipt = await navigator.locks.request(storage, { signal: scope.signal }, () => sendConfirmation(review));
      if (receipt && review && state.data) {
        // This is only an optimistic concurrency token, never a local fill.
        expected = { ...state.data.round, stateVersion: review.preview.stateVersion + 1 };
      }
      return receipt;
    } finally {
      await refresh(true, expected);
      publish({ busy: false });
    }
  }
  async function sendConfirmation(review?: Review) {
    if (!alive()) return;
    let pair: Confirmation | null = null;
    try {
      const pending = saved();
      if (review) {
        const { roundId, previewId } = review.preview;
        if (pending || !state.ready || roundId !== state.data?.round.roundId) throw new ApiError(409, 'ROUND_CHANGED', 'State changed');
        pair = { roundId, previewId, key: crypto.randomUUID() };
        if (scope) {
          try { localStorage.setItem(storage, JSON.stringify(pair)); }
          catch { throw new ApiError(0, 'STORAGE', 'Cannot save a retry key.'); }
        }
      } else if (pending && pending.key === state.pending?.key) pair = pending;
      if (!pair) throw new ApiError(409, 'REFRESH_REQUIRED', 'Refresh before continuing');
      const receipt = await client.confirm(pair, review);
      if (alive()) {
        if (scope && saved()?.key === pair.key) localStorage.removeItem(storage);
        publish({ pending: null, receipt });
      }
      return receipt;
    } catch (error) {
      // An interrupted response (including malformed 2xx) is not a rejection.
      // Only a definite domain outcome releases the original pair.
      if (alive() && scope && pair && definiteRejection(error) && saved()?.key === pair.key) localStorage.removeItem(storage);
      throw error;
    }
  }
  function onStorage(e: StorageEvent) {
    if (e.key !== storage || state.busy) return;
    // Reservation doesn't change the ledger. Only retirement needs a read.
    try { publish({ pending: saved() }); }
    catch (error) { publish({ ready: false, error: mapTradeError(error) }); return; }
    if (!state.pending && !document.hidden) void refresh(true);
  }
  window.addEventListener('storage', onStorage);
  publish({});
  return {
    refresh, change, confirm, dismiss: () => publish({ receipt: null }),
    tick() {
      const held = state.data?.positions.some(p => /[1-9]/.test(p.units));
      return refresh(false, held ? state.data?.round : undefined);
    },
    close() { controller.abort(); window.removeEventListener('storage', onStorage); }
  };
}

function usePracticeState() {
  const { session } = useSession();
  const { pathname } = useLocation();
  const scope = session.status === 'authenticated' ? session.scope : undefined;
  const guest = session.status === 'signed-out';
  const enabled = !!scope || guest;
  const workspace = useMatch('/workspace');
  const visible = !!workspace || pathname === '/portfolio' || pathname.startsWith('/explore/');
  const owner = useMemo(() => ({}), [scope, guest]);
  const [view, setView] = useState({ owner, state: empty });
  const current = useRef<ReturnType<typeof practiceSession> | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const store = practiceSession(scope, state => setView({ owner, state }));
    current.current = store;
    return () => { current.current = null; store.close(); };
  }, [owner, enabled, scope]);
  useEffect(() => {
    if (!visible || !enabled) return;
    const reload = () => { void current.current?.refresh(); };
    let active = true;
    queueMicrotask(() => { if (active) reload(); });
    const unsubscribe = subscribePrices(() => { void current.current?.tick(); });
    return () => { active = false; unsubscribe(); };
  }, [owner, visible, enabled]);
  const state = view.owner === owner ? view.state : empty;
  const observation = state.data?.observation;
  const [, redraw] = useState(0);
  const deadline = Math.min(...(observation?.snapshots.map(s => eligibleUntil(s, practicePolicy)) ?? []));
  useEffect(() => {
    if (!Number.isFinite(deadline)) return;
    const timer = window.setTimeout(() => redraw(v => v + 1), Math.max(0, deadline - Date.now() + 1));
    return () => window.clearTimeout(timer);
  }, [deadline]);
  const unavailable = session.status === 'expired' ? 'Your session ended. Sign in again to see your practice round.' : session.status === 'unavailable' ? session.message : '';
  return {
    ...state, guest, error: unavailable || state.error, observation: deadline > Date.now() ? observation : undefined,
    refresh: () => current.current?.refresh(true), change: (input?: RoundChange) => current.current?.change(input),
    confirm: (review?: Review) => current.current?.confirm(review), dismiss: () => current.current?.dismiss()
  };
}
const PracticeContext = createContext<ReturnType<typeof usePracticeState> | null>(null);
export function PracticeProvider({ children }: { children: ReactNode }) {
  return <PracticeContext value={usePracticeState()}>{children}</PracticeContext>;
}
export function usePractice() {
  const context = useContext(PracticeContext);
  if (!context) throw new Error('PracticeProvider required');
  return context;
}
