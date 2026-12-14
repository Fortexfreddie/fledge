import { Injectable } from '@nestjs/common';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { guidedPractice, type GuidedAction, type SnapshotSet } from '@fledge/contracts';
import { averageCost, shouldLatchPause, validateAmount, valuePortfolio } from '@fledge/simulation-core';
import { Database, type Transaction } from '../../platform/database';
import { ApiError } from '../../platform/errors';
import { agreements, exceptions, familyLinks, fills, rounds, ruleRevisions, snapshots } from '../../platform/schema';
import { bumpLearner, lockOwnedRound, requireActiveRound } from '../rounds/locking';
import { openRound } from '../rounds/new-round';
import { financialRound, RoundsService } from '../rounds/rounds.service';
import { Clock, TradingRuntime } from '../trading/runtime';
import { TradingService } from '../trading/trading.service';
import { authority, dayMs, expireRequests, invalidate, staleAuthority } from './authority';
import { getFamilyLink } from './family-access';
import { validateGuidance } from './family.service';

type Round = typeof rounds.$inferSelect;
const denied = () => new ApiError(403, 'FAMILY_ROLE_REQUIRED', 'This action belongs to the other participant.');

@Injectable()
export class GuidanceService {
  constructor(private readonly database: Database, private readonly runtime: TradingRuntime, private readonly clock: Clock,
    private readonly lifecycle: RoundsService, private readonly trading: TradingService) {}

  private async initial(actor: string, id: string) {
    const db = this.database.requireDb();
    const { link, role } = await getFamilyLink(db, id, actor, false);
    if (!link.guidedRevision) throw staleAuthority();
    const [round] = await db.select().from(rounds).where(and(eq(rounds.ownerId, link.learnerId), eq(rounds.guidedLinkId, id), eq(rounds.status, 'active')));
    if (!round) throw staleAuthority();
    return { role, round };
  }

  private async lock(tx: Transaction, actor: string, id: string, initial: Round) {
    const { learner, round } = await lockOwnedRound(tx, initial.ownerId, initial.id);
    const { role } = await getFamilyLink(tx, id, actor, false);
    requireActiveRound(round, learner.activeRoundId);
    const active = await authority(tx, round);
    if (!active || active.agreement.linkId !== id) throw staleAuthority();
    return { role, round, ...active };
  }

  // Explicit selected-learner refresh, never a portfolio fetch for every sibling.
  async refresh(actor: string, id: string) {
    const { round: initial } = await this.initial(actor, id);
    const marks = await this.lifecycle.fetchFor(initial);
    return this.database.requireDb().transaction(async tx => {
      const { role, round, agreement } = await this.lock(tx, actor, id, initial);
      if (initial.stateVersion !== round.stateVersion) throw staleAuthority();
      const policy = validateGuidance(agreement.terms, this.runtime);
      if (round.policyVersion !== policy.numeric.version) throw staleAuthority();
      const portfolio = await this.lifecycle.portfolio(tx, round);
      const data = await this.runtime.recheck(marks, tx), now = this.clock.now();
      const valuation = valuePortfolio(portfolio, data, now.getTime(), policy);
      if (!round.paused && shouldLatchPause(portfolio, valuation, round.rules, policy.numeric)) {
        round.paused = true; round.pauseReason = 'loss'; round.stateVersion++;
        await tx.update(rounds).set({ paused: true, pauseReason: 'loss', stateVersion: round.stateVersion }).where(eq(rounds.id, round.id));
        await bumpLearner(tx, round.ownerId);
      }
      const observation = await this.lifecycle.saveObservation(tx, round, portfolio, data, policy, now);
      await expireRequests(tx, id, now);
      const recent = await tx.select({ fill: fills, snapshot: snapshots.facts }).from(fills).innerJoin(snapshots, eq(fills.snapshotId, snapshots.id))
        .where(and(eq(fills.roundId, round.id), eq(fills.ownerId, round.ownerId))).orderBy(desc(fills.sequence)).limit(10);
      const history = await tx.select().from(agreements).where(eq(agreements.linkId, id)).orderBy(desc(agreements.revision)).limit(10);
      const requests = await tx.select().from(exceptions).where(eq(exceptions.linkId, id))
        .orderBy(desc(inArray(exceptions.status, ['pending','approved'])), desc(exceptions.createdAt)).limit(20);
      return guidedPractice.parse({ linkId: id, role, roundId: round.id, revision: agreement.revision, terms: agreement.terms,
        refreshedAt: now.toISOString(), updatedAt: agreement.changedAt.toISOString(), round: financialRound(round), observation,
        positions: portfolio.positions.map(p => ({ instrumentId: p.instrumentId, units: p.units, remainingBasisUsd: p.remainingBasisUsd,
          realizedPnlUsd: p.realizedPnlUsd, unitBasisVersion: p.unitBasisVersion, averageCostUsd: averageCost(p, policy.numeric) })),
        receipts: recent.map(r => this.trading.projectReceipt(r.fill, r.snapshot)),
        revisions: history.map(r => ({ revision: r.revision, roundId: r.roundId, terms: r.terms, changedAt: r.changedAt.toISOString() })),
        requests: requests.map(r => ({ id: r.id, status: r.status, revision: r.revision, impact: r.impact,
          sharedMessage: r.sharedMessage, guardianMessage: r.guardianMessage, createdAt: r.createdAt.toISOString(),
          expiresAt: r.expiresAt.toISOString(), decidedAt: r.decidedAt?.toISOString() ?? null })) });
    });
  }

