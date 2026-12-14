import { z } from 'zod';

export const instrumentId = z.enum(['tesla-xstock', 'nvidia-xstock', 'apple-xstock', 'bitcoin', 'ethereum', 'solana', 'jupiter-exchange-solana', 'raydium']);
export type InstrumentId = z.infer<typeof instrumentId>;
export const attribution = { label: 'Data provided by CoinGecko', url: 'https://www.coingecko.com/en/api' } as const;
const credit = z.strictObject({ label: z.literal(attribution.label), url: z.literal(attribution.url) });
const version = z.literal('1');
const instant = z.iso.datetime({ precision: 3 });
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
