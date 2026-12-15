import { randomUUID } from 'node:crypto';
import type { InstrumentId, LearningAttemptView, SnapshotSet } from '@fledge/contracts';
import { noRules, practicePolicy, practiceSource } from '@fledge/simulation-core';
import { LearningService } from '../src/modules/learning/learning.service';
import { RoundsService } from '../src/modules/rounds/rounds.service';
import { TradingRuntime } from '../src/modules/trading/runtime';
import { TradingService } from '../src/modules/trading/trading.service';
import { FixtureClock, trade } from './support/fixtures';
import { isolatedPostgres, type IsolatedPostgres } from './support/postgres';

// Fictional market marks through the same practice-policy path as the browser.
class FictionalRuntime extends TradingRuntime {
  price: string | null = '5';
  requests = 0;
  override policy() { return practicePolicy; }
  override async fetchSnapshots(ids: InstrumentId[]) {
    this.requests++;
    const marks: SnapshotSet = {}, at = clock.now().toISOString();
    if (this.price) for (const instrumentId of ids) marks[instrumentId] = {
      ...practiceSource(instrumentId)!, instrumentId, currency: 'USD', decimalPrice: this.price,
      providerUpdatedAt: at, retrievedAt: at, snapshotId: randomUUID(), lastTradeAt: null,
      validationStatus: 'validated', freshnessStatus: 'eligible', policyVersion: practicePolicy.freshness.version
    };
    return marks;
  }
}
let pg: IsolatedPostgres, learning: LearningService, trading: TradingService, rounds: RoundsService;
let clock: FixtureClock, runtime: FictionalRuntime, owner: string, roundId: string;
const base = { contractVersion: '1' } as const;
beforeAll(async () => { pg = await isolatedPostgres(); });
afterAll(async () => { await pg?.close(); });
beforeEach(async () => {
  clock = new FixtureClock(); runtime = new FictionalRuntime();
  learning = new LearningService(pg.database, clock);
  trading = new TradingService(pg.database, runtime, clock); rounds = new RoundsService(pg.database, runtime, clock);
  owner = await pg.actor();
  roundId = (await trading.createRound(owner, { ...base, startingCash: '100', rules: { ...noRules, maxAllocationPercent: '50' } })).roundId;
});
async function fill(action: 'buy' | 'sell', amount: string, price: string) {
  clock.millis += 1000; runtime.price = price;
  const preview = await trading.createPreview(owner, roundId, trade(action, amount, 'solana'));
  if (preview.status !== 'ready') throw new Error('Fixture preview failed');
  await trading.confirm(owner, preview.preview.previewId, randomUUID());
}
async function check(price: string | null, expectedStateVersion: number) {
  clock.millis += 120000; runtime.price = price;
  await rounds.observe(owner, roundId, { ...base, expectedStateVersion }, randomUUID());
}
const start = (cardId: string, account = owner) => learning.start(account, { ...base, kind: 'practice', cardId }, randomUUID());
function answer(attempt: LearningAttemptView, match: RegExp) {
  const q = attempt.questions.find(q => q.id === attempt.nextQuestionId)!;
  const choice = q.choices.find(c => match.test(c.text))!;
  return learning.act(owner, attempt.attemptId, { ...base, type: 'answer', questionId: q.id, choiceId: choice.id, expectedVersion: attempt.version }, randomUUID());
}

test('two purchases and partial sale teach actual basis and separated results; private choices stay in the owner recap', async () => {
  await fill('buy', '10', '5'); await fill('buy', '20', '10'); await fill('sell', '8', '8'); await check('8', 3);
  const count = runtime.requests;
  const sale = await start('portfolio-sale'), avg = await start('portfolio-average-cost');
  expect(avg.questions[0]?.prompt).toContain('$7.50');
  expect(avg.cards[0]?.study?.facts.join(' ')).toContain('$22.50');
  expect(sale.cards[0]?.study?.facts.join(' ')).toMatch(/\$8.00.*\$7.50.*\$0.50/);
  expect(sale.cards[0]?.note).toContain('$1.50 unrealized');
  const recap = await learning.portfolio(owner);
  expect(recap.recap.trades).toHaveLength(3);
  expect(recap.recap.trades[1]?.reason).toBe('I want to learn how it works');
  expect(recap.recap.facts.join(' ')).toMatch(/\$78.00.*\$102.00/);
  expect(JSON.stringify([recap, avg, sale])).not.toContain('FICTIONAL private');
  expect(JSON.stringify([avg, sale])).not.toContain('I want to learn');
  expect(runtime.requests).toBe(count);
  const unrelated = await pg.actor();
  expect((await learning.portfolio(unrelated)).recap.trades).toEqual([]);
  await expect(start('portfolio-sale', unrelated)).rejects.toMatchObject({ code: 'STUDY_CHANGED' });
  await expect(learning.read(unrelated, sale.attemptId)).rejects.toMatchObject({ code: 'LEARNING_ATTEMPT_NOT_FOUND' });
});

