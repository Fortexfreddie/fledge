import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gt, lt, sql } from 'drizzle-orm';
import { createHash, randomUUID } from 'node:crypto';
import {
  createRoundSchema, financialReceiptSchema, financialHistoryQuerySchema, idempotencyKeySchema,
  requestException, tradeCommandSchema, type FinancialReceipt, type ReferenceSnapshot, type Rules, type TradeCommand
} from '@fledge/contracts';
import { averageCost, heldInstruments, noRules, previewDeadline, requireSnapshot, shouldLatchPause, validateAmount, validateRules, valuePortfolio, type Portfolio } from '@fledge/simulation-core';
import { evaluate } from '../family/purchase';
import { staleAuthority } from '../family/authority';
import { exceptions } from '../../platform/schema';
import { Database, type Transaction } from '../../platform/database';
import { ApiError } from '../../platform/errors';
import { cashJournal, fills, idempotency, learnerStates, learningContent, positions, previewLearning, previews, rounds, snapshots, ruleRevisions } from '../../platform/schema';
import { Clock, TradingRuntime } from './runtime';
import { lockOwnedRound, lockLearner } from '../rounds/locking';
import { openRound } from '../rounds/new-round';

const operation = 'confirm-trade-v1';
type Round = typeof rounds.$inferSelect;
type Preview = typeof previews.$inferSelect;
type Fill = typeof fills.$inferSelect;
type Blocked = { status: 'blocked'; code: 'LOSS_PAUSED'; message: string };

@Injectable()
export class TradingService {
  constructor(private readonly database: Database, private readonly runtime: TradingRuntime, private readonly clock: Clock) {}

  private async lockRound(tx: Transaction, actorId: string, roundId: string) {
    // READ COMMITTED, common writer ordering: stable learner -> rounds (ID
    // ascending if multiple) -> preview -> positions (instrument ascending).
    // No network calls under these locks. All future authority writers must
    // use this protocol, including reset/pairing/import/pause/rule revision.
    return lockOwnedRound(tx, actorId, roundId);
  }

  private async ownedRound(actorId: string, roundId: string) {
    const [round] = await this.database.requireDb().select().from(rounds).where(and(eq(rounds.id, roundId), eq(rounds.ownerId, actorId)));
    if (!round) throw new ApiError(404, 'NOT_FOUND', 'Round not found.');
    return round;
  }
  private portfolio(round: Round, held: Portfolio['positions']): Portfolio {
    return { startingCash: round.startingCash, cash: round.cash, paused: round.paused, positions: held };
  }
  private async held(roundId: string) {
    return this.database.requireDb().select().from(positions).where(eq(positions.roundId, roundId)).orderBy(asc(positions.instrumentId));
  }
  private active(round: Round, selectedRoundId: string | null) {
    if (round.status !== 'active') throw new ApiError(409, 'ROUND_ARCHIVED', 'Archived rounds are read-only.');
    if (selectedRoundId !== round.id) throw new ApiError(409, 'PREVIEW_INVALIDATED', 'The selected round changed.');
  }
  private async bump(tx: Transaction, actorId: string) {
    await tx.update(learnerStates).set({ version: sql`${learnerStates.version} + 1` }).where(eq(learnerStates.accountId, actorId));
  }
  private blockedPause(): Blocked { return { status: 'blocked', code: 'LOSS_PAUSED', message: 'New buys are paused for review. Eligible sells remain available.' }; }

  async createRound(actorId: string, input: unknown) {
    const command = createRoundSchema.parse(input), policy = this.runtime.policy();
    const startingCash = validateAmount(command.startingCash, policy.numeric);
    const rules = validateRules(command.rules ?? noRules, policy.numeric);
    return this.database.requireDb().transaction(async (tx) => {
      const learner = await lockLearner(tx, actorId);
      if (learner.activeRoundId) throw new ApiError(409, 'ACTIVE_ROUND_EXISTS', 'Explicitly archive or reset your existing round.');
      const round = await openRound(tx, actorId, startingCash, rules, policy.numeric.version, this.clock.now());
      return { contractVersion: '1', roundId: round.id, startingCash, cash: startingCash, status: 'active', policyVersion: policy.numeric.version };
    }, { isolationLevel: 'read committed' });
  }

