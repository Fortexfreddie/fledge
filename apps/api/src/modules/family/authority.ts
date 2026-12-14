import { and, eq, inArray, isNull, lte } from 'drizzle-orm';
import type { Transaction } from '../../platform/database';
import { ApiError } from '../../platform/errors';
import { agreements, exceptions, familyLinks, rounds } from '../../platform/schema';
import { canonical } from '../../platform/command-digest';

export const dayMs = 24 * 60 * 60 * 1000;
export function staleAuthority() {
  return new ApiError(409, 'GUIDANCE_CHANGED', 'Review the latest agreement and request before continuing.');
}

// Caller owns the stable learner lock and active round lock. No provider I/O here.
export async function authority(tx: Transaction, round: typeof rounds.$inferSelect) {
  if (!round.guidedLinkId) return null;
  const [row] = await tx.select({ agreement: agreements, guardianId: familyLinks.guardianId })
    .from(familyLinks).innerJoin(agreements, and(eq(agreements.linkId, familyLinks.id), eq(agreements.revision, familyLinks.guidedRevision)))
    .where(and(eq(familyLinks.id, round.guidedLinkId), isNull(familyLinks.endedAt), eq(familyLinks.learnerId, round.ownerId),
      eq(agreements.learnerId, round.ownerId), eq(agreements.roundId, round.id), eq(agreements.ruleVersion, round.ruleVersion)));
  if (!row || canonical(row.agreement.terms.rules) !== canonical(round.rules)) throw staleAuthority();
  return row;
}

export function outstanding(linkId: string) {
  return and(eq(exceptions.linkId, linkId), inArray(exceptions.status, ['pending', 'approved']));
}
export async function expireRequests(tx: Transaction, linkId: string, now: Date) {
  await tx.update(exceptions).set({ status: 'expired' }).where(and(outstanding(linkId), lte(exceptions.expiresAt, now)));
}
export async function invalidate(tx: Transaction, linkId: string, now: Date, cancel = false) {
  await expireRequests(tx, linkId, now);
  await tx.update(exceptions).set({ status: cancel ? 'cancelled' : 'invalidated' }).where(outstanding(linkId));
}