test('incomplete marks stop new price teaching while an open activity stays pinned; hint, retry and completion are unscored', async () => {
  await fill('buy', '20', '5'); await check('5', 1); await check('5.5', 1);
  const attempt = await start('portfolio-movement');
  expect(attempt.cards[0]?.study?.movement?.points.map(p => p.price)).toEqual(['5', '5.5']);
  expect(JSON.stringify(attempt)).not.toContain('correctChoiceId');
  await check('4', 1); await check(null, 1);
  expect(await start('portfolio-movement')).toEqual(attempt);
  const recap = await learning.portfolio(owner);
  expect(recap.recap.facts.join(' ')).toContain('Missing prices are not zero');
  expect(recap.opportunities.map(o => o.id)).not.toContain('portfolio-cash');
  const bad = await answer(attempt, /12:02:/);
  expect(bad.correct).toBe(false);
  const hinted = await learning.act(owner, attempt.attemptId, { ...base, type: 'hint', expectedVersion: 1, questionId: attempt.nextQuestionId }, randomUUID());
  const one = await answer(hinted.attempt, /12:04:/);
  const two = await answer(one.attempt, /102\.00/);
  expect(two.feedback).toMatch(/10%.*2%/);
  const done = await answer(two.attempt, /195/);
  expect(done).toMatchObject({ xpAwarded: 0, dailyCreditAwarded: false, correct: true, attempt: { nextQuestionId: null, totalXp: 0 } });
  expect(await learning.home(owner)).toMatchObject({ firstTry: { answered: 0 }, totalXp: 0, streak: { current: 0 } });
  await expect(start('portfolio-movement')).rejects.toMatchObject({ code: 'STUDY_CHANGED' });
  expect((await learning.read(owner, attempt.attemptId)).cards).toEqual(attempt.cards);
});

test('different trade versions cannot imply a market move and the private weekly window excludes old trades', async () => {
  await fill('buy', '1', '5'); await check('5', 1);
  await fill('buy', '1', '10'); await check('10', 2);
  await expect(start('portfolio-movement')).rejects.toMatchObject({ code: 'STUDY_CHANGED' });
  expect((await start('portfolio-fractional')).cards[0]?.study?.facts.join(' ')).toContain('0.3 SOL');
  clock.millis += 8 * 86400000;
  const { recap } = await learning.portfolio(owner);
  expect(recap.trades).toEqual([]); expect(recap.recent).toEqual([]);
  expect(recap.facts.join(' ')).toContain('No complete checks');
});

test('recorded movement, private concepts and recap reflection work without holdings; no score or financial writes', async () => {
  const before = await rounds.detail(owner, roundId);
  let attempt = await start('portfolio-demo');
  for (const option of [/2026-12-07/, /Cash stayed fixed/, /195/]) attempt = (await answer(attempt, option)).attempt;
  expect(attempt.completedAt).toBeTruthy(); expect(attempt.totalXp).toBe(0);
  for (const itemId of ['portfolio-demo', 'portfolio-reflection']) {
    const saved = await learning.notebookAction(owner, { ...base, type: 'save', itemId, contentVersion: attempt.contentVersion, note: 'Private draft', expectedVersion: 0 }, randomUUID());
    expect(saved.version).toBe(1);
  }
  const recap = await learning.portfolio(owner);
  expect(recap.recap.recent[0]?.completed).toBe(true);
  expect(recap.recap.facts.join(' ')).toContain('My weekly reflection');
  expect(JSON.stringify(recap)).not.toContain('Private draft');
  expect(await rounds.detail(owner, roundId)).toEqual(before); expect(runtime.requests).toBe(0);
});