  async act(actor: string, id: string, action: GuidedAction) {
    const initial = await this.initial(actor, id);
    if (initial.role !== (action.type === 'cancel' ? 'learner' : 'guardian')) throw denied();
    if (action.roundId !== initial.round.id) throw staleAuthority();
    const marks: SnapshotSet = ['rules','resume'].includes(action.type) ? await this.lifecycle.fetchFor(initial.round) : {};
    return this.database.requireDb().transaction(async tx => {
      const { round, agreement, guardianId, role } = await this.lock(tx, actor, id, initial.round);
      if (role !== initial.role || action.revision !== agreement.revision) throw staleAuthority();
      if (action.type === 'decide' || action.type === 'cancel') {
        const [r] = await tx.select().from(exceptions).where(and(eq(exceptions.id, action.requestId), eq(exceptions.linkId, id),
          eq(exceptions.revision, agreement.revision), eq(exceptions.roundId, round.id), eq(exceptions.learnerId, round.ownerId))).for('update');
        const now = this.clock.now();
        if (!r || r.expiresAt <= now || (r.status !== 'pending' && !(action.type === 'cancel' && r.status === 'approved'))) throw staleAuthority();
        const approval = action.type === 'decide' && action.decision === 'approve';
        if (approval && round.paused) throw new ApiError(409, 'LOSS_PAUSED', 'Purchases are paused.');
        await tx.update(exceptions).set(action.type === 'cancel' ? { status: 'cancelled' } : {
          status: approval ? 'approved' : 'declined', decidedAt: now, guardianMessage: action.guardianMessage || null,
          expiresAt: approval ? new Date(now.getTime() + dayMs) : r.expiresAt
        }).where(eq(exceptions.id, r.id));
        return { linkId: id };
      }
      if (action.expectedStateVersion !== round.stateVersion) throw staleAuthority();
      const terms = action.type === 'rules' ? action.terms : agreement.terms;
      const policy = validateGuidance(terms, this.runtime);
      if (policy.numeric.version !== round.policyVersion) throw staleAuthority();
      let next: Round;
      if (action.type === 'reset') {
        const now = this.clock.now();
        await this.lifecycle.archiveState(tx, round, now);
        next = await openRound(tx, round.ownerId, validateAmount(terms.startingCash, policy.numeric), terms.rules,
          policy.numeric.version, now, { linkId: id, guardianId });
      } else {
        const portfolio = await this.lifecycle.portfolio(tx, round);
        const data = await this.runtime.recheck(marks, tx), now = this.clock.now();
        const valuation = valuePortfolio(portfolio, data, now.getTime(), policy);
        const resume = action.type === 'resume';
        if (resume && (!round.paused || (terms.rules.lossThresholdUsd && valuation.status !== 'complete'))) {
          throw new ApiError(409, 'VALUATION_INCOMPLETE', 'Review the pause and current prices first.');
        }
        if (action.type === 'pause' && round.paused) throw staleAuthority();
        const paused = action.type === 'pause' || shouldLatchPause({ ...portfolio, paused: !resume && round.paused }, valuation, terms.rules, policy.numeric);
        if (resume && paused) throw new ApiError(409, 'LOSS_THRESHOLD_STILL_BREACHED', 'The loss still meets the threshold.');
        const [updated] = await tx.update(rounds).set({ paused, pauseReason: !paused ? null : action.type === 'pause' ? 'manual' : round.pauseReason ?? 'loss',
          stateVersion: round.stateVersion + 1, rules: terms.rules, ruleVersion: round.ruleVersion + (action.type === 'rules' ? 1 : 0) })
          .where(eq(rounds.id, round.id)).returning();
        if (!updated) throw staleAuthority();
        next = updated;
        await bumpLearner(tx, round.ownerId);
        if (action.type !== 'pause') await this.lifecycle.saveObservation(tx, next, portfolio, data, policy, now);
        if (action.type === 'rules') await tx.insert(ruleRevisions).values({ roundId: next.id, version: next.ruleVersion,
          rules: terms.rules, changedByAccountId: guardianId, createdAt: now });
      }
      if (action.type === 'rules' || action.type === 'reset') {
        const revision = agreement.revision + 1, now = this.clock.now();
        await invalidate(tx, id, now, action.type === 'reset');
        await tx.insert(agreements).values({ ...agreement, revision, roundId: next.id, ruleVersion: next.ruleVersion, terms, changedAt: now });
        await tx.update(familyLinks).set({ guidedRevision: revision }).where(eq(familyLinks.id, id));
      }
      return { linkId: id };
    });
  }
}
