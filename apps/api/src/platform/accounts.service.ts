import { Injectable } from '@nestjs/common';
import type { AccountRole, AccountState, Profile } from '@fledge/contracts';
import { eq, sql } from 'drizzle-orm';
import { Database, type Db } from './database';
import { accountCredentials, accounts, familyInvitations, familyLinks, learnerStates } from './schema';
import { Clock } from '../modules/trading/runtime';

@Injectable()
export class AccountsService {
  constructor(private readonly database: Database, private readonly clock: Clock) {}

  // One statement, one snapshot. Navigation doesn't need a list of contacts,
  // request messages, codes, or anyone's financial or learning records.
  async profile(accountId: string): Promise<Profile> {
    const open = sql`${familyInvitations.guardianId} = ${accountId} and ${familyInvitations.acceptedAt} is null
      and ${familyInvitations.cancelledAt} is null and ${familyInvitations.expiresAt} > ${this.clock.now()}`;
    const [row] = await this.database.requireDb().select({
      accountId: accountCredentials.accountId, email: accountCredentials.email,
      hasParent: sql<boolean>`exists(select 1 from ${familyLinks} where ${familyLinks.learnerId} = ${accountId} and ${familyLinks.endedAt} is null)`,
      linkedLearners: sql<number>`(select count(*)::int from ${familyLinks} where ${familyLinks.guardianId} = ${accountId} and ${familyLinks.endedAt} is null)`,
      archivedLessons: sql<number>`(select count(*)::int from ${familyLinks} where ${familyLinks.learnerId} = ${accountId} and ${familyLinks.endedAt} is not null)`,
      lastLinkEndedAt: sql`(select max(${familyLinks.endedAt}) from ${familyLinks} where ${familyLinks.guardianId} = ${accountId})`.mapWith(familyLinks.endedAt),
      openInvitations: sql<number>`(select count(*)::int from ${familyInvitations} where ${open})`,
      nextExpiry: sql`(select min(${familyInvitations.expiresAt}) from ${familyInvitations} where ${open})`.mapWith(familyInvitations.expiresAt)
    }).from(accountCredentials).where(eq(accountCredentials.accountId, accountId));
    if (!row) throw new Error('Account profile unavailable');
    return { ...row, lastLinkEndedAt: row.lastLinkEndedAt?.toISOString() ?? null, nextExpiry: row.nextExpiry?.toISOString() ?? null };
  }

  async ownState(accountId: string, db: Pick<Db, 'select'> = this.database.requireDb()): Promise<AccountState> {
    const [state] = await db.select({ accountId: accounts.id, activeRoundId: learnerStates.activeRoundId, role: accounts.role })
      .from(accounts).innerJoin(learnerStates, eq(learnerStates.accountId, accounts.id)).where(eq(accounts.id, accountId));
    if (!state) throw new Error('Learner state unavailable');
    return { contractVersion: '1', ...state };
  }

  changeRole(accountId: string, role: AccountRole): Promise<AccountState> {
    return this.database.requireDb().transaction(async (tx) => {
      await tx.update(accounts).set({ role }).where(eq(accounts.id, accountId));
      return this.ownState(accountId, tx);
    });
  }
}
