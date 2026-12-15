import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gt, lt, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import {
  archiveRoundSchema, createRoundSchema, financialHistoryQuerySchema, historyQuerySchema, idempotencyKeySchema, observeRoundSchema,
  pauseRoundSchema, resetRoundSchema, resumeRoundSchema, reviseRulesSchema, roundListQuerySchema,
  type InstrumentId, type SnapshotSet
} from '@fledge/contracts';
import { averageCost, heldInstruments, noRules, shouldLatchPause, validateAmount, validateRules, valuePortfolio, type ExecutionPolicy, type Portfolio } from '@fledge/simulation-core';
import { Database, type Transaction } from '../../platform/database';
import { ApiError } from '../../platform/errors';
import { canonical, commandDigest } from '../../platform/command-digest';
import { learnerStates, observations, positions, roundCommands, rounds, ruleRevisions } from '../../platform/schema';
import { Clock, TradingRuntime } from '../trading/runtime';
import { bumpLearner, lockLearner, lockOwnedRound, requireActiveRound } from './locking';
import { openRound } from './new-round';

type Round = typeof rounds.$inferSelect;
type Observation = typeof observations.$inferSelect;
type ReadDb = Transaction | ReturnType<Database['requireDb']>;

export function financialRound(round: Round) {
  return {
    ...(round.guidedLinkId && { guidedLinkId: round.guidedLinkId }),
    roundId: round.id, startingCash: round.startingCash, cash: round.cash, status: round.status,
    paused: round.paused, pauseReason: round.pauseReason, stateVersion: round.stateVersion,
    ruleVersion: round.ruleVersion, rules: round.rules, policyVersion: round.policyVersion,
    createdAt: round.createdAt.toISOString(), archivedAt: round.archivedAt?.toISOString() ?? null
  };
}
function financialPosition(position: typeof positions.$inferSelect) {
  return { instrumentId: position.instrumentId, units: position.units, remainingBasisUsd: position.remainingBasisUsd, realizedPnlUsd: position.realizedPnlUsd, unitBasisVersion: position.unitBasisVersion };
}
function financialObservation(row: Observation) {
  return { observationId: row.id, roundId: row.roundId, roundVersion: row.roundVersion, policyVersion: row.policyVersion, observedAt: row.observedAt.toISOString(), valuation: row.valuation, snapshots: row.snapshotFacts };
}

