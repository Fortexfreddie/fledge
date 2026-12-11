import { attribution } from '@fledge/contracts';

const pool = '6UmmUiYoBjSrhakAobJw8BvkmJtDVxaeBtbt7rxWo1mg';
const poolHistoryPath = `/networks/solana/pools/${pool}/ohlcv/day?aggregate=1&before_timestamp=1796947199&limit=10&currency=usd&token=base&include_empty_intervals=false`;
export const rayReplayProPath = `/onchain${poolHistoryPath}`;

export const rayReplaySource = Object.freeze({
  mode: 'historical-replay',
  provider: 'GeckoTerminal by CoinGecko',
  attribution: Object.freeze({ ...attribution }),
  network: 'solana',
  instrumentId: 'raydium',
  symbol: 'RAY',
  mint: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
  pool,
  quoteSymbol: 'USDC',
  quoteMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  currency: 'USD',
  priceBasis: 'USD per RAY at the completed UTC daily close',
  retrievedOn: '2026-12-11',
  evidenceUrl: `https://api.geckoterminal.com/api/v2${poolHistoryPath}`,
});

export const rayReplayDates = Object.freeze(['2026-12-05', '2026-12-06'] as const);
export type RayReplayDate = typeof rayReplayDates[number];
export interface RayReplayCandle {
  readonly date: RayReplayDate;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly openUsd: string;
  readonly highUsd: string;
  readonly lowUsd: string;
  readonly closeUsd: string;
  readonly volumeUsd: string;
}

// The provider timestamps each candle at the start of its UTC day. The
// period end is exclusive and does not identify the last trade's exact time.
// Decimal strings retain the original OHLCV response's numeric precision.
export const rayReplayCandles = Object.freeze([
  Object.freeze({
    date: rayReplayDates[0],
    periodStart: '2026-12-05T00:00:00.000Z',
    periodEnd: '2026-12-06T00:00:00.000Z',
    openUsd: '1.0709567040277974',
    highUsd: '1.1036815862285905',
    lowUsd: '0.9874555771190112',
    closeUsd: '1.0613382999564187',
    volumeUsd: '1898184.1714146596',
  }),
  Object.freeze({
    date: rayReplayDates[1],
    periodStart: '2026-12-06T00:00:00.000Z',
    periodEnd: '2026-12-07T00:00:00.000Z',
    openUsd: '1.0613382999564187',
    highUsd: '1.3068104784745893',
    lowUsd: '1.052582419465353',
    closeUsd: '1.2370624567093125',
    volumeUsd: '1413557.2172015798',
  }),
] as const);

/** Both the paper order and the portfolio mark use the selected day's close. */
export function getRayReplayQuote(date: RayReplayDate) {
  const candle = rayReplayCandles.find((entry) => entry.date === date);
  if (!candle) throw new RangeError('No RAY replay candle exists for that UTC date.');
  return {
    instrumentId: rayReplaySource.instrumentId,
    date: candle.date,
    periodStart: candle.periodStart,
    periodEnd: candle.periodEnd,
    priceUsd: candle.closeUsd,
    source: rayReplaySource,
  };
}
