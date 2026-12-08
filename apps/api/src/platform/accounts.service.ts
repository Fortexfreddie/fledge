import { Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { Database } from './database';
import { learnerStates } from './schema';

@Injectable()
export class AccountsService {
  constructor(private readonly database: Database) {}

  async ownState(accountId: string) {
    const [state] = await this.database.requireDb().select({ accountId: learnerStates.accountId, activeRoundId: learnerStates.activeRoundId }).from(learnerStates).where(eq(learnerStates.accountId, accountId));
    if (!state) throw new Error('Learner state unavailable');
    return { contractVersion: '1', ...state };
  }
}
