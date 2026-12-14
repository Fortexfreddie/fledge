import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { AppConfig } from './config';
import * as schema from './schema';
import { ApiError } from './errors';

@Injectable()
export class Database implements OnModuleDestroy {
  readonly pool: Pool | null;
  readonly db: NodePgDatabase<typeof schema> | null;
  constructor(config: AppConfig) {
    this.pool = config.value.DATABASE_URL ? new Pool({
      connectionString: config.value.DATABASE_URL,
      max: 10, connectionTimeoutMillis: 3000, idleTimeoutMillis: 30000,
      statement_timeout: 8000, application_name: 'fledge-api'
    }) : null;
    // Avoid logging driver errors which can contain connection information.
    this.pool?.on('error', () => { /* readiness/requests expose safe availability */ });
    this.db = this.pool ? drizzle(this.pool, { schema }) : null;
  }
  requireDb() {
    if (!this.db) throw new ApiError(503, 'DATABASE_UNAVAILABLE', 'Persistence is not configured.');
    return this.db;
  }
  async ready(): Promise<boolean> {
    if (!this.pool) return false;
    try {
      // Schema readiness, not merely a reachable PostgreSQL process.
      await this.pool.query('select r.pause_reason, r.archive_snapshot, c.id, o.id, v.version from rounds r, round_commands c, valuation_observations o, rule_revisions v limit 0');
      await this.pool.query('select c.password_hash, s.token_hash, p.token_hash, l.resets_at from account_credentials c, auth_sessions s, password_resets p, auth_rate_limits l limit 0');
      await this.pool.query('select id, learner_token_hash, guardian_token_hash, version, state, last_command_role, last_command_digest, created_at, expires_at from replay_sessions limit 0');
      await this.pool.query('select a.role, i.token_hash, l.ended_at, l.lesson_version, l.lesson_state from accounts a, family_invitations i, family_links l limit 0');
      await this.pool.query('select i.proposal,l.guided_revision,l.historical,r.guided_link_id,f.approval_id,a.terms,q.impact from family_invitations i, family_links l, rounds r, fills f, guided_agreements a, guided_requests q limit 0');
      await this.pool.query('select p.time_zone, a.activity, e.question_id, w.xp, d.local_date, r.due_local_date, n.entry, c.digest from learning_profiles p, learning_attempts a, learning_events e, learning_awards w, learning_days d, learning_reviews r, learning_notebook n, learning_commands c limit 0');
      return true;
    } catch { return false; }
  }
  async onModuleDestroy() { await this.pool?.end(); }
}
export type Db = NodePgDatabase<typeof schema>;
export type Transaction = Parameters<Parameters<Db['transaction']>[0]>[0];
