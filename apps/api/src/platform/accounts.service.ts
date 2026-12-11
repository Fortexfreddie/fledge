import { Injectable } from '@nestjs/common';
import type { AccountRole, AccountState } from '@fledge/contracts';
import { eq } from 'drizzle-orm';
import { Database, type Db } from './database';
import { accounts, learnerStates } from './schema';

@Injectable()
export class AccountsService {
  constructor(private readonly database: Database) {}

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
