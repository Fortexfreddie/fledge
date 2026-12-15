import { z } from 'zod';

export const instrumentId = z.enum([
  'tesla-xstock', 'nvidia-xstock', 'apple-xstock', 'bitcoin', 'ethereum', 'solana', 'jupiter-exchange-solana', 'raydium',
  'jito-governance-token', 'orca', 'kamino', 'pyth-network', 'render-token', 'helium', 'wormhole', 'grass', 'io',
  'meteora', 'pump-fun', 'debridge', 'metaplex', 'nosana', 'tensor', 'marinade', 'magic-eden',
  'star-atlas', 'star-atlas-dao', 'parcl', 'access-protocol', 'audius', 'chainlink', 'dogecoin', 'amazon-xstock'
]);
export type InstrumentId = z.infer<typeof instrumentId>;
/** Public identities used in the registry, saved receipts and portfolio lessons. */
export const marketIdentity: Readonly<Record<InstrumentId, readonly [name: string, symbol: string, solanaMint?: string]>> = {
  'tesla-xstock': ['Tesla xStock', 'TSLAX', 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB'],
  'nvidia-xstock': ['NVIDIA xStock', 'NVDAX', 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh'],
  'apple-xstock': ['Apple xStock', 'AAPLX', 'XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp'],
  bitcoin: ['Bitcoin', 'BTC'],
  ethereum: ['Ethereum', 'ETH'],
  solana: ['Solana', 'SOL'],
  'jupiter-exchange-solana': ['Jupiter', 'JUP', 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'],
  raydium: ['Raydium', 'RAY', '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R'],
  'jito-governance-token': ['Jito', 'JTO', 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL'],
  orca: ['Orca', 'ORCA', 'orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE'],
  kamino: ['Kamino', 'KMNO', 'KMNo3nJsBXfcpJTVhZcXLW7RmTwTt4GVFE7suUBo9sS'],
  'pyth-network': ['Pyth Network', 'PYTH', 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3'],
  'render-token': ['Render', 'RENDER', 'rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof'],
  helium: ['Helium', 'HNT', 'hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux'],
  wormhole: ['Wormhole', 'W', '85VBFQZC9TZkfaptBWjvUw7YbZjy52A6mjtPGjstQAmQ'],
  grass: ['Grass', 'GRASS', 'Grass7B4RdKfBCjTKgSqnXkqjwiGvQyFbuSCUJr3XXjs'],
  io: ['io.net', 'IO', 'BZLbGTNCSFfoth2GYDtwr7e4imWzpR5jqcUuGEwr646K'],
  meteora: ['Meteora', 'MET', 'METvsvVRapdj9cFLzq4Tr43xK4tAjQfwX76z3n6mWQL'],
  'pump-fun': ['Pump.fun', 'PUMP', 'pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn'],
  debridge: ['deBridge', 'DBR', 'DBRiDgJAMsM95moTzJs7M9LnkGErpbv9v6CUR1DXnUu5'],
  metaplex: ['Metaplex', 'MPLX', 'METAewgxyPbgwsseH8T16a39CQ5VyVxZi9zXiDPY18m'],
  nosana: ['Nosana', 'NOS', 'nosXBVoaCTtYdLvKY6Csb4AC8JCdQKKAaWYtx2ZMoo7'],
  tensor: ['Tensor', 'TNSR', 'TNSRxcUxoT9xBG3de7PiJyTDYu7kskLqcpddxnEJAS6'],
  marinade: ['Marinade', 'MNDE', 'MNDEFzGvMt87ueuHvVU9VcTqsAP5b3fTGPsHuuPA5ey'],
  'magic-eden': ['Magic Eden', 'ME', 'MEFNBXixkEbait3xn9bkm8WsJzXtVsaJEn4c8Sam21u'],
  'star-atlas': ['Star Atlas', 'ATLAS', 'ATLASXmbPQxBUYbxPsV97usA3fPQYEqzQBUHgiFCUsXx'],
  'star-atlas-dao': ['Star Atlas DAO', 'POLIS', 'poLisWXnNRwC6oBu1vHiuKQzFjGL4XDSu4g9qjz9qVk'],
  parcl: ['Parcl', 'PRCL', '4LLbsb5ReP3yEtYzmXewyGjcir5uXtKFURtaEUVC2AHs'],
  'access-protocol': ['Access Protocol', 'ACS', '5MAYDfq5yxtudAhtfyuMBuHZjgAbaS9tbEyEQYAhDS5y'],
  audius: ['Audius', 'AUDIO', '9LzCMqDgTKYz9Drzqnpgee3SGa89up3a247ypMj2xrqM'],
  chainlink: ['Chainlink', 'LINK'],
  dogecoin: ['Dogecoin', 'DOGE'],
  'amazon-xstock': ['Amazon xStock', 'AMZNX', 'Xs3eBt7uRfJX8QUs4suhyU8p2M6DoUDrJyWBa8LLZsg']
};
export const marketCount = instrumentId.options.length;
// Only these coin-wide markets can produce instantaneous daily samples.
export const historicalSampleId = instrumentId.extract(['bitcoin', 'ethereum', 'solana', 'chainlink', 'dogecoin']);
export const marketBatchSize = 4;
const distinctIds = (max: number) => z.array(instrumentId).min(1).max(max).refine(ids => new Set(ids).size === ids.length);
export const marketBatchQuery = z.strictObject({
  field: z.enum(['price', 'history']),
  ids: z.string().max(256).transform(raw => raw.split(',')).pipe(distinctIds(marketBatchSize))
});
export type MarketBatch = z.infer<typeof marketBatchQuery>;
export const practiceQuotesQuery = z.strictObject({ ids: z.string().max(1024).transform(raw => raw.split(',')).pipe(distinctIds(marketCount)) });
export const attribution = { label: 'Data provided by CoinGecko', url: 'https://www.coingecko.com/en/api' } as const;
const credit = z.strictObject({ label: z.literal(attribution.label), url: z.literal(attribution.url) });
const version = z.literal('1');
const instant = z.iso.datetime({ precision: 3 });
// Standard market history is read-only. Its lookbacks and observations are
// deliberately independent of the Replay Lab's completed-day contract.
export const historyDays = z.enum(['1', '7', '30', '90', '365']);
export type HistoryDays = z.infer<typeof historyDays>;
export const historyRange = z.enum(['15m', '30m', '1h', '4h', '12h', '1', '7', '30', '90', '365']);
export type HistoryRange = z.infer<typeof historyRange>;
export const marketHistoryQuery = z.strictObject({ range: historyRange.optional(), type: z.literal('ohlc').optional() });
export const historyPeriods = {
  'coin-reference': {
    line: ['1h', '4h', '12h', '1', '7', '30', '90', '365'],
    candles: ['4h', '12h', '1', '7', '30', '90', '365']
  },
  'solana-token': {
    line: ['15m', '30m', '1h', '4h', '12h', '1', '7', '30', '90'],
    candles: ['15m', '30m', '1h', '4h', '12h', '1', '7', '30', '90']
  }
} as const;
export interface HistoryPlan {
  range: HistoryRange;
  durationSeconds: number;
  intervalSeconds: number;
  limit: number;
  sourceDays: HistoryDays;
  sourceLimit: number;
  sourceIntervalSeconds: number;
  sourceFrame: 'minute' | 'hour' | 'day' | null;
  sourceAggregate: number | null;
  basis: 'sample' | 'candle-start' | 'candle-end';
  sourceKey: string;
}
const rangeSeconds: Record<HistoryRange, number> = {
  '15m': 900, '30m': 1800, '1h': 3600, '4h': 14400, '12h': 43200,
  '1': 86400, '7': 604800, '30': 2592000, '90': 7776000, '365': 31536000
};
function historyPlanResult(range: HistoryRange, durationSeconds: number, intervalSeconds: number, limit: number,
  sourceDays: HistoryDays, sourceLimit: number, sourceIntervalSeconds: number,
  basis: HistoryPlan['basis'], sourceFrame: HistoryPlan['sourceFrame'] = null, sourceAggregate: number | null = null): HistoryPlan {
  return { range, durationSeconds, intervalSeconds, limit, sourceDays, sourceLimit, sourceIntervalSeconds, basis, sourceFrame, sourceAggregate,
    sourceKey: `${basis}:${sourceDays}:${sourceIntervalSeconds}:${sourceLimit}:${sourceFrame ?? 'coin'}:${sourceAggregate ?? ''}` };
}
export function historyPlan(kind: keyof typeof historyPeriods, range?: HistoryRange, ohlc = false): HistoryPlan | null {
  const selected = range ?? (kind === 'solana-token' ? '30' : '7');
  const duration = rangeSeconds[selected];
  if (kind === 'solana-token') {
    if (selected === '365') return null;
    const [interval, frame, aggregate, limit, sourceLimit, sourceDays] = selected === '15m' || selected === '30m' || selected === '1h'
      ? [60, 'minute', 1, duration / 60, 60, '1'] as const
      : selected === '4h' ? [300, 'minute', 5, 48, 48, '1'] as const
        : selected === '12h' ? [900, 'minute', 15, 48, 48, '1'] as const
          : selected === '1' ? [3600, 'hour', 1, 24, 24, '1'] as const
            : selected === '7' ? [14400, 'hour', 4, 42, 42, '7'] as const
              : [86400, 'day', 1, Number(selected), 90, '90'] as const;
    return historyPlanResult(selected, duration, interval, limit, sourceDays, sourceLimit, interval, 'candle-start', frame, aggregate);
  }
  const subday = duration < 86400;
  if (ohlc) {
    const interval = subday || selected === '1' ? 1800 : selected === '90' ? 86400 : selected === '365' ? 345600 : 14400;
    const sourceDays: HistoryDays = subday ? '1' : selected as HistoryDays;
    return historyPlanResult(selected, duration, interval, Math.ceil(duration / interval) + 2, sourceDays, 200, interval, 'candle-end');
  }
  const interval = subday ? 300 : selected === '1' ? 300 : Number(selected) <= 30 ? 3600 : 86400;
  const sourceDays: HistoryDays = subday ? '1' : selected as HistoryDays;
  return historyPlanResult(selected, duration, interval, 1000, sourceDays, 1000, interval, 'sample');
}
export const historyWindow = z.strictObject({
  range: historyRange, requestedFrom: instant, requestedTo: instant,
  basis: z.enum(['sample', 'candle-start', 'candle-end']), intervalSeconds: z.number().int().positive().max(345600)
});
export type HistoryWindow = z.infer<typeof historyWindow>;
export interface MarketHistoryPoint {
  at: string; price: string; open?: string; high?: string; low?: string; volume?: string;
}
export const chartTask = z.enum(['peak', 'low', 'decline', 'candle', 'volume', 'gap', 'period', 'reveal']);
export type ChartTask = z.infer<typeof chartTask>;
// Save the concept only, never a provider window or an answer.
export const chartConcepts: Record<ChartTask, string> = {
  peak: 'A high depends on the displayed window. A line compares samples or closes; a candle high can be higher than its close.',
  low: 'A low is the smallest observed value in this view. A candle low can be below its closing price.',
  decline: 'A decline needs a lower later price. Percentage change is the difference divided by the earlier price, times 100.',
  candle: 'A candle’s body joins the opening and closing prices. Its tips show the highest and lowest prices during the interval.',
  volume: 'USD volume measures value traded in a particular interval. It is not liquidity, unique traders or a price prediction.',
  gap: 'A missing reading is unknown. It cannot establish a zero price or an unchanged price.',
  period: 'The range sets how far back to look. Resolution describes how often prices are sampled or how long each candle lasts.',
  reveal: 'Earlier prices cannot guarantee the next observation. A correct guess does not establish investing skill.'
};
export const chartLessonSchema = z.strictObject({ ticket: z.uuid(), count: z.number().int().min(1).max(1000),
  tasks: z.array(z.strictObject({ id: chartTask, title: z.string(), prompt: z.string(), hint: z.string(),
    options: z.array(z.string()).max(4), picks: z.number().int().min(0).max(2) })).min(1).max(8) });
export type ChartLesson = z.infer<typeof chartLessonSchema>;
const chartIndex = z.string().regex(/^(0|[1-9]\d{0,2})$/);
export const chartCheckSchema = z.strictObject({ ticket: z.uuid(), task: chartTask, first: chartIndex.optional(), second: chartIndex.optional(), choice: chartIndex.optional() });
export type ChartCheck = z.infer<typeof chartCheckSchema>;
export const chartFeedbackSchema = z.strictObject({ correct: z.boolean(), feedback: z.string(), highlights: z.array(z.number().int().min(0).max(999)).max(2), xpAwarded: z.literal(0) });
export type ChartFeedback = z.infer<typeof chartFeedbackSchema>;
const date = z.iso.date();
const address = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
const price = z.string().regex(/^(0|[1-9]\d{0,8})(\.\d{1,64})?$/).refine(v => /[1-9]/.test(v));
const value = z.string().max(260).regex(/^(0|[1-9]\d*)(\.\d+)?$/);
const change = z.string().max(260).regex(/^-?(0|[1-9]\d*)(\.\d+)?$/);
const cents = z.string().regex(/^(0|[1-9]\d{0,6})\.\d{2}$/);
export const replayAmount = z.string().regex(/^(?:1000000(?:\.0{1,2})?|(?:0|[1-9]\d{0,5})(?:\.\d{1,2})?)$/).refine(v => /[1-9]/.test(v));
export const replayLimit = z.string().regex(/^(?:[1-9]\d?|100)$/);
export const replayDays = z.enum(['7', '30', '90']);
export type ReplayDays = z.infer<typeof replayDays>;
const identity = { id: instrumentId, name: z.string().min(1).max(80), symbol: z.string().min(1).max(12) };
const source = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('coin-sample'), sourceId: z.literal('coingecko:coin-market-chart:daily'),
    network: z.literal('solana').nullable(), mint: z.null(), pool: z.null(), unitBasis: z.enum(['coin', 'native-SOL']) }),
  z.strictObject({ kind: z.literal('pool-close'), sourceId: z.string().min(1).max(100), network: z.literal('solana'),
    mint: address, pool: address, quoteMint: address, quoteSymbol: z.literal('USDC'), unitBasis: z.literal('raw-token') })
]);
export type ReplaySource = z.infer<typeof source>;
const supported = z.strictObject({ ...identity, eligible: z.literal(true), source, days: z.array(replayDays).min(1).max(3) });
const instrument = z.discriminatedUnion('eligible', [supported, z.strictObject({ ...identity, eligible: z.literal(false),
  reason: z.enum(['UNIT_HISTORY_UNVERIFIED', 'SOURCE_UNAVAILABLE']), explanation: z.string().min(1).max(300) })]);
export type ReplayInstrument = z.infer<typeof instrument>;
export const replayCatalogSchema = z.strictObject({ contractVersion: version, instruments: z.array(instrument).max(instrumentId.options.length), attribution: credit })
  .refine(c => new Set(c.instruments.map(i => i.id)).size === c.instruments.length);
export type ReplayCatalog = z.infer<typeof replayCatalogSchema>;
export const replayObservationSchema = z.strictObject({
  id: z.uuid(), date, priceUsd: price, at: instant, periodEnd: instant.nullable(), completed: z.literal(true).nullable()
});
export type ReplayObservation = z.infer<typeof replayObservationSchema>;
export const replayHistorySchema = z.strictObject({
  contractVersion: version, instrument: supported, resolution: z.literal('daily'), currency: z.literal('USD'),
  retrievedAt: instant, attribution: credit, observations: z.array(replayObservationSchema).max(90),
  coverage: z.strictObject({ days: replayDays, requestedFrom: date, requestedTo: date, from: date.nullable(), to: date.nullable(),
    missing: z.array(date).max(90), status: z.enum(['complete', 'partial', 'insufficient']) })
}).refine(({ instrument, observations, coverage: c, retrievedAt }) => {
  const pool = instrument.source.kind === 'pool-close';
  const start = Date.parse(c.requestedFrom);
  const days = Number(c.days);
  const dates = new Set(observations.map(o => o.date));
  const missing = Array.from({ length: days }, (_, i) => new Date(start + i * 86400000).toISOString().slice(0, 10)).filter(d => !dates.has(d));
  return Date.parse(c.requestedTo) === start + (days - 1) * 86400000 && missing.join() === c.missing.join()
    && (observations[0]?.date ?? null) === c.from && (observations.at(-1)?.date ?? null) === c.to
    && c.status === (observations.length < 2 ? 'insufficient' : missing.length ? 'partial' : 'complete')
    && new Set(observations.map(o => o.id)).size === observations.length
    && observations.every((o, i) => o.date >= c.requestedFrom && o.date <= c.requestedTo && (!i || o.date > observations[i - 1]!.date)
      && o.at === `${o.date}T00:00:00.000Z` && Date.parse(o.periodEnd ?? o.at) <= Date.parse(retrievedAt)
      && (pool ? o.completed && o.periodEnd && Date.parse(o.periodEnd) === Date.parse(o.at) + 86400000 : o.completed === null && o.periodEnd === null));
});
export type ReplayHistory = z.infer<typeof replayHistorySchema>;

function centDigits(amount: string) {
  const [whole = '', fraction = ''] = amount.split('.');
  return whole.padStart(7, '0') + fraction.padEnd(2, '0');
}
export const replayScenarioSchema = z.strictObject({
  contractVersion: version, instrumentId, days: replayDays, openingId: z.uuid(), comparisonId: z.uuid(),
  startingCashUsd: replayAmount, openingBuyUsd: replayAmount, limitPercent: replayLimit, amountUsd: replayAmount.optional()
}).refine(s => s.openingId !== s.comparisonId && centDigits(s.openingBuyUsd) <= centDigits(s.startingCashUsd));
export type ReplayScenario = z.infer<typeof replayScenarioSchema>;
const portfolio = z.strictObject({ cashUsd: value, holdingValueUsd: value, portfolioValueUsd: value, allocationPercent: value, units: value });
export type ReplayValuation = z.infer<typeof portfolio>;
const affordable = { after: portfolio, unitsBought: value, roundingResidualUsd: value };
const decision = z.discriminatedUnion('reason', [
  z.strictObject({ allowed: z.literal(true), reason: z.null(), ...affordable }),
  z.strictObject({ allowed: z.literal(false), reason: z.literal('MAX_ALLOCATION'), ...affordable }),
  z.strictObject({ allowed: z.literal(false), reason: z.literal('INSUFFICIENT_CASH'), after: z.null(), unitsBought: z.null(), roundingResidualUsd: z.null() })
]);
export type ReplayDecision = z.infer<typeof decision>;
export const replayResultSchema = z.strictObject({
  scenario: replayScenarioSchema, opening: replayObservationSchema, comparison: replayObservationSchema,
  initial: portfolio, before: portfolio, openingResidualUsd: value, priceChangePercent: change, portfolioChangeUsd: change,
  alreadyOverLimit: z.boolean(), availableAllocationPercent: value, maxAllowedBuyUsd: cents, purchase: decision.nullable(),
  unitScale: z.literal(12), modeledFeesAndSlippage: z.literal(false), attribution: credit
});
export type ReplayResult = z.infer<typeof replayResultSchema>;

const evidence = z.strictObject({ instrument: supported, retrievedAt: instant, opening: replayObservationSchema, comparison: replayObservationSchema });
const example = evidence.extend({ before: portfolio, initial: portfolio,
  decision: z.strictObject({ maxAllowedBuyUsd: cents, purchase: decision }).nullable() });
export const comparisonLessonSchema = z.strictObject({
  version: z.literal('two-pools-v1'), startingCashUsd: replayAmount, openingBuyUsd: replayAmount,
  limitPercent: replayLimit, proposedUsd: replayAmount, amountUsd: replayAmount.optional(),
  policy: z.string(), examples: z.tuple([example, example]), attribution: credit
});
export type ComparisonLesson = z.infer<typeof comparisonLessonSchema>;
export const dailyObservationSchema = z.strictObject({ date, ticket: z.uuid(), attribution: credit,
  examples: z.array(evidence).length(2), prompt: z.string(), choices: z.array(z.strictObject({ id: z.string(), text: z.string() })).length(3)
});
export type DailyObservation = z.infer<typeof dailyObservationSchema>;

// Public, read-only projection of the original archived lesson. It has no
// presenter/session fields, and is independent of the rolling Lab windows.
const recorded = z.object({
  instrumentId: z.literal('raydium'), symbol: z.literal('RAY'), network: z.literal('solana'), quoteSymbol: z.literal('USDC'),
  currency: z.literal('USD'), provider: z.literal('GeckoTerminal by CoinGecko'), attribution: credit,
  mint: z.literal('4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R'), pool: z.literal('6UmmUiYoBjSrhakAobJw8BvkmJtDVxaeBtbt7rxWo1mg'),
  quoteMint: z.literal('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'), retrievedOn: date,
  evidenceUrl: z.string().startsWith('https://api.geckoterminal.com/api/v2/networks/solana/pools/6UmmUiYoBjSrhakAobJw8BvkmJtDVxaeBtbt7rxWo1mg/ohlcv/day?')
});
const recordedClose = z.object({ date, periodStart: instant, periodEnd: instant, closeUsd: price, portfolio });
export const recordedLessonSchema = z.object({
  lessonId: z.literal('ray-concentration-2026-12-v1'), decisionDate: z.literal('2026-12-06'), source: recorded,
  terms: z.strictObject({ startingCashUsd: replayAmount, openingBuyUsd: replayAmount, limitPercent: replayLimit }),
  suggestedBuyUsd: replayAmount, modeledFeesAndSlippage: z.literal(false),
  marketData: z.discriminatedUnion('delivery', [
    z.strictObject({ delivery: z.literal('coingecko-pro'), verification: z.literal('matched'), checkedAt: instant }),
    z.strictObject({ delivery: z.literal('recorded'), verification: z.enum(['unavailable', 'source-mismatch', 'not-configured']), checkedAt: instant.nullable() })
  ]),
  observations: z.tuple([recordedClose, recordedClose])
}).refine(lesson => lesson.observations.every((o, i) => o.date === (i ? lesson.decisionDate : '2026-12-05')
  && o.periodStart === `${o.date}T00:00:00.000Z` && Date.parse(o.periodEnd) - Date.parse(o.periodStart) === 86400000));
export type RecordedLesson = z.infer<typeof recordedLessonSchema>;
export const recordedPreviewSchema = z.object({
  source: recorded, date, periodEnd: instant, priceUsd: price, amountUsd: cents, limitPercent: replayLimit,
  before: portfolio, maxAllowedBuyUsd: cents, after: portfolio.nullable(), unitsBought: value.nullable(),
  roundingResidualUsd: value.nullable(), allowed: z.boolean(), reason: z.enum(['MAX_ALLOCATION', 'INSUFFICIENT_CASH']).nullable()
}).refine(({ allowed, reason, after, unitsBought, roundingResidualUsd }) => allowed === (reason === null)
  && [after, unitsBought, roundingResidualUsd].every(field => (field === null) === (reason === 'INSUFFICIENT_CASH')));
