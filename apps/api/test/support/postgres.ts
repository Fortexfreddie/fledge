import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { Pool } from 'pg';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Database } from '../../src/platform/database';
import { AppConfig, parseConfig } from '../../src/platform/config';
import { accounts, instruments, learnerStates } from '../../src/platform/schema';
import { catalog } from '../../src/modules/market/registry';

export async function isolatedPostgres(options?: { afterPhase1?: (database: Database) => Promise<void> }) {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('BLOCKED: TEST_DATABASE_URL is required. No database tests ran.');
  const schemaName = `fledge_test_${randomUUID().replaceAll('-', '')}`;
  if (!/^fledge_test_[a-f0-9]{32}$/.test(schemaName)) throw new Error('Invalid isolated schema name');
  const admin = new Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 3000 });
  let created = false;
  let database: Database | undefined;
  try {
    await admin.query(`CREATE SCHEMA "${schemaName}"`);
    created = true;
    const scopedUrl = new URL(url);
    // Deliberately excludes public. All ORM queries and the EXACT checked-in
    // SQL migrations operate solely inside this per-run schema.
    scopedUrl.searchParams.set('options', `-c search_path=${schemaName},pg_catalog`);
    const config: AppConfig = { value: parseConfig({ NODE_ENV: 'test', DATABASE_URL: scopedUrl.toString(), LOG_LEVEL: 'silent' }) };
    database = new Database(config);
    const db = database.requireDb();
    if (options?.afterPhase1) {
      // Apply the actual Phase 1 migration through Drizzle first, then exercise
      // the actual upgrade. The temporary slice contains ONLY checked-in SQL
      // and metadata, never .env, a provider key, or other private config.
      const base = resolve(__dirname, '../../../../.local');
      mkdirSync(base, { recursive: true });
      const folder = mkdtempSync(resolve(base, 'migration-slice-'));
      try {
        mkdirSync(resolve(folder, 'meta'));
        const journal = JSON.parse(readFileSync(resolve(__dirname, '../../drizzle/meta/_journal.json'), 'utf8')) as { version: string; dialect: string; entries: { tag: string }[] };
        const first = journal.entries[0];
        if (!first) throw new Error('Phase 1 migration missing');
        copyFileSync(resolve(__dirname, `../../drizzle/${first.tag}.sql`), resolve(folder, `${first.tag}.sql`));
        writeFileSync(resolve(folder, 'meta/_journal.json'), JSON.stringify({ ...journal, entries: [first] }));
        await migrate(db, { migrationsFolder: folder, migrationsSchema: schemaName });
        await options.afterPhase1(database);
      } finally { rmSync(folder, { recursive: true, force: true }); } // exactly the fresh directory created above
    }
    await migrate(db, { migrationsFolder: resolve(__dirname, '../../drizzle'), migrationsSchema: schemaName });
    // A second application is intentionally a no-op; the migration journal is
    // inside the same isolated schema, not a shared/public Drizzle journal.
    await migrate(db, { migrationsFolder: resolve(__dirname, '../../drizzle'), migrationsSchema: schemaName });
    await db.insert(instruments).values(catalog().map((item) => ({ id: item.id, metadata: item, tradeEnabled: false, validationStatus: 'unvalidated' }))).onConflictDoNothing();
    return {
      database, db, config, schemaName,
      async actor() {
        const id = randomUUID();
        await db.insert(accounts).values({ id, issuer: 'TEST-ONLY:fictional', subject: id, createdAt: new Date('2026-12-06T12:00:00Z') });
        await db.insert(learnerStates).values({ accountId: id });
        return id;
      },
      async close() {
        await database?.onModuleDestroy();
        // Only the schema name generated and created by this invocation.
        await admin.query(`DROP SCHEMA "${schemaName}" CASCADE`);
        await admin.end();
      }
    };
  } catch (error) {
    await database?.onModuleDestroy();
    if (created) await admin.query(`DROP SCHEMA "${schemaName}" CASCADE`);
    await admin.end();
    throw error;
  }
}
export type IsolatedPostgres = Awaited<ReturnType<typeof isolatedPostgres>>;