  async createPreview(actorId: string, roundId: string, input: unknown) {
    const result = await this.prepare(actorId, roundId, input);
    if (result.status === 'requested') throw staleAuthority();
    return result;
  }

  async ask(actorId: string, raw: unknown) {
    const input = requestException.parse(raw);
    // A projection needs a structurally valid engine command. No private content
    // is requested, stored, or attached to this calculation-only branch.
    const result = await this.prepare(actorId, input.roundId, { contractVersion: '1', action: 'buy', instrumentId: input.instrumentId,
      amountUsd: input.amountUsd, privateContent: { reason: 'other' } }, input);
    if (result.status === 'blocked') throw new ApiError(409, result.code, result.message);
    if (result.status !== 'requested') throw staleAuthority();
    return { requestId: result.requestId };
  }

  private async prepare(actorId: string, roundId: string, input: unknown, ask?: ReturnType<typeof requestException.parse>) {
    const command = tradeCommandSchema.parse(input), policy = this.runtime.policy();
    const initial = await this.ownedRound(actorId, roundId);
    if (initial.status !== 'active') throw new ApiError(409, 'ROUND_ARCHIVED', 'Archived rounds are read-only.');
    if (initial.policyVersion !== policy.numeric.version) throw new ApiError(503, 'NUMERIC_POLICY_UNAVAILABLE', 'The original numeric policy for this round is required.');
    const held = await this.held(roundId);
    const fetched = await this.runtime.fetchSnapshots(heldInstruments(held, command.instrumentId));
    return this.database.requireDb().transaction(async (tx) => {
      const { learner, round } = await this.lockRound(tx, actorId, roundId);
      this.active(round, learner.activeRoundId);
      if (round.stateVersion !== initial.stateVersion || round.ruleVersion !== initial.ruleVersion) throw new ApiError(409, 'REFRESH_REQUIRED', 'Round changed while prices were fetched. Create a new preview.');
      const lockedHeld = await tx.select().from(positions).where(eq(positions.roundId, roundId)).orderBy(asc(positions.instrumentId)).for('update');
      const data = await this.runtime.recheck(fetched, tx, command.instrumentId);
      const now = this.clock.now(); // after lock waits, not before
      const accepted = requireSnapshot(data[command.instrumentId], now.getTime(), policy);
      const portfolio = this.portfolio(round, lockedHeld);
      const valuation = valuePortfolio(portfolio, data, now.getTime(), policy);
      const paused = shouldLatchPause(portfolio, valuation, round.rules, policy.numeric);
      if (paused && !round.paused && command.action === 'buy') {
        await tx.update(rounds).set({ paused: true, pauseReason: 'loss', stateVersion: sql`${rounds.stateVersion} + 1` }).where(eq(rounds.id, roundId));
        await this.bump(tx, actorId);
        return this.blockedPause(); // domain outcome commits; never throw here
      }
      const evaluated = await evaluate(tx, round, { ...portfolio, paused }, command, accepted, data, now, policy, ask ?? 'preview');
      if (evaluated.requestId) return { status: 'requested' as const, requestId: evaluated.requestId };
      const { terms, grant } = evaluated;
      if (!terms) throw staleAuthority();
      if (paused && !round.paused) {
        await tx.update(rounds).set({ paused: true, pauseReason: 'loss', stateVersion: sql`${rounds.stateVersion} + 1` }).where(eq(rounds.id, roundId));
        await this.bump(tx, actorId);
      }
      await tx.insert(snapshots).values({ id: accepted.snapshotId, instrumentId: accepted.instrumentId, decimalPrice: accepted.decimalPrice, facts: accepted, retrievedAt: new Date(accepted.retrievedAt) }).onConflictDoNothing();
      // A UUID collision must not silently point at different immutable facts.
      const [saved] = await tx.select().from(snapshots).where(eq(snapshots.id, accepted.snapshotId));
      if (!saved || JSON.stringify(saved.facts) !== JSON.stringify(accepted)) {
        // JSONB key order is not stable; compare the validated fields canonically.
        if (!saved || canonical(saved.facts) !== canonical(accepted)) throw new ApiError(409, 'SNAPSHOT_CONFLICT', 'Snapshot identity was reused.');
      }
      const id = randomUUID(), expiresAt = new Date(Math.min(previewDeadline(accepted, now.getTime(), policy), grant?.expiresAt.getTime() ?? Infinity));
      const financialCommand = {
        ...(grant && { approvalId: grant.id }),
        contractVersion: command.contractVersion, instrumentId: command.instrumentId, action: command.action,
        amountUsd: command.amountUsd, closePosition: command.closePosition
      };
      await tx.insert(previews).values({
        id, ownerId: actorId, roundId, snapshotId: accepted.snapshotId, command: financialCommand, terms,
        roundVersion: round.stateVersion + (paused && !round.paused ? 1 : 0), ruleVersion: round.ruleVersion,
        learnerVersion: learner.version + (paused && !round.paused ? 1 : 0), policyVersion: policy.numeric.version, createdAt: now, expiresAt
      });
      if (command.privateContent) await tx.insert(previewLearning).values({ previewId: id, ownerId: actorId, content: command.privateContent });
      return {
        status: 'ready' as const,
        preview: {
          ...(grant && { approvalId: grant.id }),
          contractVersion: '1', previewId: id, roundId, instrumentId: command.instrumentId, action: command.action,
          amountUsd: terms.amountUsd, units: terms.units, acceptedPrice: terms.acceptedPrice, closePosition: command.closePosition,
          position: terms.position, basisRemovedUsd: terms.basisRemovedUsd, realizedPnlUsd: terms.realizedPnlUsd,
          rules: round.rules, stateVersion: round.stateVersion + (paused && !round.paused ? 1 : 0),
          resultingCash: terms.resultingCash, resultingAllocationPercent: terms.resultingAllocationPercent,
          roundingResidualUsd: terms.roundingResidualUsd, ruleOutcomes: terms.rulesChecked,
          snapshot: accepted, expiresAt: expiresAt.toISOString(), policyVersion: policy.numeric.version,
          simulated: true, modeledFeesAndSlippage: false
        }
      };
    }, { isolationLevel: 'read committed' });
  }

