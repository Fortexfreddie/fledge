import {
  financialReceiptSchema, practiceQuotesSchema, practiceReadSchema, tradeCommandSchema,
  type FinancialReceipt, type InstrumentId, type PracticeObservation, type PracticeRead, type PracticeRound,
  type PrivateBuyContent, type Rules, type SnapshotSet
} from '@fledge/contracts';
import {
  afterTrade, averageCost, calculateTrade, heldInstruments, noRules, practiceNumeric, practicePolicy,
  previewDeadline, requireSnapshot, shouldLatchPause, snapshotEligibility, validateAmount, validateRules, valuePortfolio,
  type Portfolio
} from '@fledge/simulation-core';
import { ApiError, requestJson } from './api.ts';
import { getMarketPrice, parseCatalog } from './market.ts';
import { parsePreview, type PracticeClient } from './trading.ts';

interface GuestRound extends PracticeRead {
  receipts: FinancialReceipt[];
  observations: PracticeObservation[];
  privateContent: Record<string, PrivateBuyContent>;
}
export type GuestBook = { rounds: GuestRound[] };
export interface GuestStore {
  read(): Promise<GuestBook>;
  write<T>(apply: (book: GuestBook) => T): Promise<T>;
}
const fail = (code: string): never => { throw new ApiError(409, code, code); };
const uuid = () => crypto.randomUUID();
const iso = (ms: number) => new Date(ms).toISOString();

// No signed-in records or pending account commands enter this store. IndexedDB
// serializes read-modify-write across tabs; resolve only after the commit event.
export function deviceStore(signal: AbortSignal): GuestStore {
  let connection: Promise<IDBDatabase> | undefined;
  async function transaction<T>(write: boolean, apply: (book: GuestBook) => T) {
    connection ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('fledge.guest-practice.v1', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('practice');
      request.onerror = () => reject(new ApiError(0, 'STORAGE', 'Unable to open practice'));
      request.onsuccess = () => {
        const db = request.result;
        if (signal.aborted) db.close();
        else signal.addEventListener('abort', () => db.close(), { once: true });
        resolve(db);
      };
    });
    const db = await connection;
    signal.throwIfAborted();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction('practice', write ? 'readwrite' : 'readonly');
      const store = tx.objectStore('practice'), get = store.get('book');
      let output: T;
      get.onsuccess = () => {
        try {
          signal.throwIfAborted();
          const book: GuestBook = get.result ?? { rounds: [] };
          output = apply(book);
          if (write) store.put(book, 'book');
        } catch (error) { tx.abort(); reject(error); }
      };
      tx.onabort = () => reject(new ApiError(0, 'STORAGE', 'Practice save failed'));
      tx.oncomplete = () => resolve(output);
    });
  }
  return { read: () => transaction(false, book => book), write: apply => transaction(true, apply) };
}

const portfolio = (data: PracticeRead): Portfolio => ({ ...data.round, positions: data.positions });
function owned(book: GuestBook, id: string) {
  return book.rounds.find(d => d.round.roundId === id) ?? fail('NOT_FOUND');
}
function active(book: GuestBook, expected: PracticeRound, preserving = false) {
  const current = owned(book, expected.roundId);
  if (current.round.status !== 'active') return fail('ROUND_ARCHIVED');
  if (current.round.stateVersion !== expected.stateVersion || (!preserving && current.round.policyVersion !== practiceNumeric.version)) return fail('ROUND_CHANGED');
  return current;
}
function open(start: string, rules: Rules = noRules): GuestRound {
  const cash = validateAmount(start, practiceNumeric);
  return { round: { roundId: uuid(), startingCash: cash, cash, status: 'active', paused: false, pauseReason: null,
    stateVersion: 0, ruleVersion: 0, rules, policyVersion: practiceNumeric.version, createdAt: iso(Date.now()), archivedAt: null },
    positions: [], receipts: [], observations: [], privateContent: {} };
}
function latch(data: GuestRound, marks: SnapshotSet, now: number) {
  const p = portfolio(data), value = valuePortfolio(p, marks, now, practicePolicy);
  if (!p.paused && shouldLatchPause(p, value, data.round.rules, practiceNumeric)) {
    data.round.paused = true;
    data.round.pauseReason = 'loss';
    data.round.stateVersion++;
  }
  return value;
}

