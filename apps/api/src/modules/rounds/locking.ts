import { and, eq, sql } from 'drizzle-orm';
import type { Transaction } from '../../platform/database';
import { ApiError } from '../../platform/errors';
import { learnerStates, rounds } from '../../platform/schema';

/** Shared READ COMMITTED writer protocol. Network work always precedes it.
 * Stable learner row -> existing rounds in ID order -> preview -> positions
 * in instrument order. Reset inserts a new round only after locking the old.
 */
export async function lockLearner(tx: Transaction, actorId: string) {
  await tx.execute(sql`set local lock_timeout = '3s'`);
  await tx.execute(sql`set local statement_timeout = '8s'`);
  const [learner] = await tx.select().from(learnerStates).where(eq(learnerStates.accountId, actorId)).for('update');
  if (!learner) throw new ApiError(404, 'NOT_FOUND', 'Practice state not found.');
  return learner;
}
export async function lockOwnedRound(tx: Transaction, actorId: string, roundId: string) {
  const learner = await lockLearner(tx, actorId);
  const [round] = await tx.select().from(rounds).where(and(eq(rounds.id, roundId), eq(rounds.ownerId, actorId))).for('update');
  if (!round) throw new ApiError(404, 'NOT_FOUND', 'Round not found.');
  return { learner, round };
}
export function requireActiveRound(round: typeof rounds.$inferSelect, activeId: string | null) {
  if (round.status !== 'active') throw new ApiError(409, 'ROUND_ARCHIVED', 'Archived rounds are read-only.');
  if (round.id !== activeId) throw new ApiError(409, 'ROUND_CHANGED', 'The selected round changed.');
}
export async function bumpLearner(tx: Transaction, actorId: string) {
  await tx.update(learnerStates).set({ version: sql`${learnerStates.version} + 1` }).where(eq(learnerStates.accountId, actorId));
}
