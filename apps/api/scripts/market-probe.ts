import { loadEnvironment, parseConfig } from '../src/platform/config';
import { ApiError } from '../src/platform/errors';
import { CoinReferenceAdapter, SolanaTokenAdapter, checkIdentity } from '../src/modules/market/adapters';
import { ProviderClient } from '../src/modules/market/provider-client';
import { candidates } from '../src/modules/market/registry';
import { overallValidationStatus } from '../src/modules/market/validation-report';

type Check = { status: 'passed' | 'failed' | 'not checked' | 'needs manual verification'; detail: string };
async function main() {
  loadEnvironment();
  const config = parseConfig(process.env), live = process.argv.includes('--live') && Boolean(config.COINGECKO_PRO_API_KEY);
  const client = new ProviderClient({ key: config.COINGECKO_PRO_API_KEY });
  const coin = new CoinReferenceAdapter(client), token = new SolanaTokenAdapter(client);
  // Bounded opt-in checks for the proposed paper USD feeds. The routed mint
  // source is still used by the default, historical coverage report below.
  if (live && process.argv.includes('--references')) {
    const quotesOnly = process.argv.includes('--quotes-only');
    for (const candidate of candidates) {
      try {
        if (!quotesOnly) await checkIdentity(client, candidate);
        if (candidate.classification === 'tokenized-equity-exposure') {
          if (!quotesOnly) console.log(candidate.symbol, 'identity matched; corporate actions unresolved');
          continue;
        }
        const snapshot = await (candidate.mint ? token.aggregate(candidate) : coin.price(candidate));
        console.log(candidate.symbol, quotesOnly ? 'sample' : 'identity matched', snapshot.sourceId, snapshot.decimalPrice, snapshot.providerUpdatedAt, snapshot.retrievedAt);
        if (!snapshot.providerUpdatedAt) process.exitCode = 1;
      } catch (error) {
        console.log(candidate.symbol, error instanceof ApiError ? error.code : 'PROBE_FAILED');
        process.exitCode = 1;
        if (error instanceof ApiError && error.code === 'UPSTREAM_RATE_LIMITED') break;
      }
    }
    return;
  }
  const report = [];
  let failed = false;
  for (const candidate of candidates) {
    const notChecked: Check = { status: 'not checked', detail: 'Authenticated validation not run: both --live and a private Pro/Analyst key are required.' };
    const checks: Record<string, Check> = {
      identity: notChecked, currentPrice: notChecked, history: notChecked, timestamps: notChecked, planAccess: notChecked,
      unitsAndCorporateActions: { status: 'needs manual verification', detail: 'A price/history response does not validate raw versus normalized units, adjustments, or corporate actions.' },
      freshnessPolicy: { status: 'needs manual verification', detail: 'Observe endpoint update cadence and timestamp semantics before agreeing OPEN-03.' },
      priceHistoryCompatibility: { status: 'needs manual verification', detail: 'Verify source and unit compatibility; routed token price and most-liquid-pool history are distinct. No pool is invented.' }
    };
    if (live) {
      const adapter = candidate.sourcePattern === 'coin-reference' ? coin : token;
      const errors: string[] = [];
      try { await checkIdentity(client, candidate); checks.identity = { status: 'passed', detail: 'Exact CoinGecko ID and applicable Solana mint matched the coin metadata response.' }; }
      catch (error) { const code = error instanceof ApiError ? error.code : 'PROBE_FAILED'; checks.identity = { status: 'failed', detail: code }; errors.push(code); failed = true; }
      try {
        const snapshot = await adapter.price(candidate);
        checks.currentPrice = { status: 'passed', detail: `USD price available from ${snapshot.sourceId}; not trade-enabled.` };
        checks.timestamps = { status: snapshot.providerUpdatedAt || snapshot.lastTradeAt ? 'needs manual verification' : 'failed', detail: `providerUpdatedAt=${snapshot.providerUpdatedAt ?? 'absent'}; lastTradeAt=${snapshot.lastTradeAt ?? 'absent'}; retrievedAt=${snapshot.retrievedAt}; freshness acceptance remains unapproved.` };
        if (checks.timestamps.status === 'failed') failed = true;
      } catch (error) { const code = error instanceof ApiError ? error.code : 'PROBE_FAILED'; checks.currentPrice = { status: 'failed', detail: code }; errors.push(code); failed = true; }
      try {
        const history = await adapter.history(candidate);
        checks.history = { status: history.points.length ? 'passed' : 'failed', detail: `${history.points.length} actual points; ${history.coverage.from ?? 'no start'} through ${history.coverage.to ?? 'no end'}; gaps not filled.` };
        if (!history.points.length) failed = true;
      } catch (error) { const code = error instanceof ApiError ? error.code : 'PROBE_FAILED'; checks.history = { status: 'failed', detail: code }; errors.push(code); failed = true; }
      checks.planAccess = { status: errors.length ? 'failed' : 'passed', detail: errors.length ? `Endpoint check failures: ${errors.join(', ')}. Not proof all failures are plan-related.` : 'Selected identity/price/history requests succeeded under this key; no continuing access guarantee.' };
    }
    report.push({ instrumentId: candidate.id, mint: candidate.mint, sourcePattern: candidate.sourcePattern, tradeEnabled: false, checks });
  }
  const overallStatus = overallValidationStatus(report.flatMap((item) => Object.values(item.checks).map((check) => check.status)));
  process.stdout.write(`${JSON.stringify({ authenticatedValidationPerformed: live, overallStatus, report, liveFillsEnabled: false }, null, 2)}\n`);
  if (failed) process.exitCode = 1;
}
void main().catch(() => { process.stderr.write('Probe could not run. Check private configuration. No provider credentials or response bodies were logged.\n'); process.exitCode = 1; });