async function prices(ids: InstrumentId[], target?: InstrumentId) {
  const marks: SnapshotSet = {};
  // Never substitute displayed prices. A portfolio can span the entire paper
  // list: fetch all current marks in one bounded, uncached server request.
  if (ids.length > 1) {
    const result = await requestJson(`/api/v1/instruments/quotes?ids=${ids.join(',')}`, practiceQuotesSchema.parse,
      { public: true }).catch(() => null);
    for (const s of result?.snapshots ?? []) {
      if (ids.includes(s.instrumentId) && !snapshotEligibility(s, Date.now(), practicePolicy)) marks[s.instrumentId] = s;
    }
  } else if (ids[0]) {
    const id = ids[0], q = await getMarketPrice(id, true).catch(() => null);
    if (q?.valuationEnabled && (id !== target || q.tradeEnabled) && !snapshotEligibility(q.snapshot, Date.now(), practicePolicy)) marks[id] = q.snapshot;
  }
  // A display request may have been in flight before the learner confirmed.
  // Get a new, uncached registration decision after *all* quote reads settle.
  if (target) {
    const catalog = await requestJson('/api/v1/instruments', parseCatalog, { public: true });
    for (const id of ids) {
      const item = catalog.instruments.find(c => c.id === id);
      if (!item?.valuationEnabled || (id === target && !item.tradeEnabled)) delete marks[id];
    }
  }
  return marks;
}
function page<T>(items: T[], cursor?: string) {
  const end = cursor === undefined ? items.length : Number(cursor), start = Math.max(0, end - 10);
  return { items: items.slice(start, end).reverse(), nextCursor: start ? String(start) : null };
}
export function guestPractice(store: GuestStore, quote = prices): PracticeClient {
  async function fetchHeld(r: PracticeRound, target?: InstrumentId) {
    const data = active(await store.read(), r);
    return quote(heldInstruments(data.positions, target), target);
  }
  return {
    async list() {
      const rounds = (await store.read()).rounds.map(d => d.round);
      return { rounds, activeRoundId: rounds.find(r => r.status === 'active')?.roundId ?? null, nextCursor: null };
    },
    async detail(id) { return practiceReadSchema.parse(owned(await store.read(), id)); },
    async observe(round) {
      const marks = await fetchHeld(round);
      return store.write(book => {
        const d = active(book, round), now = Date.now();
        const valuation = latch(d, marks, now);
        const observation = { observationId: uuid(), roundId: round.roundId, roundVersion: d.round.stateVersion,
          observedAt: iso(now), policyVersion: round.policyVersion, valuation, snapshots: Object.values(marks) };
        const last = d.observations.at(-1);
        if (!last || last.roundVersion !== observation.roundVersion || last.valuation.status !== valuation.status ||
            (observation.snapshots.length && now - Date.parse(last.observedAt) >= 60000)) {
          d.observations.push(observation);
          if (d.observations.length > 100) d.observations.shift();
        }
        return practiceReadSchema.parse({ round: d.round, positions: d.positions, observation });
      });
    },
    async change(round, input) {
      const marks = round && (input.action === 'resume' || input.action === 'rules') ? await fetchHeld(round) : {};
      await store.write(book => {
        if (input.action === 'create') {
          if (book.rounds.some(d => d.round.status === 'active')) fail('ACTIVE_ROUND_EXISTS');
          book.rounds.unshift(open(input.startingCash));
          return;
        }
        if (!round) return fail('ROUND_CHANGED');
        const data = active(book, round, input.action === 'archive' || input.action === 'reset'), r = data.round, now = Date.now();
        if (input.action === 'archive' || input.action === 'reset') {
          if (input.action === 'reset') book.rounds.unshift(open(input.startingCash, validateRules(r.rules, practiceNumeric)));
          r.status = 'archived'; r.archivedAt = iso(now);
        } else if (input.action === 'pause') {
          r.paused = true; r.pauseReason ??= 'manual';
        } else if ('rules' in input) {
          r.rules = validateRules(input.rules, practiceNumeric);
          r.ruleVersion++;
          if (input.action === 'resume') {
            if (!r.paused) return fail('ROUND_CHANGED');
            r.paused = false; r.pauseReason = null;
            const p = portfolio(data), v = valuePortfolio(p, marks, now, practicePolicy);
            if (r.rules.lossThresholdUsd && v.status !== 'complete') fail('VALUATION_INCOMPLETE');
            if (shouldLatchPause(p, v, r.rules, practiceNumeric)) fail('LOSS_THRESHOLD_STILL_BREACHED');
          } else latch(data, marks, now);
        }
        r.stateVersion++;
      });
    },
    async preview({ round }, raw) {
      const command = tradeCommandSchema.parse(raw), id = command.instrumentId;
      const marks = await fetchHeld(round, id);
      const preview = await store.write(book => {
        const d = active(book, round), now = Date.now();
        const snapshot = requireSnapshot(marks[id], now, practicePolicy);
        latch(d, marks, now);
        if (d.round.paused && command.action === 'buy') return null;
        const calculation = calculateTrade(portfolio(d), command, snapshot, marks, round.rules, now, practicePolicy);
        const { rulesChecked, pauseAfterFill, ...terms } = calculation;
        void pauseAfterFill;
        return parsePreview({ ...terms, contractVersion: '1', previewId: uuid(), roundId: round.roundId, instrumentId: id,
          action: command.action, closePosition: command.closePosition, rules: round.rules, stateVersion: d.round.stateVersion,
          ruleOutcomes: rulesChecked, snapshot, expiresAt: iso(previewDeadline(snapshot, now, practicePolicy)),
          policyVersion: round.policyVersion, simulated: true, modeledFeesAndSlippage: false }, round.roundId, command);
      });
      if (!preview) return fail('LOSS_PAUSED');
      return { preview, command };
    },
    async confirm(pair, review) {
      const initial = owned(await store.read(), pair.roundId);
      const existing = initial.receipts.find(r => r.previewId === pair.previewId);
      if (existing) return existing;
      if (!review || review.preview.previewId !== pair.previewId) return fail('PREVIEW_INVALIDATED');
      const { command, preview: p } = review;
      const marks = await quote(heldInstruments(initial.positions, p.instrumentId), p.instrumentId);
      const receipt = await store.write(book => {
        const prior = owned(book, pair.roundId).receipts.find(r => r.previewId === pair.previewId);
        if (prior) return prior;
        const d = active(book, { ...initial.round, stateVersion: p.stateVersion }), now = Date.now();
        if (now >= Date.parse(p.expiresAt)) return fail('PREVIEW_EXPIRED');
        parsePreview(p, pair.roundId, command);
        requireSnapshot(marks[p.instrumentId], now, practicePolicy);
        latch(d, marks, now);
        if (command.action === 'buy' && d.round.paused) return null;
        const terms = calculateTrade(portfolio(d), command, p.snapshot, marks, d.round.rules, now, practicePolicy);
        for (const k of ['amountUsd', 'units', 'acceptedPrice', 'resultingCash', 'roundingResidualUsd', 'basisRemovedUsd', 'realizedPnlUsd'] as const) {
          if (terms[k] !== p[k]) return fail('PREVIEW_INVALIDATED');
        }
        const r = financialReceiptSchema.parse({ contractVersion: '1', receiptId: uuid(), previewId: p.previewId, roundId: pair.roundId,
          instrumentId: p.instrumentId, action: p.action, amountUsd: p.amountUsd, units: p.units, acceptedPrice: p.acceptedPrice,
          resultingCash: terms.resultingCash, roundingResidualUsd: terms.roundingResidualUsd, basisRemovedUsd: terms.basisRemovedUsd,
          realizedPnlUsd: terms.realizedPnlUsd, snapshot: p.snapshot, filledAt: iso(now), policyVersion: p.policyVersion, simulated: true, modeledFeesAndSlippage: false });
        d.positions = afterTrade(portfolio(d), terms).positions.map(pos => ({ ...pos, averageCostUsd: averageCost(pos, practiceNumeric) }));
        d.round.cash = terms.resultingCash; d.round.stateVersion++;
        if (terms.pauseAfterFill) { d.round.paused = true; d.round.pauseReason ??= 'loss'; }
        d.receipts.push(r);
        if (command.privateContent) d.privateContent[r.receiptId] = command.privateContent;
        return r;
      });
      return receipt ?? fail('LOSS_PAUSED');
    },
    async history(id, cursor) {
      const { items, nextCursor } = page(owned(await store.read(), id).receipts, cursor);
      return { contractVersion: '1', receipts: items, nextCursor };
    },
    async observations(id, cursor) {
      const { items, nextCursor } = page(owned(await store.read(), id).observations, cursor);
      return { contractVersion: '1', observations: items, nextCursor };
    },
    async receipt(id, roundId) {
      return owned(await store.read(), roundId).receipts.find(r => r.receiptId === id) ?? fail('NOT_FOUND');
    }
  };
}
