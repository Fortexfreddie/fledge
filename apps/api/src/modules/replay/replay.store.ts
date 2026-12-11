import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { and, eq, gt, lte, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { Database, type Db } from '../../platform/database';
import { ApiError } from '../../platform/errors';
import { replaySessions } from '../../platform/schema';
import { hashToken, newToken, tokenSchema } from '../auth/security';
import { initialReplayState, type ReplayRole, type ReplayState } from './replay-workflow';

const lifetimeMs = 24 * 60 * 60 * 1000;
const sessionId = z.uuid();
const sessionColumns = {
  id: replaySessions.id,
  version: replaySessions.version,
  expiresAt: replaySessions.expiresAt,
  state: replaySessions.state
};
type SessionFields = Pick<typeof replaySessions.$inferSelect, keyof typeof sessionColumns>;

function publicSession(row: SessionFields) {
  return { id: row.id, version: row.version, expiresAt: row.expiresAt.toISOString(), state: row.state };
}

function notFound() {
  return new ApiError(404, 'REPLAY_NOT_FOUND', 'Replay session not found.');
}

async function authorizedSession(db: Pick<Db, 'select'>, id: string, token: string, lock: boolean) {
  if (!sessionId.safeParse(id).success || !tokenSchema.safeParse(token).success) throw notFound();
  const hash = hashToken(token);
  const query = db.select({
    ...sessionColumns,
    role: sql<ReplayRole>`case when ${replaySessions.learnerTokenHash} = ${hash} then 'learner' else 'guardian' end`,
    lastCommandRole: replaySessions.lastCommandRole,
    lastCommandDigest: replaySessions.lastCommandDigest
  }).from(replaySessions).where(and(
    eq(replaySessions.id, id),
    or(eq(replaySessions.learnerTokenHash, hash), eq(replaySessions.guardianTokenHash, hash))
  ));
  const [row] = await (lock ? query.for('update') : query);
  // A concurrent command may have held the row lock until after expiry.
  if (!row || row.expiresAt.getTime() <= Date.now()) throw notFound();
  return row;
}

@Injectable()
export class ReplayStore {
  constructor(private readonly database: Database) {}

  async create() {
    const learnerToken = newToken();
    const guardianToken = newToken();
    const session = await this.database.requireDb().transaction(async (tx) => {
      await tx.delete(replaySessions).where(lte(replaySessions.expiresAt, new Date()));
      const createdAt = new Date();
      const [row] = await tx.insert(replaySessions).values({
        id: randomUUID(),
        learnerTokenHash: hashToken(learnerToken),
        guardianTokenHash: hashToken(guardianToken),
        state: initialReplayState(),
        createdAt,
        expiresAt: new Date(createdAt.getTime() + lifetimeMs)
      }).returning(sessionColumns);
      if (!row) throw new Error('Replay creation failed.');
      return publicSession(row);
    });
    return { session, learnerToken, guardianToken };
  }

  async read(id: string, token: string) {
    const row = await authorizedSession(this.database.requireDb(), id, token, false);
    return { session: publicSession(row), role: row.role };
  }

  async apply(
    id: string, token: string, expectedVersion: number, commandDigest: string,
    transition: (state: ReplayState, role: ReplayRole) => ReplayState
  ) {
    return this.database.requireDb().transaction(async (tx) => {
      const row = await authorizedSession(tx, id, token, true);
      if (expectedVersion !== row.version) {
        if (expectedVersion === row.version - 1 && row.lastCommandRole === row.role && row.lastCommandDigest === commandDigest) {
          return { session: publicSession(row), role: row.role };
        }
        throw new ApiError(409, 'REPLAY_CHANGED', 'This replay has changed. Refresh before continuing.');
      }
      const state = transition(row.state, row.role);
      const [updated] = await tx.update(replaySessions).set({
        state, version: row.version + 1, lastCommandRole: row.role, lastCommandDigest: commandDigest
      }).where(and(eq(replaySessions.id, id), gt(replaySessions.expiresAt, new Date()))).returning(sessionColumns);
      if (!updated) throw notFound();
      return { session: publicSession(updated), role: row.role };
    });
  }
}