  private async ownedPreview(actorId: string, previewId: string): Promise<Preview> {
    const [preview] = await this.database.requireDb().select().from(previews).where(and(eq(previews.id, previewId), eq(previews.ownerId, actorId)));
    if (!preview) throw new ApiError(404, 'NOT_FOUND', 'Preview not found.');
    return preview;
  }
  private async replay(tx: Transaction | ReturnType<Database['requireDb']>, actorId: string, key: string, digest: string): Promise<FinancialReceipt | null> {
    const [record] = await tx.select().from(idempotency).where(and(eq(idempotency.actorId, actorId), eq(idempotency.operation, operation), eq(idempotency.key, key)));
    if (!record) return null;
    if (record.digest !== digest) throw new ApiError(409, 'IDEMPOTENCY_CONFLICT', 'This key was used for a different request.');
    return this.receipt(actorId, record.resultFillId, tx);
  }

  async confirm(actorId: string, previewId: string, rawKey: string) {
    const key = idempotencyKeySchema.parse(rawKey);
    const digest = createHash('sha256').update(canonical({ contractVersion: '1', previewId })).digest('hex');
    const initialPreview = await this.ownedPreview(actorId, previewId);
    const existing = await this.replay(this.database.requireDb(), actorId, key, digest);
    if (existing) return { status: 'filled' as const, receipt: existing };
    const policy = this.runtime.policy();
    const initialHeld = await this.held(initialPreview.roundId);
    const fetched = await this.runtime.fetchSnapshots(heldInstruments(initialHeld, initialPreview.command.instrumentId))
      .then(data => ({ data }), (error: unknown) => ({ error }));
    return this.database.requireDb().transaction(async (tx) => {
      const { learner, round } = await this.lockRound(tx, actorId, initialPreview.roundId);
      // A retry may have committed while this request waited on learner state.
      const replayed = await this.replay(tx, actorId, key, digest);
      if (replayed) return { status: 'filled' as const, receipt: replayed };
      this.active(round, learner.activeRoundId);
      const [preview] = await tx.select().from(previews).where(and(eq(previews.id, previewId), eq(previews.ownerId, actorId))).for('update');
      if (!preview) throw new ApiError(404, 'NOT_FOUND', 'Preview not found.');
      if (preview.consumedAt) throw new ApiError(409, 'PREVIEW_ALREADY_USED', 'This preview already has a completed fill.');
      const lockedHeld = await tx.select().from(positions).where(eq(positions.roundId, round.id)).orderBy(asc(positions.instrumentId)).for('update');
      if ('error' in fetched) throw fetched.error;
      const data = await this.runtime.recheck(fetched.data, tx, preview.command.instrumentId);
      const now = this.clock.now();
      if (now < preview.createdAt || now >= preview.expiresAt) throw new ApiError(409, 'PREVIEW_EXPIRED', 'Confirm a new preview.');
      if (preview.policyVersion !== policy.numeric.version || round.policyVersion !== policy.numeric.version) throw new ApiError(409, 'PREVIEW_INVALIDATED', 'The policy changed. Confirm a new preview.');
      if (preview.roundVersion !== round.stateVersion || preview.ruleVersion !== round.ruleVersion || preview.learnerVersion !== learner.version) {
        const uncovered = heldInstruments(lockedHeld).some((id) => !data[id]);
        throw new ApiError(409, uncovered ? 'REFRESH_REQUIRED' : 'PREVIEW_INVALIDATED', 'State changed. Confirm a new preview.');
      }
      const [snapshot] = await tx.select().from(snapshots).where(eq(snapshots.id, preview.snapshotId));
      if (!snapshot) throw new ApiError(409, 'PRICE_UNAVAILABLE', 'Accepted reference data is unavailable.');
      this.runtime.assertInstrument(snapshot.facts);
      if (snapshot.id !== snapshot.facts.snapshotId || snapshot.instrumentId !== preview.command.instrumentId || snapshot.decimalPrice !== snapshot.facts.decimalPrice) throw new ApiError(409, 'SNAPSHOT_CONFLICT', 'Accepted facts changed.');
      const [privateData] = await tx.select().from(previewLearning).where(and(eq(previewLearning.previewId, previewId), eq(previewLearning.ownerId, actorId)));
      const command: TradeCommand = { ...preview.command, ...(privateData ? { privateContent: privateData.content } : {}) };
      const portfolio = this.portfolio(round, lockedHeld);
      const valuation = valuePortfolio(portfolio, data, now.getTime(), policy);
      const paused = shouldLatchPause(portfolio, valuation, round.rules, policy.numeric);
      // First validate accepted data before persisting a pause from a buy.
      // calculateTrade checks snapshot eligibility, but LOSS_PAUSED is handled
      // below to keep the status transition committed on a rejection.
      requireSnapshot(snapshot.facts, now.getTime(), policy);
      requireSnapshot(data[command.instrumentId], now.getTime(), policy);
      if (paused && preview.command.action === 'buy') {
        if (!round.paused) {
          await tx.update(rounds).set({ paused: true, pauseReason: 'loss', stateVersion: sql`${rounds.stateVersion} + 1` }).where(eq(rounds.id, round.id));
          await this.bump(tx, actorId);
        }
        return this.blockedPause();
      }
      const { terms, grant } = await evaluate(tx, round, { ...portfolio, paused }, command, snapshot.facts, data, now, policy, 'confirm');
      if (!terms) throw staleAuthority();
      if (canonical(terms.position) !== canonical(preview.terms.position)) throw new ApiError(409, 'PREVIEW_INVALIDATED', 'The position changed.');
      // Fresh valuation may change allocation outcomes, but immutable economic
      // terms may never change. Price, cash, units and basis stay accepted.
      for (const field of ['amountUsd', 'units', 'acceptedPrice', 'roundingResidualUsd', 'resultingCash', 'basisRemovedUsd', 'realizedPnlUsd'] as const) {
        if (terms[field] !== preview.terms[field]) throw new ApiError(409, 'PREVIEW_INVALIDATED', 'Accepted terms changed. Confirm a new preview.');
      }
      const id = randomUUID();
      const [fill] = await tx.insert(fills).values({
        approvalId: grant?.id,
        id, previewId, roundId: round.id, ownerId: actorId, instrumentId: command.instrumentId,
        snapshotId: snapshot.id, action: command.action, amountUsd: terms.amountUsd, units: terms.units,
        acceptedPrice: terms.acceptedPrice, roundingResidualUsd: terms.roundingResidualUsd,
        basisRemovedUsd: terms.basisRemovedUsd, realizedPnlUsd: terms.realizedPnlUsd,
        resultingCash: terms.resultingCash, policyVersion: policy.numeric.version, filledAt: now
      }).returning();
      if (!fill) throw new Error('Fill insert failed');
      await tx.insert(cashJournal).values({ id: randomUUID(), roundId: round.id, fillId: id, kind: command.action, deltaUsd: command.action === 'buy' ? `-${terms.amountUsd}` : terms.amountUsd, createdAt: now });
      await tx.insert(positions).values({ roundId: round.id, ...terms.position }).onConflictDoUpdate({
        target: [positions.roundId, positions.instrumentId], set: {
          units: terms.position.units, remainingBasisUsd: terms.position.remainingBasisUsd,
          realizedPnlUsd: terms.position.realizedPnlUsd, unitBasisVersion: terms.position.unitBasisVersion
        }
      });
      await tx.update(rounds).set({ cash: terms.resultingCash, paused: terms.pauseAfterFill, pauseReason: terms.pauseAfterFill ? round.pauseReason ?? 'loss' : null, stateVersion: sql`${rounds.stateVersion} + 1` }).where(eq(rounds.id, round.id));
      if (privateData) await tx.insert(learningContent).values({ fillId: id, ownerId: actorId, content: privateData.content });
      await tx.update(previews).set({ consumedAt: now }).where(eq(previews.id, previewId));
      if (grant) {
        const [used] = await tx.update(exceptions).set({ status: 'used' }).where(and(eq(exceptions.id, grant.id),
          eq(exceptions.status, 'approved'), gt(exceptions.expiresAt, this.clock.now()))).returning({ id: exceptions.id });
        if (!used) throw staleAuthority();
      }
      await tx.insert(idempotency).values({ actorId, operation, key, digest, resultFillId: id, createdAt: now });
      await this.bump(tx, actorId);
      return { status: 'filled' as const, receipt: this.projectReceipt(fill, snapshot.facts) };
    }, { isolationLevel: 'read committed' });
  }

