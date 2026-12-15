import { historicalSampleId, replayDays, type InstrumentId, type ReplayInstrument } from '@fledge/contracts';
import { rayReplaySource } from '../replay/ray-market';
import type { CandidateInstrument } from './registry';

// Fixed base/USDC markets, never resolved from the chart's changing pool.
export const replayPools: Readonly<Partial<Record<InstrumentId, string>>> = {
  raydium: rayReplaySource.pool,
  'jupiter-exchange-solana': 'Et6HnPjetV8AzmxNAfzKJ6ax5VM82ZB7phY465Ns5iZW',
  'jito-governance-token': '93MjUKNKxazKmgS3GBX2Gj2BttEjJUyi7NYeyDHdHSc2',
  orca: '2p7nYbtPBgtmY69NsE8DAW6szpRJn7tQvDnqvoEWQvjY',
  kamino: '3ndjN1nJVUKGrJBc1hhVpER6kWTZKHdyDrPyCJyX3CXK',
  'pyth-network': '6UJJapjaWALGfDckjxPk6SgMtv4fuvPsmx3WPxc9VTEx',
  'render-token': 'HAWNPF6UZ8YgWisd2gsECNSchdn3hQTEujsZtGxKM1MW',
  helium: 'Eqw3bZU92t5LbTFKbaA4MTBvHcvYZDBnW7dxi14wemCF',
  wormhole: '4gBdoceUxqqcyzgAqkN3wC5FivB34FwFJvTvgdUf6vLz',
  grass: 'Bi6Z2gutkfnqx2z5dtv2UGMTruf4qLKeSQQyzfZJ85Vh',
  io: 'DeC8TwoqTD8q5iQ9eG8L5syAvzadA4yMXpSgxywA6uxe',
  meteora: '5hbf9JP8k5zdrZp9pokPypFQoBse5mGCmW6nqodurGcd',
  'pump-fun': '2uF4Xh61rDwxnG9woyxsVQP7zuA6kLFpb3NvnRQeoiSd',
  debridge: 'E5H5BXLranyJFHEzvR3R2j6kGDQ3Fnx8sPKSsgYqyya8',
  metaplex: '78QBVQz3EnpuzmY42LRcCkn7gSyuFEMmQn1m5bY1yHgw',
  nosana: '3GkFzURGWNWyErnjQvnkZpgcLnNocjnRwvMYXiVDiVQk',
  tensor: '7LqL8hDYVYBgoif19fSozZurxm3ve129tfkftz6WdFkR',
  marinade: '2yNwARmTmc3NzYMETCZQjAE5GGCPgviH6hiBsxaeikTK',
  'magic-eden': '82pU8g2jQDyDfuH5nmCgFANS4vKTv6tPXe4WBDHRRyWh',
  'star-atlas': '2bnZ1edbvK3CK3LTNZ5jH9anvXYCmzPR4W2HQ6Ngsv5K',
  'star-atlas-dao': '9xyCzsHi1wUWva7t5Z8eAvZDRmUCVhRrbaFfm3VbU4Mf',
  parcl: '7AhWSjMiXtxgZ6tB39V65sF3Rguv6arkbLWyk2v9MxRV',
  'access-protocol': 'DQbUWSZoLpuHmdyqnJzpctPBkoKdJhMZdE1cJoWk2pnt',
  audius: '4EbdAfaShVDNeHm6GbXZX3xsKccRHdTbR5962Bvya8xt'
};

/** Both public catalogs derive eligibility from the same historical source. */
export function replayInstrument(candidate: CandidateInstrument): ReplayInstrument {
  const { id, symbol, name, network, mint, unitBasis } = candidate;
  const info = { id, name, symbol };
  const days = replayDays.options;
  if (candidate.classification === 'tokenized-equity-exposure') return {
    ...info, eligible: false, reason: 'UNIT_HISTORY_UNVERIFIED',
    explanation: `${symbol} is tokenized exposure, not shares. We can’t yet match past raw token prices to the dated balance adjustments for splits, dividends and rebases.`
  };
  if (candidate.sourcePattern === 'coin-reference' && historicalSampleId.safeParse(id).success && mint === null && unitBasis !== 'raw-token') {
    return { ...info, eligible: true, days, source: {
      kind: 'coin-sample', sourceId: 'coingecko:coin-market-chart:daily', network, mint: null, pool: null, unitBasis
    } };
  }
  const pool = replayPools[id];
  if (pool && candidate.sourcePattern === 'solana-token' && candidate.classification === 'solana-protocol-token'
    && mint && network === 'solana' && unitBasis === 'raw-token') return {
    ...info, eligible: true, days, source: {
      kind: 'pool-close', sourceId: `geckoterminal:solana:${pool}:usd-daily-close`, network, mint, pool, unitBasis,
      quoteMint: rayReplaySource.quoteMint, quoteSymbol: rayReplaySource.quoteSymbol
    }
  };
  return { ...info, eligible: false, reason: 'SOURCE_UNAVAILABLE', explanation: 'No compatible historical source is registered.' };
}
