import { eq } from 'drizzle-orm';
import { loadEnvironment, AppConfig } from '../src/platform/config';
import { Database } from '../src/platform/database';
import { instruments } from '../src/platform/schema';
import { originalPracticeMarkets, phase9PracticeMarkets } from '@fledge/simulation-core';
import { approval, candidates } from '../src/modules/market/registry';

// Each reviewed set is a separate, atomic opt-in. Only update unvalidated
// seed rows; never re-enable a revoked registration or overwrite another set.
async function main() {
  const [flag, ...extra] = process.argv.slice(2);
  const practiceMarkets = flag === '--approved-five' ? originalPracticeMarkets
    : flag === '--approved-new-24' ? phase9PracticeMarkets : null;
  if (!practiceMarkets || extra.length) throw new Error();
  loadEnvironment();
  const db = new Database(new AppConfig());
  try {
    await db.requireDb().transaction(async tx => {
      for (const id of practiceMarkets) {
        const [row] = await tx.select().from(instruments).where(eq(instruments.id, id)).for('update');
        const candidate = candidates.find(c => c.id === id)!;
        const metadata = approval(candidate);
        if (!row || !metadata || row.tradeEnabled || row.validationStatus !== 'unvalidated' || row.metadata.policyVersion ||
          row.metadata.id !== id || row.metadata.mint !== candidate.mint || row.metadata.unitBasis !== candidate.unitBasis ||
          row.metadata.network !== candidate.network || row.metadata.sourcePattern !== candidate.sourcePattern) throw new Error();
        await tx.update(instruments).set({ validationStatus: 'validated', tradeEnabled: true, metadata }).where(eq(instruments.id, id));
      }
    });
    console.log('Paper USD source registrations updated:', practiceMarkets.join(', '));
  } finally { await db.onModuleDestroy(); }
}
void main().catch(() => { console.error('Paper source approval was not confirmed. Verify registrations before retrying.'); process.exitCode = 1; });