  projectReceipt(fill: Fill, snapshot: ReferenceSnapshot): FinancialReceipt {
    return financialReceiptSchema.parse({
      ...(fill.approvalId && { approvalId: fill.approvalId }),
      contractVersion: '1', receiptId: fill.id, previewId: fill.previewId, roundId: fill.roundId,
      instrumentId: fill.instrumentId, action: fill.action, amountUsd: fill.amountUsd,
      units: fill.units, acceptedPrice: fill.acceptedPrice, roundingResidualUsd: fill.roundingResidualUsd,
      basisRemovedUsd: fill.basisRemovedUsd, realizedPnlUsd: fill.realizedPnlUsd, resultingCash: fill.resultingCash,
      snapshot, filledAt: fill.filledAt.toISOString(), policyVersion: fill.policyVersion, simulated: true, modeledFeesAndSlippage: false
    });
  }
  async receipt(actorId: string, fillId: string, db: Transaction | ReturnType<Database['requireDb']> = this.database.requireDb()) {
    const [row] = await db.select({ fill: fills, snapshot: snapshots.facts }).from(fills).innerJoin(snapshots, eq(fills.snapshotId, snapshots.id)).where(and(eq(fills.id, fillId), eq(fills.ownerId, actorId)));
    if (!row) throw new ApiError(404, 'NOT_FOUND', 'Receipt not found.');
    return this.projectReceipt(row.fill, row.snapshot);
  }
  async listRounds(actorId: string) {
    const rows = await this.database.requireDb().select().from(rounds).where(eq(rounds.ownerId, actorId)).orderBy(desc(rounds.createdAt)).limit(100);
    return { contractVersion: '1', rounds: rows.map((r) => ({ roundId: r.id, startingCash: r.startingCash, cash: r.cash, status: r.status, paused: r.paused, createdAt: r.createdAt.toISOString() })) };
  }
  async history(actorId: string, roundId: string, rawQuery: unknown) {
    await this.ownedRound(actorId, roundId);
    const query = financialHistoryQuerySchema.parse(rawQuery), newest = query.order === 'newest';
    const cursor = query.cursor ? (newest ? lt : gt)(fills.sequence, BigInt(query.cursor)) : undefined;
    const rows = await this.database.requireDb().select({ fill: fills, snapshot: snapshots.facts }).from(fills).innerJoin(snapshots, eq(fills.snapshotId, snapshots.id)).where(and(eq(fills.roundId, roundId), eq(fills.ownerId, actorId), cursor)).orderBy((newest ? desc : asc)(fills.sequence)).limit(query.limit + 1);
    const page = rows.slice(0, query.limit);
    return { contractVersion: '1', receipts: page.map((r) => this.projectReceipt(r.fill, r.snapshot)), nextCursor: rows.length > query.limit ? page.at(-1)?.fill.sequence.toString() ?? null : null };
  }
  async portfolioResult(actorId: string, roundId: string) {
    const round = await this.ownedRound(actorId, roundId), held = await this.held(roundId);
    if (round.status === 'archived') return {
      contractVersion: '1', roundId, startingCash: round.startingCash, cash: round.cash, status: round.status,
      paused: round.paused, policyVersion: round.policyVersion, simulated: true,
      positions: held.map((p) => ({ instrumentId: p.instrumentId, units: p.units, remainingBasisUsd: p.remainingBasisUsd, realizedPnlUsd: p.realizedPnlUsd, unitBasisVersion: p.unitBasisVersion })),
      valuation: { status: 'archived' as const, totalValue: null, roundPnlUsd: null, returnPercent: null }, archiveSnapshot: round.archiveSnapshot
    };
    const policy = this.runtime.policy();
    if (policy.numeric.version !== round.policyVersion) throw new ApiError(503, 'NUMERIC_POLICY_UNAVAILABLE', 'The original numeric policy for this round is required.');
    const data = await this.runtime.recheck(await this.runtime.fetchSnapshots(heldInstruments(held)));
    // Repeatable-read query snapshot is not held over provider I/O. Detect a
    // concurrent mutation rather than combine money/holdings from two states.
    const current = await this.ownedRound(actorId, roundId);
    if (current.stateVersion !== round.stateVersion) throw new ApiError(409, 'REFRESH_REQUIRED', 'Portfolio changed during valuation. Refresh.');
    const value = valuePortfolio(this.portfolio(round, held), data, this.clock.now().getTime(), policy);
    return {
      contractVersion: '1', roundId, startingCash: round.startingCash, cash: round.cash, status: round.status, paused: round.paused,
      positions: held.map((p) => ({ instrumentId: p.instrumentId, units: p.units, remainingBasisUsd: p.remainingBasisUsd, averageCostUsd: averageCost(p, policy.numeric), realizedPnlUsd: p.realizedPnlUsd, unitBasisVersion: p.unitBasisVersion })),
      valuation: value, policyVersion: round.policyVersion, simulated: true, snapshots: Object.values(data),
      stateVersion: round.stateVersion, rules: round.rules, pauseReason: round.pauseReason
    };
  }

  /** Phase 1 service-only solo controls, used to test prospective rule changes. */
  async reviseSoloRules(actorId: string, roundId: string, input: Rules) {
    const policy = this.runtime.policy(), rules = validateRules(input, policy.numeric);
    await this.database.requireDb().transaction(async (tx) => {
      const { round, learner } = await this.lockRound(tx, actorId, roundId);
      this.active(round, learner.activeRoundId);
      if (round.guidedLinkId) throw new ApiError(403, 'GUIDED_CONTROLS', 'Only the linked parent can change this guided round.');
      await tx.update(rounds).set({ rules, ruleVersion: sql`${rounds.ruleVersion} + 1`, stateVersion: sql`${rounds.stateVersion} + 1` }).where(eq(rounds.id, roundId));
      await tx.insert(ruleRevisions).values({ roundId, version: round.ruleVersion + 1, rules, changedByAccountId: actorId, createdAt: this.clock.now() });
      await this.bump(tx, actorId);
    }, { isolationLevel: 'read committed' });
  }
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(value);
}