@Injectable()
export class RoundsService {
  constructor(private readonly database: Database, private readonly runtime: TradingRuntime, private readonly clock: Clock) {}
  private async owned(actorId: string, roundId: string, db: ReadDb = this.database.requireDb()) {
    const [round] = await db.select().from(rounds).where(and(eq(rounds.id, roundId), eq(rounds.ownerId, actorId)));
    if (!round) throw new ApiError(404, 'NOT_FOUND', 'Round not found.');
    return round;
  }
  private async replay(db: ReadDb, actorId: string, operation: string, key: string, digest: string) {
    const [previous] = await db.select().from(roundCommands).where(and(eq(roundCommands.actorId, actorId), eq(roundCommands.operation, operation), eq(roundCommands.key, key)));
    if (!previous) return null;
    if (previous.digest !== digest) throw new ApiError(409, 'IDEMPOTENCY_CONFLICT', 'This key was used for another request.');
    await this.owned(actorId, previous.roundId, db); // authorize durable result
    return previous.result;
  }
  private async initialActive(actorId: string, roundId: string) {
    const round = await this.owned(actorId, roundId);
    if (round.status !== 'active') throw new ApiError(409, 'ROUND_ARCHIVED', 'Archived rounds are read-only.');
    return round;
  }
  private async commitResult(tx: Transaction, actorId: string, roundId: string, operation: string, key: string, digest: string, result: Record<string, unknown>) {
    const id = randomUUID(), now = this.clock.now();
    const response = { contractVersion: '1', commandId: id, operation, committedAt: now.toISOString(), result };
    await tx.insert(roundCommands).values({ id, actorId, roundId, operation, key, digest, committedAt: now, result: response });
    return response;
  }
  private async mutate(actorId: string, roundId: string, operation: string, input: { expectedStateVersion: number }, rawKey: string,
    work: (tx: Transaction, round: Round) => Promise<Record<string, unknown>>) {
    const key = idempotencyKeySchema.parse(rawKey), digest = commandDigest({ roundId, input });
    return this.database.requireDb().transaction(async (tx) => {
      const { round, learner } = await lockOwnedRound(tx, actorId, roundId);
      const previous = await this.replay(tx, actorId, operation, key, digest);
      if (previous) return previous;
      requireActiveRound(round, learner.activeRoundId);
      if (round.guidedLinkId && operation !== 'round:observe:v1') throw new ApiError(403, 'GUIDED_CONTROLS', 'Only the linked parent can change this guided round.');
      if (round.stateVersion !== input.expectedStateVersion) throw new ApiError(409, 'ROUND_CHANGED', 'Round changed. Review its current state before retrying.', { currentStateVersion: round.stateVersion });
      return this.commitResult(tx, actorId, roundId, operation, key, digest, await work(tx, round));
    }, { isolationLevel: 'read committed' });
  }
  private async earlyReplay(actorId: string, roundId: string, operation: string, input: unknown, rawKey: string) {
    await this.owned(actorId, roundId);
    return this.replay(this.database.requireDb(), actorId, operation, idempotencyKeySchema.parse(rawKey), commandDigest({ roundId, input }));
  }
  private policy(round: Round) {
    const policy = this.runtime.policy();
    if (policy.numeric.version !== round.policyVersion) throw new ApiError(503, 'NUMERIC_POLICY_UNAVAILABLE', 'This round requires its original numeric policy; historical facts will not be reinterpreted.');
    return policy;
  }
  async fetchFor(round: Round): Promise<SnapshotSet> {
    const held = await this.database.requireDb().select().from(positions).where(eq(positions.roundId, round.id));
    const ids: InstrumentId[] = heldInstruments(held);
    try { return await this.runtime.fetchSnapshots(ids); }
    catch (error) {
      if (error instanceof ApiError && error.status === 503 && error.code !== 'LIVE_TRADING_DISABLED') return {};
      throw error;
    }
  }
  async portfolio(tx: Transaction, round: Round): Promise<Portfolio> {
    const held = await tx.select().from(positions).where(eq(positions.roundId, round.id)).orderBy(asc(positions.instrumentId)).for('update');
    return { startingCash: round.startingCash, cash: round.cash, paused: round.paused, positions: held };
  }
  async saveObservation(tx: Transaction, round: Round, portfolio: Portfolio, data: SnapshotSet, policy: ExecutionPolicy, now: Date) {
    const valuation = valuePortfolio(portfolio, data, now.getTime(), policy);
    const [observation] = await tx.insert(observations).values({
      id: randomUUID(), roundId: round.id, ownerId: round.ownerId, roundVersion: round.stateVersion,
      policyVersion: policy.numeric.version, valuation, snapshotFacts: Object.values(data).filter((s) => s !== undefined), observedAt: now
    }).returning();
    if (!observation) throw new Error('Observation write failed');
    return financialObservation(observation);
  }

