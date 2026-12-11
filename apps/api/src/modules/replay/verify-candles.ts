import Decimal from 'decimal.js';
import { z } from 'zod';
import { decimalString, positiveDecimal } from '@fledge/contracts';
import { rayReplayCandles, rayReplaySource, type RayReplayCandle } from './ray-market';

const token = z.object({ address: z.string(), symbol: z.string(), coingecko_coin_id: z.string() });
// Provider numbers arrive as original JSON lexemes. Normalize equivalent
// exponent/trailing-zero forms before comparing every archived decimal exactly.
const decimal = z.string().max(96).regex(/^(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d{1,2})?$/)
  .transform((value) => new Decimal(value).toFixed()).pipe(decimalString);
const price = decimal.pipe(positiveDecimal);
const candle = z.tuple([z.string().regex(/^\d{1,11}$/), price, price, price, price, decimal]);
const poolHistory = z.object({
  meta: z.object({ base: token, quote: token }),
  data: z.object({ attributes: z.object({ ohlcv_list: z.array(candle).max(10) }) }),
});
const fields = ['openUsd', 'highUsd', 'lowUsd', 'closeUsd', 'volumeUsd'] as const;

export class ReplayVerificationError extends Error {}

export function verifyReplayCandles(data: unknown): RayReplayCandle[] {
  const parsed = poolHistory.safeParse(data);
  if (!parsed.success) throw new ReplayVerificationError('The endpoint returned an invalid pool history response.');
  const { base, quote } = parsed.data.meta;
  if (base.address !== rayReplaySource.mint || base.symbol !== 'RAY' || base.coingecko_coin_id !== 'raydium'
    || quote.address !== rayReplaySource.quoteMint || quote.symbol !== 'USDC' || quote.coingecko_coin_id !== 'usd-coin') {
    throw new ReplayVerificationError('The returned base or quote token does not match the recorded RAY/USDC pair.');
  }
  const rows = parsed.data.data.attributes.ohlcv_list;
  return rayReplayCandles.map((recorded) => {
    const start = String(Date.parse(recorded.periodStart) / 1000);
    const matches = rows.filter((row) => row[0] === start);
    if (matches.length !== 1 || !matches[0]) {
      throw new ReplayVerificationError(`Expected one candle for ${recorded.date}, received ${matches.length}.`);
    }
    const [epoch, openUsd, highUsd, lowUsd, closeUsd, volumeUsd] = matches[0];
    const periodStart = Number(epoch) * 1000; // Matched UTC bucket, never a trade timestamp.
    const observed = {
      date: recorded.date, periodStart: new Date(periodStart).toISOString(),
      periodEnd: new Date(periodStart + 86400000).toISOString(), openUsd, highUsd, lowUsd, closeUsd, volumeUsd,
    };
    for (const field of fields) {
      if (observed[field] !== recorded[field]) {
        throw new ReplayVerificationError(`The provider ${field} differs from the archived record for ${recorded.date}.`);
      }
    }
    return observed;
  });
}
