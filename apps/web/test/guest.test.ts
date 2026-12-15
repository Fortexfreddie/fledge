import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { InstrumentId, SnapshotSet, TradeCommand } from '@fledge/contracts';
import { noRules, practiceMarkets, practicePolicy, practiceSource } from '@fledge/simulation-core';
import { guestPractice, type GuestBook, type GuestStore } from '../src/lib/guest.ts';
import type { Review } from '../src/lib/trading.ts';

const key = () => crypto.randomUUID();
const buy = (amountUsd: string, instrumentId: InstrumentId = 'bitcoin'): TradeCommand => ({
  contractVersion: '1', action: 'buy', instrumentId, amountUsd, closePosition: false, privateContent: { reason: 'learn', note: 'private draft' }
});
const close = (instrumentId: InstrumentId): TradeCommand => ({ contractVersion: '1', instrumentId, action: 'sell', closePosition: true });
async function setup() {
  let book: GuestBook = { rounds: [] };
  const store: GuestStore = {
    read: async () => structuredClone(book),
    async write(apply) { const next = structuredClone(book), output = apply(next); book = next; return structuredClone(output); }
  };
  const prices = new Map<InstrumentId, string>([['bitcoin', '5'], ['ethereum', '10']]);
  const quotes = async (ids: InstrumentId[]) => {
    const result: SnapshotSet = {}, time = new Date().toISOString();
    for (const id of ids) {
      const decimalPrice = prices.get(id);
      if (decimalPrice) result[id] = { ...practiceSource(id)!, snapshotId: key(), instrumentId: id, currency: 'USD', decimalPrice,
        validationStatus: 'validated', freshnessStatus: 'eligible', providerUpdatedAt: time, retrievedAt: time, lastTradeAt: null, policyVersion: practicePolicy.freshness.version };
    }
    return result;
  };
  const client = guestPractice(store, quotes);
  assert.equal((await client.list()).activeRoundId, null);
  await client.change(null, { action: 'create', startingCash: '100' }, key());
  const roundId = (await client.list()).activeRoundId!;
  const current = () => client.detail(roundId);
  const review = async (command: TradeCommand) => client.preview(await current(), command);
  const confirm = (r: Review) => client.confirm({ key: key(), roundId, previewId: r.preview.previewId }, r);
  return { client, store, reopen: () => guestPractice(store, quotes), current, review, confirm, roundId, prices };
}

it('a guest can buy, value, reload and close every registered crypto market together', async () => {
  const { prices, review, confirm, current, client, reopen, roundId } = await setup();
  await client.change((await current()).round, { action: 'rules', rules: { ...noRules, allowlist: [...practiceMarkets] } }, key());
  for (const id of practiceMarkets) {
    prices.set(id, id === 'star-atlas' ? '0.000125' : '5');
    assert.equal((await confirm(await review(buy('1', id)))).instrumentId, id);
  }
  const saved = await reopen().detail(roundId);
  assert.equal(saved.positions.length, 29);
  const result = await client.observe(saved.round);
  assert.equal(result.observation?.snapshots.length, 29);
  assert.equal(result.observation?.valuation.totalValue, '100');
  for (const id of practiceMarkets) assert.equal((await confirm(await review(close(id)))).instrumentId, id);
  assert.equal((await current()).round.cash, '100');
});

it('a guest cannot buy xStocks, even with a positive price', async () => {
  const { prices, review, current } = await setup();
  for (const id of ['tesla-xstock', 'nvidia-xstock', 'apple-xstock', 'amazon-xstock'] as const) {
    prices.set(id, '5');
    await assert.rejects(review(buy('10', id)), { code: 'PRICE_UNAVAILABLE' });
  }
  assert.equal((await current()).round.cash, '100');
  assert.deepEqual((await current()).positions, []);
});

