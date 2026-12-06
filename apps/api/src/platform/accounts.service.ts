import { Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { Database } from './database';
import { accounts, learnerStates } from './schema';

@Injectable()
export class AccountsService {
  constructor(private readonly database: Database) {}

  async resolveIdentity(issuer: string, subject: string) {
    // Concurrent first sign-ins serialize on the external-identity unique key.
    // Provision only minimal identity and the stable learner lock row. No cash,
    // age, email, provider metadata, guardian authority or fixture round import.
    return this.database.requireDb().transaction(async (tx) => {
      await tx.insert(accounts).values({ id: randomUUID(), issuer, subject, createdAt: new Date() })
        .onConflictDoNothing({ target: [accounts.issuer, accounts.subject] });
      const [account] = await tx.select({ id: accounts.id }).from(accounts).where(and(eq(accounts.issuer, issuer), eq(accounts.subject, subject)));
      if (!account) throw new Error('Identity mapping failed');
      await tx.insert(learnerStates).values({ accountId: account.id }).onConflictDoNothing();
      return account.id;
    });
  }
  async ownState(accountId: string) {
    const [state] = await this.database.requireDb().select({ accountId: learnerStates.accountId, activeRoundId: learnerStates.activeRoundId }).from(learnerStates).where(eq(learnerStates.accountId, accountId));
    if (!state) throw new Error('Learner state unavailable');
    return { contractVersion: '1', ...state };
  }
}
