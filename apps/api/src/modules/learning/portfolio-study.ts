import { and, desc, eq, gte, isNull, lte, sql } from 'drizzle-orm';
import { instrumentId, portfolioLearningSchema, practiceObservationSchema, type PrivateBuyContent } from '@fledge/contracts';
import { buildPortfolioActivity, studyOverview, type PortfolioTopic, type StudyRecords } from '@fledge/simulation-core';
import type { Transaction } from '../../platform/database';
import { fills, learningAttempts, learningContent, learningNotebook, observations, positions, rounds, snapshots } from '../../platform/schema';
import { ApiError } from '../../platform/errors';
import { financialRound } from '../rounds/rounds.service';
import { recordedMovement } from './market-missions';
import { pinnedActivitySchema } from './content';

// A shared lock at attempt creation keeps the record and its positions consistent with the financial writer.
async function records(tx: Transaction, owner: string, lock: boolean): Promise<StudyRecords | undefined> {
  const query = tx.select().from(rounds).where(and(eq(rounds.ownerId, owner), eq(rounds.status, 'active')));
  const [round] = lock ? await query.for('share') : await query;
  if (!round) return;
  const held = await tx.select().from(positions).where(eq(positions.roundId, round.id));
  const trades = await tx.select({ fill: fills, snapshot: snapshots.facts }).from(fills).innerJoin(snapshots, eq(fills.snapshotId, snapshots.id))
    .where(and(eq(fills.ownerId, owner), eq(fills.roundId, round.id))).orderBy(desc(fills.sequence)).limit(100);
  const checks = await tx.select().from(observations).where(and(eq(observations.ownerId, owner), eq(observations.roundId, round.id))).orderBy(desc(observations.sequence)).limit(100);
  const parsedChecks = checks.flatMap(o => {
      const parsed = practiceObservationSchema.safeParse({ observationId: o.id, observedAt: o.observedAt.toISOString(), roundVersion: o.roundVersion,
        policyVersion: o.policyVersion, roundId: o.roundId, snapshots: o.snapshotFacts, valuation: o.valuation });
      return parsed.success ? [parsed.data] : [];
    });
  return { round: financialRound(round), positions: held, observations: parsedChecks,
    incompleteHistory: parsedChecks.length !== checks.length, latestUnsupported: parsedChecks[0]?.observationId !== checks[0]?.id,
    receipts: trades.map(({ fill: t, snapshot }) => ({ ...t, snapshot, instrumentId: instrumentId.parse(t.instrumentId), receiptId: t.id, filledAt: t.filledAt.toISOString() })) };
}

export async function personalActivity(tx: Transaction, owner: string, topic: PortfolioTopic) {
  const activity = topic === 'portfolio-demo' ? recordedMovement() : buildPortfolioActivity(topic, topic === 'portfolio-example' ? undefined : await records(tx, owner, true));
  if (!activity) throw new ApiError(409, 'STUDY_CHANGED', 'This evidence has changed. Reopen your portfolio lessons.');
  return pinnedActivitySchema.parse(activity);
}

export async function portfolioLearning(tx: Transaction, owner: string, now: Date) {
  const data = await records(tx, owner, false);
  const reasons = data?.receipts.length ? await tx.select({ id: fills.id, reason: sql<PrivateBuyContent['reason']>`${learningContent.content}->>'reason'` })
    .from(learningContent).innerJoin(fills, eq(fills.id, learningContent.fillId))
    .where(and(eq(learningContent.ownerId, owner), eq(fills.ownerId, owner), eq(fills.roundId, data.round.roundId), eq(fills.action, 'buy'),
      gte(fills.filledAt, new Date(now.getTime() - 7 * 86400000)), lte(fills.filledAt, now))).orderBy(desc(fills.sequence)).limit(100) : [];
  const view = studyOverview(data, now, new Map(reasons.map(r => [r.id, r.reason])));
  const since = new Date(view.recap.from);
  const recent = await tx.select({ attemptId: learningAttempts.id, title: sql<string>`${learningAttempts.activity}->>'title'`, at: learningAttempts.updatedAt,
    completed: learningAttempts.completedAt, activityId: learningAttempts.activityId }).from(learningAttempts)
    .where(and(eq(learningAttempts.accountId, owner), gte(learningAttempts.updatedAt, since), lte(learningAttempts.updatedAt, now)))
    .orderBy(desc(learningAttempts.updatedAt)).limit(10);
  const updated = sql<string>`${learningNotebook.entry}->>'updatedAt'`;
  const notes = await tx.select({ title: sql<string>`${learningNotebook.entry}->>'title'` }).from(learningNotebook).where(and(eq(learningNotebook.accountId, owner),
    isNull(learningNotebook.removedAt), gte(updated, view.recap.from), lte(updated, view.recap.to))).orderBy(desc(updated)).limit(3);
  view.recap.recent = recent.map(r => ({ attemptId: r.attemptId, title: r.title, completed: !!r.completed, at: r.at.toISOString() }));
  if (notes.length) view.recap.facts.push(`Recently saved or updated: ${notes.map(n => n.title).join(' · ')}`);
  const done = new Set(recent.filter(r => r.completed).map(r => r.activityId));
  view.opportunities.sort((a, b) => Number(b.personal) - Number(a.personal) || Number(done.has(a.id)) - Number(done.has(b.id)));
  view.recap.review = view.opportunities[0]?.id ?? 'portfolio-example';
  return portfolioLearningSchema.parse(view);
}
