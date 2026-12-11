import { ProviderClient, readMarketJson } from '../src/modules/market/provider-client';
import { rayReplayProPath, rayReplaySource } from '../src/modules/replay/ray-market';
import { ReplayVerificationError, verifyReplayCandles } from '../src/modules/replay/verify-candles';
import { loadEnvironment } from '../src/platform/config';
import { ApiError } from '../src/platform/errors';

async function main(args: string[]) {
  if (args.length > 1 || (args.length === 1 && args[0] !== '--pro')) {
    throw new ReplayVerificationError('Usage: replay:verify [--pro]');
  }
  const url = new URL(rayReplaySource.evidenceUrl);
  const pro = args[0] === '--pro';
  const provider = pro ? 'CoinGecko Pro' : 'GeckoTerminal public';
  process.stdout.write(`Checking ${provider}: Solana RAY/USDC pool ${rayReplaySource.pool}\n`);
  let data: unknown;
  if (pro) {
    loadEnvironment();
    const client = new ProviderClient({ key: process.env.COINGECKO_PRO_API_KEY });
    data = await client.get(rayReplayProPath);
  } else {
    const response = await fetch(url, {
      headers: { accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new ReplayVerificationError(`Public pool history returned HTTP ${response.status}.`);
    }
    data = await readMarketJson(response, 524288);
  }
  for (const row of verifyReplayCandles(data)) {
    process.stdout.write(`Verified ${row.date} UTC OHLCV, closing at ${row.closeUsd} USD per RAY\n`);
  }
}

if (require.main === module) {
  void main(process.argv.slice(2)).catch((error: unknown) => {
    const message = error instanceof ReplayVerificationError ? error.message
      : error instanceof ApiError ? error.code : 'The selected pool history endpoint could not be reached.';
    process.stderr.write(`Replay verification failed: ${message}\n`);
    process.exitCode = 1;
  });
}