it('guest preview, exact close, persistence, no private receipt data, reset and read-only archive', async () => {
  const { client, reopen, current, review, confirm, roundId, prices } = await setup();
  prices.set('bitcoin', '3');
  const preview = await review(buy('0.01'));
  assert.equal((await current()).round.cash, '100');
  const result = await confirm(preview);
  assert.equal(result.units, '0.003333333333333333');
  assert.equal((await reopen().detail(roundId)).round.cash, '99.99');
  assert.deepEqual(await reopen().receipt(result.receiptId, roundId), result);
  assert.doesNotMatch(JSON.stringify(await client.history(roundId)), /private|reason|note/);
  assert.equal((await confirm(await review(close('bitcoin')))).resultingCash, '99.999999999999999999');
  await client.change((await current()).round, { action: 'reset', startingCash: '25' }, key());
  assert.notEqual((await client.list()).activeRoundId, roundId);
  assert.equal((await current()).round.status, 'archived');
  assert.equal((await client.history(roundId)).receipts.length, 2);
  await assert.rejects(review(buy('1')), { code: 'ROUND_ARCHIVED' });
});
it('guest tabs serialize conflicting fills, observe missing coverage, and retain a loss pause through recovery', async () => {
  const { client, current, review, confirm, roundId, prices } = await setup();
  await client.change((await current()).round, { action: 'rules', rules: { ...noRules, lossThresholdUsd: '10', maxAllocationPercent: '50' } }, key());
  await assert.rejects(review(buy('50.01')), { code: 'RULE_BLOCKED' });
  const first = await review(buy('50')), other = await review(buy('50'));
  prices.set('bitcoin', '4');
  const outcomes = await Promise.allSettled([confirm(first), confirm(other)]);
  assert.equal(outcomes.filter(o => o.status === 'fulfilled').length, 1);
  assert.equal((await client.history(roundId)).receipts.length, 1);
  assert.equal((await current()).round.pauseReason, 'loss');
  prices.delete('bitcoin');
  const missing = await client.observe((await current()).round);
  assert.equal(missing.observation?.valuation.totalValue, null);
  assert.equal(missing.round.paused, true);
  await assert.rejects(review(close('bitcoin')), { code: 'PRICE_UNAVAILABLE' });
  prices.set('bitcoin', '4.5');
  await assert.rejects(review(buy('1')), { code: 'LOSS_PAUSED' });
  assert.equal((await confirm(await review(close('bitcoin')))).resultingCash, '95');
  await client.change((await current()).round, { action: 'resume', rules: noRules }, key());
  assert.equal((await current()).round.paused, false);
});
it('guest blocks buys but allows an unrelated eligible sale during an outage', async () => {
  const { current, review, confirm, prices } = await setup();
  await confirm(await review(buy('10')));
  await confirm(await review(buy('20', 'ethereum')));
  prices.delete('bitcoin');
  await assert.rejects(review(buy('5', 'ethereum')), { code: 'VALUATION_INCOMPLETE' });
  await confirm(await review(close('ethereum')));
  assert.equal((await current()).round.cash, '90');
  assert.equal((await current()).positions.find(p => p.instrumentId === 'bitcoin')?.units, '2');
});

it('preserves an older guest ledger for reading and archiving without applying current prices', async () => {
  const { store, client, current, review, confirm, roundId } = await setup();
  const receipt = await confirm(await review(buy('10')));
  await store.write(book => { book.rounds[0]!.round.policyVersion = 'previous'; });
  const previous = await current();
  await assert.rejects(client.observe(previous.round), { code: 'ROUND_CHANGED' });
  await assert.rejects(review(close('bitcoin')), { code: 'ROUND_CHANGED' });
  await client.change(previous.round, { action: 'archive' }, key());
  assert.equal((await client.list()).activeRoundId, null);
  assert.equal((await current()).round.policyVersion, 'previous');
  assert.deepEqual((await current()).positions, previous.positions);
  assert.deepEqual((await client.history(roundId)).receipts, [receipt]);
});

it('guest confirmation checks registration after quote retrieval even when the display quote is eligible', async t => {
  const { store, current, review, roundId } = await setup();
  const draft = await review(buy('10'));
  const paths: string[] = [];
  const common = { contractVersion: '1', attribution: { label: 'Test', url: 'https://www.coingecko.com/' } };
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    paths.push(url);
    assert.equal(init.credentials, 'omit');
    return Response.json(url.endsWith('/price')
      ? { ...common, snapshot: draft.preview.snapshot, tradeEnabled: true, valuationEnabled: true, disabledReasons: [] }
      : { ...common, instruments: [] });
  });
  await assert.rejects(guestPractice(store).confirm({ previewId: draft.preview.previewId, roundId, key: key() }, draft), { code: 'PRICE_UNAVAILABLE' });
  assert.deepEqual(paths, ['/api/v1/instruments/bitcoin/price', '/api/v1/instruments']);
  assert.equal((await current()).round.cash, '100');
  assert.deepEqual((await store.read()).rounds[0]!.receipts, []);
});
