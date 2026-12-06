import { resolve } from 'node:path';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { loadEnvironment, parseConfig } from '../src/platform/config';
import { instruments } from '../src/platform/schema';
import { catalog } from '../src/modules/market/registry';

async function main() {
  loadEnvironment();
  const config = parseConfig(process.env);
  if (!config.DATABASE_URL) throw new Error('DATABASE_URL required');
  const pool = new Pool({ connectionString: config.DATABASE_URL, max: 1, connectionTimeoutMillis: 3000 });
  try {
    const db = drizzle(pool);
    await migrate(db, { migrationsFolder: resolve(__dirname, '../drizzle') });
    await db.insert(instruments).values(catalog().map((item) => ({ id: item.id, metadata: item, tradeEnabled: false, validationStatus: 'unvalidated' }))).onConflictDoNothing();
    process.stdout.write('Migrations applied; candidates seeded as unvalidated/not trade-enabled.\n');
  } finally { await pool.end(); }
}
void main().catch(() => { process.stderr.write('Migration failed. Check DATABASE_URL, PostgreSQL access and migration permissions. No credentials were logged.\n'); process.exitCode = 1; });
