import { and, eq, isNull, or } from 'drizzle-orm';
import type { Db, Transaction } from '../../platform/database';
import { ApiError } from '../../platform/errors';
import { familyLinks, learnerStates } from '../../platform/schema';
import type { ReplayRole } from '../replay/replay-workflow';

function missingLink() {
  return new ApiError(404, 'FAMILY_LINK_NOT_FOUND', 'Family connection not found.');
}

type Membership = { link: typeof familyLinks.$inferSelect; role: ReplayRole };
export function getFamilyLink(db: Transaction, linkId: string, actorId: string, lock: true): Promise<Membership>;
export function getFamilyLink(db: Pick<Db, 'select'>, linkId: string, actorId: string, lock: false, allowEndedLearner?: boolean): Promise<Membership>;
export async function getFamilyLink(db: Pick<Db | Transaction, 'select'>, linkId: string, actorId: string, lock: boolean, allowEndedLearner = false) {
  const membership = and(
    eq(familyLinks.id, linkId),
    or(eq(familyLinks.guardianId, actorId), eq(familyLinks.learnerId, actorId)),
    allowEndedLearner ? or(isNull(familyLinks.endedAt), eq(familyLinks.learnerId, actorId)) : isNull(familyLinks.endedAt)
  );
  if (lock) {
    const [member] = await db.select({ learnerId: familyLinks.learnerId }).from(familyLinks).where(membership);
    if (!member) throw missingLink();
    // All guided writers lock the stable learner row before the active link.
    await db.select({ id: learnerStates.accountId }).from(learnerStates).where(eq(learnerStates.accountId, member.learnerId)).for('update');
  }
  const query = db.select().from(familyLinks).where(membership);
  const [link] = await (lock ? query.for('update') : query);
  if (!link) throw missingLink();
  const role: ReplayRole = link.guardianId === actorId ? 'guardian' : 'learner';
  return { link, role };
}
