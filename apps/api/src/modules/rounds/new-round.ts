import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import type { Rules } from '@fledge/contracts';
import type { Transaction } from '../../platform/database';
import { cashJournal, learnerStates, rounds, ruleRevisions } from '../../platform/schema';

/** Caller must already hold this learner's stable state lock. No top-up path. */
export async function openRound(tx: Transaction, ownerId: string, startingCash: string, rules: Rules, policyVersion: string, now: Date,
  guidance?: { linkId: string; guardianId: string }) {
  const id = randomUUID();
  const [round] = await tx.insert(rounds).values({ id, ownerId, startingCash, cash: startingCash, rules, policyVersion, createdAt: now, guidedLinkId: guidance?.linkId }).returning();
  if (!round) throw new Error('Round creation failed');
  await tx.insert(ruleRevisions).values({ roundId: id, version: 0, rules, changedByAccountId: guidance?.guardianId ?? ownerId, createdAt: now });
  await tx.insert(cashJournal).values({ id: randomUUID(), roundId: id, kind: 'opening', deltaUsd: startingCash, createdAt: now });
  await tx.update(learnerStates).set({ activeRoundId: id, version: sql`${learnerStates.version} + 1` }).where(eq(learnerStates.accountId, ownerId));
  return round;
}