  async create(actorId: string, rawInput: unknown, rawKey: string) {
    const input = createRoundSchema.parse(rawInput), key = idempotencyKeySchema.parse(rawKey), digest = commandDigest(input), operation = 'round:create:v1';
    return this.database.requireDb().transaction(async (tx) => {
      const learner = await lockLearner(tx, actorId);
      const previous = await this.replay(tx, actorId, operation, key, digest);
      if (previous) return previous;
      if (learner.activeRoundId) throw new ApiError(409, 'ACTIVE_ROUND_EXISTS', 'Explicitly archive or reset your existing round.');
      const policy = this.runtime.policy();
      const round = await openRound(tx, actorId, validateAmount(input.startingCash, policy.numeric), validateRules(input.rules ?? noRules, policy.numeric), policy.numeric.version, this.clock.now());
      return this.commitResult(tx, actorId, round.id, operation, key, digest, { round: financialRound(round) });
    }, { isolationLevel: 'read committed' });
  }
  async list(actorId: string, rawQuery: unknown) {
    const query = roundListQuerySchema.parse(rawQuery);
    const rows = await this.database.requireDb()
      .select({ activeRoundId: learnerStates.activeRoundId, round: rounds })
      .from(learnerStates)
      .leftJoin(rounds, and(eq(rounds.ownerId, learnerStates.accountId), query.cursor ? gt(rounds.id, query.cursor) : undefined))
      .where(eq(learnerStates.accountId, actorId))
      .orderBy(asc(rounds.id))
      .limit(query.limit + 1);
    const page = rows.slice(0, query.limit).flatMap(({ round }) => round ? [financialRound(round)] : []);
    return {
      contractVersion: '1', activeRoundId: rows[0]?.activeRoundId ?? null, rounds: page,
      nextCursor: rows.length > query.limit ? page.at(-1)?.roundId ?? null : null
    };
  }
  async detail(actorId: string, roundId: string) {
    return this.database.requireDb().transaction(async (tx) => {
      const round = await this.owned(actorId, roundId, tx);
      const held = await tx.select().from(positions).where(eq(positions.roundId, roundId)).orderBy(asc(positions.instrumentId));
      return { contractVersion: '1', round: financialRound(round), positions: held.map(financialPosition), archiveSnapshot: round.archiveSnapshot };
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }
  async observationHistory(actorId: string, roundId: string, rawQuery: unknown) {
    await this.owned(actorId, roundId);
    const query = financialHistoryQuerySchema.parse(rawQuery), newest = query.order === 'newest';
    const cursor = query.cursor ? (newest ? lt : gt)(observations.sequence, BigInt(query.cursor)) : undefined;
    const rows = await this.database.requireDb().select().from(observations).where(and(eq(observations.roundId, roundId), cursor)).orderBy((newest ? desc : asc)(observations.sequence)).limit(query.limit + 1);
    const page = rows.slice(0, query.limit);
    return { contractVersion: '1', observations: page.map(financialObservation), nextCursor: rows.length > query.limit ? page.at(-1)?.sequence.toString() ?? null : null };
  }
  async ruleHistory(actorId: string, roundId: string, rawQuery: unknown) {
    await this.owned(actorId, roundId);
    const query = historyQuerySchema.parse(rawQuery);
    const rows = await this.database.requireDb().select().from(ruleRevisions).where(and(eq(ruleRevisions.roundId, roundId), query.cursor ? sql`${ruleRevisions.version} > ${query.cursor}::bigint` : undefined)).orderBy(asc(ruleRevisions.version)).limit(query.limit + 1);
    const page = rows.slice(0, query.limit);
    return { contractVersion: '1', coverage: 'recorded-revisions-only', revisions: page.map((r) => ({ version: r.version, rules: r.rules, changedAt: r.createdAt.toISOString() })), nextCursor: rows.length > query.limit ? page.at(-1)?.version.toString() ?? null : null };
  }

  async pause(actorId: string, roundId: string, rawInput: unknown, key: string) {
    const input = pauseRoundSchema.parse(rawInput);
    return this.mutate(actorId, roundId, 'round:pause:v1', input, key, async (tx, round) => {
      if (round.paused) return { round: financialRound(round) };
      const [updated] = await tx.update(rounds).set({ paused: true, pauseReason: 'manual', stateVersion: round.stateVersion + 1 }).where(eq(rounds.id, roundId)).returning();
      await bumpLearner(tx, actorId);
      return { round: financialRound(updated!) };
    });
  }
  async observe(actorId: string, roundId: string, rawInput: unknown, key: string) {
    const input = observeRoundSchema.parse(rawInput), operation = 'round:observe:v1';
    const previous = await this.earlyReplay(actorId, roundId, operation, input, key);
    if (previous) return previous;
    const initial = await this.initialActive(actorId, roundId), policy = this.policy(initial), fetched = await this.fetchFor(initial);
    return this.mutate(actorId, roundId, operation, input, key, async (tx, round) => {
      const data = await this.runtime.recheck(fetched, tx);
      const portfolio = await this.portfolio(tx, round), now = this.clock.now();
      const valuation = valuePortfolio(portfolio, data, now.getTime(), policy);
      let updated = round;
      if (!round.paused && shouldLatchPause(portfolio, valuation, round.rules, policy.numeric)) {
        const [latched] = await tx.update(rounds).set({ paused: true, pauseReason: 'loss', stateVersion: round.stateVersion + 1 }).where(eq(rounds.id, roundId)).returning();
        if (!latched) throw new Error('Pause update failed');
        updated = latched;
        await bumpLearner(tx, actorId);
      }
      return { round: financialRound(updated), observation: await this.saveObservation(tx, updated, portfolio, data, policy, now),
        positions: portfolio.positions.map(p => ({ instrumentId: p.instrumentId, units: p.units, remainingBasisUsd: p.remainingBasisUsd, realizedPnlUsd: p.realizedPnlUsd,
          unitBasisVersion: p.unitBasisVersion, averageCostUsd: averageCost(p, policy.numeric) })) };
    });
  }
  async reviseRules(actorId: string, roundId: string, rawInput: unknown, key: string) {
    const input = reviseRulesSchema.parse(rawInput), operation = 'round:rules:v1';
    const previous = await this.earlyReplay(actorId, roundId, operation, input, key);
    if (previous) return previous;
    const initial = await this.initialActive(actorId, roundId), policy = this.policy(initial), rules = validateRules(input.rules, policy.numeric), fetched = await this.fetchFor(initial);
    return this.mutate(actorId, roundId, operation, input, key, async (tx, round) => {
      const data = await this.runtime.recheck(fetched, tx);
      const portfolio = await this.portfolio(tx, round), now = this.clock.now();
      const paused = shouldLatchPause(portfolio, valuePortfolio(portfolio, data, now.getTime(), policy), rules, policy.numeric);
      const [updated] = await tx.update(rounds).set({ rules, ruleVersion: round.ruleVersion + 1, stateVersion: round.stateVersion + 1, paused, pauseReason: paused ? round.pauseReason ?? 'loss' : null }).where(eq(rounds.id, roundId)).returning();
      await tx.insert(ruleRevisions).values({ roundId, version: round.ruleVersion + 1, rules, changedByAccountId: actorId, createdAt: now });
      await bumpLearner(tx, actorId);
      return { round: financialRound(updated!) };
    });
  }
  async resume(actorId: string, roundId: string, rawInput: unknown, key: string) {
    const input = resumeRoundSchema.parse(rawInput), operation = 'round:resume:v1';
    const previous = await this.earlyReplay(actorId, roundId, operation, input, key);
    if (previous) return previous;
    const initial = await this.initialActive(actorId, roundId), policy = this.policy(initial), rules = validateRules(input.rules, policy.numeric), fetched = await this.fetchFor(initial);
    return this.mutate(actorId, roundId, operation, input, key, async (tx, round) => {
      const data = await this.runtime.recheck(fetched, tx);
      if (!round.paused) throw new ApiError(409, 'NOT_PAUSED', 'This round is not paused.');
      const portfolio = await this.portfolio(tx, round), now = this.clock.now();
      const valuation = valuePortfolio(portfolio, data, now.getTime(), policy);
      if (rules.lossThresholdUsd !== null && valuation.status !== 'complete') throw new ApiError(409, 'VALUATION_INCOMPLETE', 'Resume with a loss threshold requires a complete current valuation.');
      if (shouldLatchPause({ ...portfolio, paused: false }, valuation, rules, policy.numeric)) throw new ApiError(409, 'LOSS_THRESHOLD_STILL_BREACHED', 'Review/change the threshold or keep the round paused. Resuming cannot restore losses.');
      const changedRules = canonical(rules) !== canonical(round.rules), nextRuleVersion = round.ruleVersion + (changedRules ? 1 : 0);
      const [updated] = await tx.update(rounds).set({ rules, ruleVersion: nextRuleVersion, paused: false, pauseReason: null, stateVersion: round.stateVersion + 1 }).where(eq(rounds.id, roundId)).returning();
      if (changedRules) await tx.insert(ruleRevisions).values({ roundId, version: nextRuleVersion, rules, changedByAccountId: actorId, createdAt: now });
      await bumpLearner(tx, actorId);
      return { round: financialRound(updated!), observation: await this.saveObservation(tx, updated!, portfolio, data, policy, now) };
    });
  }
  async archiveState(tx: Transaction, round: Round, now: Date) {
    const held = await tx.select().from(positions).where(eq(positions.roundId, round.id)).orderBy(asc(positions.instrumentId)).for('update');
    const [latest] = await tx.select().from(observations).where(eq(observations.roundId, round.id)).orderBy(desc(observations.sequence)).limit(1);
    const snapshot = {
      archivedAt: now.toISOString(), roundBeforeArchiving: financialRound(round), positions: held.map(financialPosition),
      // It is historical coverage, not a fabricated valuation at archive time.
      lastKnownObservation: latest ? financialObservation(latest) : null,
      observationMatchesArchivedState: latest ? latest.roundVersion === round.stateVersion : false,
      archivingIsNotASale: true
    };
    const [archived] = await tx.update(rounds).set({ status: 'archived', archivedAt: now, archiveSnapshot: snapshot, stateVersion: round.stateVersion + 1 }).where(eq(rounds.id, round.id)).returning();
    return archived!;
  }
  async archive(actorId: string, roundId: string, rawInput: unknown, key: string) {
    const input = archiveRoundSchema.parse(rawInput);
    return this.mutate(actorId, roundId, 'round:archive:v1', input, key, async (tx, round) => {
      const archived = await this.archiveState(tx, round, this.clock.now());
      await tx.update(learnerStates).set({ activeRoundId: null, version: sql`${learnerStates.version} + 1` }).where(eq(learnerStates.accountId, actorId));
      return { round: financialRound(archived), archiveSnapshot: archived.archiveSnapshot };
    });
  }
  async reset(actorId: string, roundId: string, rawInput: unknown, key: string) {
    const input = resetRoundSchema.parse(rawInput);
    return this.mutate(actorId, roundId, 'round:reset:v1', input, key, async (tx, round) => {
      const policy = this.runtime.policy(), startingCash = validateAmount(input.startingCash, policy.numeric), rules = validateRules(input.rules ?? round.rules, policy.numeric);
      const now = this.clock.now(), archived = await this.archiveState(tx, round, now);
      const next = await openRound(tx, actorId, startingCash, rules, policy.numeric.version, now);
      return { archivedRound: financialRound(archived), round: financialRound(next) };
    });
  }
}
