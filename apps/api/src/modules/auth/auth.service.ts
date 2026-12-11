import { Injectable } from '@nestjs/common';
import { and, eq, gt, lt } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { AccountRole } from '@fledge/contracts';
import { Clock } from '../trading/runtime';
import { AppConfig } from '../../platform/config';
import { AccountsService } from '../../platform/accounts.service';
import { Database, type Transaction } from '../../platform/database';
import { ApiError } from '../../platform/errors';
import { accountCredentials, accounts, authSessions, learnerStates, passwordResets } from '../../platform/schema';
import { PasswordHasher } from './passwords';
import { RecoveryMailer } from './recovery-mailer';
import { hashToken, newToken } from './security';

const invalidCredentials = () => new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
const invalidReset = () => new ApiError(400, 'INVALID_RESET_TOKEN', 'The password reset link is invalid or expired.');

@Injectable()
export class AuthService {
  constructor(private readonly database: Database, private readonly passwords: PasswordHasher, private readonly config: AppConfig, private readonly clock: Clock, private readonly mailer: RecoveryMailer, private readonly accounts: AccountsService) {}

  async signUp(email: string, password: string, previousToken?: string, role: AccountRole = 'teen') {
    const passwordHash = await this.passwords.hash(password), id = randomUUID();
    return this.database.requireDb().transaction(async (tx) => {
      const now = this.clock.now();
      await tx.insert(accounts).values({ id, createdAt: now, role });
      const [credential] = await tx.insert(accountCredentials).values({ accountId: id, email, passwordHash, createdAt: now, updatedAt: now }).onConflictDoNothing({ target: accountCredentials.email }).returning({ accountId: accountCredentials.accountId });
      // Throwing rolls back the account as well; no orphan accounts on conflicts.
      if (!credential) throw new ApiError(409, 'ACCOUNT_UNAVAILABLE', 'An account could not be created with these details.');
      await tx.insert(learnerStates).values({ accountId: id });
      return this.createSession(tx, id, previousToken);
    });
  }

  async signIn(email: string, password: string, previousToken?: string) {
    const db = this.database.requireDb();
    const [candidate] = await db.select().from(accountCredentials).where(eq(accountCredentials.email, email));
    if (!(await this.passwords.verify(password, candidate?.passwordHash)) || !candidate) throw invalidCredentials();
    return db.transaction(async (tx) => {
      const [current] = await tx.select().from(accountCredentials).where(eq(accountCredentials.accountId, candidate.accountId)).for('update');
      // A reset that committed during Argon2 verification must not resurrect a
      // session for the previous password. Reset and sign-in share this lock.
      if (!current || current.passwordHash !== candidate.passwordHash) throw invalidCredentials();
      return this.createSession(tx, current.accountId, previousToken);
    });
  }

  private async createSession(tx: Transaction, accountId: string, previousToken?: string) {
    const token = newToken(), now = this.clock.now();
    await tx.delete(authSessions).where(lt(authSessions.expiresAt, now));
    if (previousToken) await tx.delete(authSessions).where(eq(authSessions.tokenHash, hashToken(previousToken)));
    await tx.insert(authSessions).values({ tokenHash: hashToken(token), accountId, createdAt: now, expiresAt: new Date(now.getTime() + this.config.value.AUTH_SESSION_TTL_SECONDS * 1000) });
    const state = await this.accounts.ownState(accountId, tx);
    return { state, token };
  }

  async verifySession(token: string) {
    const [session] = await this.database.requireDb().select({ accountId: authSessions.accountId }).from(authSessions)
      .innerJoin(accountCredentials, eq(accountCredentials.accountId, authSessions.accountId))
      .where(and(eq(authSessions.tokenHash, hashToken(token)), gt(authSessions.expiresAt, this.clock.now())));
    return session ?? null;
  }

  async signOut(token?: string) {
    if (token) await this.database.requireDb().delete(authSessions).where(eq(authSessions.tokenHash, hashToken(token)));
  }

  async forgotPassword(email: string) {
    await this.mailer.enqueue(email, async () => {
      const db = this.database.requireDb();
      const [candidate] = await db.select({ accountId: accountCredentials.accountId }).from(accountCredentials).where(eq(accountCredentials.email, email));
      if (!candidate) return;
      const token = newToken();
      await db.transaction(async (tx) => {
        await tx.select().from(accountCredentials).where(eq(accountCredentials.accountId, candidate.accountId)).for('update');
        const now = this.clock.now();
        await tx.delete(passwordResets).where(lt(passwordResets.expiresAt, now));
        await tx.delete(passwordResets).where(eq(passwordResets.accountId, candidate.accountId));
        await tx.insert(passwordResets).values({ tokenHash: hashToken(token), accountId: candidate.accountId, createdAt: now, expiresAt: new Date(now.getTime() + this.config.value.AUTH_RESET_TTL_SECONDS * 1000) });
      });
      return token;
    });
  }

  async resetPassword(token: string, password: string) {
    const db = this.database.requireDb(), tokenHash = hashToken(token);
    const [candidate] = await db.select().from(passwordResets).where(and(eq(passwordResets.tokenHash, tokenHash), gt(passwordResets.expiresAt, this.clock.now())));
    if (!candidate) throw invalidReset();
    const passwordHash = await this.passwords.hash(password);
    await db.transaction(async (tx) => {
      await tx.select().from(accountCredentials).where(eq(accountCredentials.accountId, candidate.accountId)).for('update');
      const now = this.clock.now();
      const [consumed] = await tx.delete(passwordResets).where(and(eq(passwordResets.tokenHash, tokenHash), gt(passwordResets.expiresAt, now))).returning({ accountId: passwordResets.accountId });
      if (!consumed) throw invalidReset();
      await tx.update(accountCredentials).set({ passwordHash, updatedAt: now }).where(eq(accountCredentials.accountId, consumed.accountId));
      await tx.delete(authSessions).where(eq(authSessions.accountId, consumed.accountId));
      await tx.delete(passwordResets).where(eq(passwordResets.accountId, consumed.accountId));
    });
  }
}
