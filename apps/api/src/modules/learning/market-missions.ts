import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { attribution, comparisonLessonSchema, dailyObservationSchema, type ReplayHistory } from '@fledge/contracts';
import Decimal from 'decimal.js';
import { ApiError } from '../../platform/errors';
import { BoundedCache } from '../market/cache';
import { evaluateReplay, LabService, recordedPair, replayPolicyVersion } from '../replay/lab.service';
import { rayReplayCandles } from '../replay/ray-market';
import { Clock } from '../trading/runtime';
import { movementActivity } from '@fledge/simulation-core';

// Authored reference observations, independently matched to both Lab responses.
// The IDs bind source, mints, interval, decimal string, instrument and policy.
const pairs = [
  recordedPair('raydium', '2026-12-14T15:46:25.599Z', [rayReplayCandles[0].closeUsd, rayReplayCandles[1].closeUsd],
    ['c9132b61-e7b3-8cb9-8a4f-b592de227906', 'd143923c-2a31-8dcf-b1bb-f1c3be25d4ff']),
  recordedPair('jupiter-exchange-solana', '2026-12-14T15:46:26.220Z', ['0.19327756942841698', '0.211970306406685'],
    ['b1604735-9680-8fb6-b7d2-136480edcd64', 'e097ec38-dcf2-86a7-939a-3f11f9ceece4'])
];
const terms = { startingCashUsd: '100', openingBuyUsd: '20', limitPercent: '25' };
export const proposedUsd = '3';
export function recordedMovement() {
  const pair = pairs[0]!, { instrument, opening, comparison, retrievedAt } = pair;
  const examples = ['10', '20', '50', '80'].map(spent => {
    const { initial, before } = evaluateReplay(pair, opening, comparison, { ...terms, openingBuyUsd: spent, limitPercent: '100' });
    return { initial, alternative: { spent, value: before.holdingValueUsd, cash: before.cashUsd, total: before.portfolioValueUsd } };
  });
  const example = examples[1]!;
  return movementActivity({ kind: 'recorded', policy: replayPolicyVersion, references: [opening.id, comparison.id], facts: [],
    detail: ['Daily UTC closes for December 5 and 6, 2026. Points show interval ends, not individual trade times.'],
    movement: { symbol: instrument.symbol, identity: `${instrument.source.sourceId} · Solana · USD per raw token · mint ${instrument.source.mint} · pool ${instrument.source.pool}`,
      points: [{ at: opening.periodEnd!, price: opening.priceUsd, retrievedAt }, { at: comparison.periodEnd!, price: comparison.priceUsd, retrievedAt }],
      alternatives: examples.map(e => e.alternative) } }, example.initial.cashUsd, example.initial.holdingValueUsd, example.alternative.value);
}
export function comparePools(amountUsd?: string) {
  const examples = pairs.map(pair => {
    const { initial, before, purchase, maxAllowedBuyUsd } = evaluateReplay(pair, pair.opening, pair.comparison, { ...terms, amountUsd });
    return { ...pair, initial, before, decision: purchase ? { maxAllowedBuyUsd, purchase } : null };
  });
  return comparisonLessonSchema.parse({ version: 'two-pools-v1', policy: replayPolicyVersion, ...terms, amountUsd, proposedUsd, examples, attribution });
}

const day = 86400000;
const D = Decimal.clone({ precision: 180 });
const unavailable = () => new ApiError(503, 'MISSION_UNAVAILABLE', 'Two matching completed days are unavailable. Try the recorded challenge.');
export function dailyPair(now: number, histories: ReplayHistory[]) {
  const midnight = Math.floor(now / day) * day;
  const date = (offset: number) => new Date(midnight - offset * day).toISOString().slice(0, 10);
  // Both closes must cover the *same* two days. Never select on magnitude or direction.
  const examples = histories.map(({ instrument, retrievedAt, observations }) => {
    const opening = observations.find(o => o.date === date(2));
    const comparison = observations.find(o => o.date === date(1));
    if (instrument.source.kind !== 'pool-close' || !opening?.completed || !comparison?.completed || opening.periodEnd !== comparison.at
      || comparison.periodEnd !== new Date(midnight).toISOString()) throw unavailable();
    return { instrument, retrievedAt, opening, comparison };
  });
  if (examples.length !== 2 || examples[0]!.instrument.id === examples[1]!.instrument.id) throw unavailable();
  const moves = examples.map(e => new D(e.comparison.priceUsd).minus(e.opening.priceUsd).times(100).div(e.opening.priceUsd));
  const a = moves[0]!, b = moves[1]!;
  const cmp = a.abs().cmp(b.abs());
  const choices = [...examples.map(e => ({ id: randomUUID(), text: e.instrument.symbol })), { id: randomUUID(), text: 'Both moved the same percentage' }];
  const correct = choices[cmp > 0 ? 0 : cmp < 0 ? 1 : 2]!.id;
  const question = dailyObservationSchema.parse({ date: date(0), ticket: randomUUID(), attribution, examples,
    prompt: 'Which price moved further as a percentage of its starting price, up or down?', choices });
  const explanation = examples.map((e, i) => {
    const move = moves[i]!;
    return `${e.instrument.symbol} ${move.isZero() ? 'was unchanged' : `${move.gt(0) ? 'rose' : 'fell'} by ${move.abs().toSignificantDigits(6).toFixed()}%`}`;
  }).join('; ');
  return { question, correct, explanation: `${explanation} (rounded). Divide the price difference by the starting price and multiply by 100. Compare sizes, ignoring the signs. Two closes cannot tell us what happened in between or what comes next.` };
}

@Injectable()
export class MarketMissions {
  private readonly daily = new BoundedCache(2, day, () => this.clock.now().getTime());
  private readonly issued = new Map<string, { item: ReturnType<typeof dailyPair>; expires: number }>();
  private retryAt = 0;
  constructor(private readonly lab: LabService, private readonly clock: Clock) {}
  async open() {
    const now = this.clock.now().getTime();
    if (now < this.retryAt) throw unavailable();
    return this.daily.get(new Date(now).toISOString().slice(0, 10), async () => {
      try {
        const item = dailyPair(now, await Promise.all([this.lab.history('raydium', '7'), this.lab.history('jupiter-exchange-solana', '7')]));
        for (const [key, entry] of this.issued) if (now >= entry.expires) this.issued.delete(key);
        this.issued.set(item.question.ticket, { item, expires: now + day });
        return item.question;
      } catch {
        this.retryAt = now + 60000;
        throw unavailable();
      }
    });
  }
  grade(ticket: string, choice: string) {
    const entry = this.issued.get(ticket);
    if (!entry || this.clock.now().getTime() >= entry.expires) throw new ApiError(409, 'MISSION_EXPIRED', 'Open a fresh question.');
    const { item } = entry;
    if (!item.question.choices.some(c => c.id === choice)) throw new ApiError(400, 'LEARNING_CHOICE_INVALID', 'Choose a listed answer.');
    const correct = choice === item.correct;
    return { correct, feedback: correct ? item.explanation : `Compare the size of each change relative to its own start. ${item.explanation}`, xpAwarded: 0, persistent: false };
  }
}
