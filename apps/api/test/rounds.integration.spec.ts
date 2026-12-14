import { and, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { noRules } from '@fledge/simulation-core';
import { RoundsService } from '../src/modules/rounds/rounds.service';
import { TradingService } from '../src/modules/trading/trading.service';
import { TradingRuntime } from '../src/modules/trading/runtime';
import { cashJournal, fills, learnerStates, observations, positions, roundCommands, rounds, ruleRevisions } from '../src/platform/schema';
import { FixtureClock, FixtureRuntime, trade } from './support/fixtures';
import { isolatedPostgres, type IsolatedPostgres } from './support/postgres';

describe('real PostgreSQL: secured solo lifecycle, truthful observations and races', () => {
  let pg: IsolatedPostgres, actor: string, roundId: string;
  let runtime: FixtureRuntime, clock: FixtureClock, service: RoundsService, trading: TradingService;
  beforeAll(async () => { pg = await isolatedPostgres(); });
  afterAll(async () => { await pg?.close(); });
  beforeEach(async () => {
    actor = await pg.actor(); runtime = new FixtureRuntime(); clock = new FixtureClock();
    runtime.setPrice('bitcoin', '5'); runtime.setPrice('ethereum', '5');
    service = new RoundsService(pg.database, runtime, clock); trading = new TradingService(pg.database, runtime, clock);
    await service.create(actor, { contractVersion: '1', startingCash: '100' }, randomUUID());
    const [round] = await pg.db.select().from(rounds).where(eq(rounds.ownerId, actor));
    roundId = round!.id;
  });
  async function state() {
    const [round] = await pg.db.select().from(rounds).where(eq(rounds.id, roundId));
    return round!;
  }
  async function input(extra: Record<string, unknown> = {}) { return { contractVersion: '1', expectedStateVersion: (await state()).stateVersion, ...extra }; }
  async function fill(amount = '10', asset: 'bitcoin' | 'ethereum' = 'bitcoin', action: 'buy' | 'sell' = 'buy') {
    const p = await trading.createPreview(actor, roundId, trade(action, amount, asset));
    if (p.status !== 'ready') throw new Error('Expected fixture preview');
    return trading.confirm(actor, p.preview.previewId, randomUUID());
  }
  test('create is durably idempotent and cannot silently top up or duplicate an active round', async () => {
    const other = await pg.actor(), command = { contractVersion: '1', startingCash: '25' }, key = randomUUID();
    const first = await service.create(other, command, key);
    expect(await service.create(other, command, key)).toEqual(first);
    await expect(service.create(other, { ...command, startingCash: '50' }, key)).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
    await expect(service.create(other, command, randomUUID())).rejects.toMatchObject({ code: 'ACTIVE_ROUND_EXISTS' });
    const all = await service.list(other, {});
    expect(all.rounds).toHaveLength(1); expect(all.rounds[0]).toMatchObject({ startingCash: '25', cash: '25' });
  });
  test('missing approved numeric policy cannot create a round or promote fixture/live values', async () => {
    const other = await pg.actor();
    const gated = new RoundsService(pg.database, new TradingRuntime(), clock);
    await expect(gated.create(other, { contractVersion: '1', startingCash: '100' }, randomUUID())).rejects.toMatchObject({ code: 'LIVE_TRADING_DISABLED' });
    expect((await service.list(other, {})).rounds).toHaveLength(0);
  });
  test('round pages preserve the selected ID on an empty page and report coherent status across a reset', async () => {
    expect(await service.list(await pg.actor(), {})).toMatchObject({ activeRoundId: null, rounds: [], nextCursor: null });
    const command = await input({ confirmed: true, startingCash: '25' });
    const [duringReset] = await Promise.all([service.list(actor, {}), service.reset(actor, roundId, command, randomUUID())]);
    expect(duringReset.rounds.filter((r) => r.status === 'active').map((r) => r.roundId)).toEqual([duringReset.activeRoundId]);

    const first = await service.list(actor, { limit: 1 });
    const second = await service.list(actor, { limit: 1, cursor: first.nextCursor });
    expect(first.rounds).toHaveLength(1);
    expect(second.rounds).toHaveLength(1);
    expect(first.nextCursor).toBe(first.rounds[0]!.roundId);
    expect(second.nextCursor).toBeNull();
    expect(first.activeRoundId).toBe(second.activeRoundId);
    const lastId = second.rounds[0]!.roundId;
    expect(await service.list(actor, { cursor: lastId })).toMatchObject({ activeRoundId: first.activeRoundId, rounds: [], nextCursor: null });
  });
  test('manual pause is explicit, latched and invalidates open previews, but a valid sell remains possible', async () => {
    await fill();
    const p = await trading.createPreview(actor, roundId, trade('buy', '1'));
    if (p.status !== 'ready') throw new Error('Expected preview');
    const command = await input({ confirmed: true }), key = randomUUID();
    const result = await service.pause(actor, roundId, command, key);
    expect(result).toMatchObject({ result: { round: { paused: true, pauseReason: 'manual' } } });
    await expect(trading.confirm(actor, p.preview.previewId, randomUUID())).rejects.toMatchObject({ code: 'PREVIEW_INVALIDATED' });
    await expect(trading.createPreview(actor, roundId, trade('buy', '1'))).rejects.toMatchObject({ code: 'LOSS_PAUSED' });
    expect(await fill('5', 'bitcoin', 'sell')).toMatchObject({ status: 'filled', receipt: { resultingCash: '95' } });
    expect(await service.pause(actor, roundId, command, key)).toEqual(result);
    expect((await state()).paused).toBe(true);
  });
  test('a pause committed during out-of-lock market reads invalidates confirmation', async () => {
    const p = await trading.createPreview(actor, roundId, trade('buy', '5'));
    if (p.status !== 'ready') throw new Error();
    runtime.beforeFetch = async () => { await service.pause(actor, roundId, await input({ confirmed: true }), randomUUID()); };
    await expect(trading.confirm(actor, p.preview.previewId, randomUUID())).rejects.toMatchObject({ code: 'PREVIEW_INVALIDATED' });
    expect(await state()).toMatchObject({ cash: '100', paused: true });
  });
  test('threshold observation commits a pause without a fill; recovery and incomplete data do not clear it', async () => {
    await service.reviseRules(actor, roundId, await input({ rules: { ...noRules, lossThresholdUsd: '10' } }), randomUUID());
    await fill('50'); runtime.setPrice('bitcoin', '4');
    const command = await input(), key = randomUUID(), first = await service.observe(actor, roundId, command, key);
    expect(first).toMatchObject({ result: { round: { cash: '50', paused: true, pauseReason: 'loss' }, observation: { valuation: { status: 'complete', totalValue: '90', roundPnlUsd: '-10' } } } });
    expect(await service.observe(actor, roundId, command, key)).toEqual(first);
    runtime.setPrice('bitcoin', '4.5'); clock.millis += 1000;
    await service.observe(actor, roundId, await input(), randomUUID());
    delete runtime.data.bitcoin; clock.millis += 1000;
    const missing = await service.observe(actor, roundId, await input(), randomUUID());
    expect(missing).toMatchObject({ result: { round: { paused: true, cash: '50' }, observation: { valuation: { status: 'incomplete', totalValue: null, roundPnlUsd: null }, snapshots: [] } } });
    const history = await service.observationHistory(actor, roundId, {});
    expect(history.observations).toHaveLength(3); expect(history.observations[1]?.valuation).toMatchObject({ totalValue: '95' });
    expect(await pg.db.select().from(fills).where(eq(fills.roundId, roundId))).toHaveLength(1);
    expect(await pg.db.select().from(cashJournal).where(eq(cashJournal.roundId, roundId))).toHaveLength(2);
  });
  test('missing holding price cannot manufacture a new loss pause or zero valuation', async () => {
    await fill('50');
    await service.reviseRules(actor, roundId, await input({ rules: { ...noRules, lossThresholdUsd: '1' } }), randomUUID());
    delete runtime.data.bitcoin;
    expect(await service.observe(actor, roundId, await input(), randomUUID())).toMatchObject({ result: { round: { paused: false }, observation: { valuation: { status: 'incomplete', totalValue: null } } } });
    expect((await state()).cash).toBe('50');
  });
  test('still-breached unchanged threshold cannot resume; explicit safer control change resumes without refilling losses', async () => {
    const rules = { ...noRules, lossThresholdUsd: '10' };
    await service.reviseRules(actor, roundId, await input({ rules }), randomUUID()); await fill('50'); runtime.setPrice('bitcoin', '4');
    await service.observe(actor, roundId, await input(), randomUUID());
    await expect(service.resume(actor, roundId, await input({ confirmed: true, rules }), randomUUID())).rejects.toMatchObject({ code: 'LOSS_THRESHOLD_STILL_BREACHED' });
    expect((await state()).paused).toBe(true);
    const resumed = await service.resume(actor, roundId, await input({ confirmed: true, rules: { ...rules, lossThresholdUsd: '20' } }), randomUUID());
    expect(resumed).toMatchObject({ result: { round: { cash: '50', startingCash: '100', paused: false, pauseReason: null }, observation: { valuation: { totalValue: '90', roundPnlUsd: '-10' } } } });
    expect((await service.ruleHistory(actor, roundId, {})).revisions).toHaveLength(3);
  });
  test('price recovery requires explicit resume, with unchanged baseline and no cash changes', async () => {
    const rules = { ...noRules, lossThresholdUsd: '10' };
    await service.reviseRules(actor, roundId, await input({ rules }), randomUUID()); await fill('50'); runtime.setPrice('bitcoin', '4');
    await service.observe(actor, roundId, await input(), randomUUID()); runtime.setPrice('bitcoin', '4.5');
    await service.observe(actor, roundId, await input(), randomUUID()); expect((await state()).paused).toBe(true);
    expect(await service.resume(actor, roundId, await input({ confirmed: true, rules }), randomUUID())).toMatchObject({ result: { round: { paused: false, startingCash: '100', cash: '50' } } });
  });
  test('incomplete valuation blocks threshold-based resume; explicitly disabling the threshold is a deliberate control change', async () => {
    await fill('10'); await service.pause(actor, roundId, await input({ confirmed: true }), randomUUID());
    delete runtime.data.bitcoin;
    await expect(service.resume(actor, roundId, await input({ confirmed: true, rules: { ...noRules, lossThresholdUsd: '10' } }), randomUUID())).rejects.toMatchObject({ code: 'VALUATION_INCOMPLETE' });
    expect(await service.resume(actor, roundId, await input({ confirmed: true, rules: noRules }), randomUUID())).toMatchObject({ result: { round: { paused: false }, observation: { valuation: { status: 'incomplete', totalValue: null } } } });
    await expect(trading.createPreview(actor, roundId, trade('buy', '1', 'ethereum'))).rejects.toMatchObject({ code: 'VALUATION_INCOMPLETE' });
  });
  test('versioned rules are prospective; allowlist removal never deletes holdings or prevents a valid sell', async () => {
    const original = await fill();
    expect(original.status).toBe('filled');
    await service.reviseRules(actor, roundId, await input({ rules: { ...noRules, allowlist: [] } }), randomUUID());
    expect(await pg.db.select().from(positions).where(eq(positions.roundId, roundId))).toMatchObject([{ units: '2', remainingBasisUsd: '10' }]);
    await expect(trading.createPreview(actor, roundId, trade('buy', '1'))).rejects.toMatchObject({ code: 'RULE_BLOCKED' });
    expect(await fill('5', 'bitcoin', 'sell')).toMatchObject({ status: 'filled' });
    const history = await service.ruleHistory(actor, roundId, {});
    expect(history.revisions.map((r) => r.version)).toEqual([0, 1]);
    expect(JSON.stringify(history)).not.toMatch(/FICTIONAL private|privateContent|ownerId/);
  });
  test('reset archives frozen state and observations, never a sale/top-up; next round starts its own baseline', async () => {
    await fill(); await service.observe(actor, roundId, await input(), randomUUID());
    const old = await service.detail(actor, roundId);
    const result = await service.reset(actor, roundId, await input({ confirmed: true, startingCash: '25' }), randomUUID());
    expect(result).toMatchObject({ result: { archivedRound: { roundId, status: 'archived', cash: '90' }, round: { startingCash: '25', cash: '25', status: 'active' } } });
    const archived = await service.detail(actor, roundId);
    expect(archived.positions).toEqual(old.positions);
    expect(archived.archiveSnapshot).toMatchObject({ lastKnownObservation: { valuation: { totalValue: '100' } }, observationMatchesArchivedState: true, archivingIsNotASale: true });
    const listed = await service.list(actor, {}), next = listed.rounds.find((r) => r.status === 'active')!;
    expect(listed.activeRoundId).toBe(next.roundId);
    expect((await trading.portfolioResult(actor, next.roundId)).valuation).toMatchObject({ status: 'complete', totalValue: '25', roundPnlUsd: '0' });
    expect(await pg.db.select().from(fills).where(eq(fills.roundId, roundId))).toHaveLength(1);
    expect(await pg.db.select().from(cashJournal).where(eq(cashJournal.roundId, roundId))).toHaveLength(2);
    const frozenTrading = new TradingService(pg.database, new TradingRuntime(), clock);
    const frozen = await frozenTrading.portfolioResult(actor, roundId);
    runtime.setPrice('bitcoin', '999'); clock.millis += 1000000;
    expect(await frozenTrading.portfolioResult(actor, roundId)).toEqual(frozen);
    expect(frozen.valuation).toMatchObject({ status: 'archived', totalValue: null });
    await expect(trading.createPreview(actor, roundId, trade('buy', '1'))).rejects.toMatchObject({ code: 'ROUND_ARCHIVED' });
  });
  test('archive needs no price/numeric policy and reports absent valuation coverage honestly', async () => {
    await fill();
    const gated = new RoundsService(pg.database, new TradingRuntime(), clock);
    const result = await gated.archive(actor, roundId, await input({ confirmed: true }), randomUUID());
    expect(result).toMatchObject({ result: { round: { status: 'archived', cash: '90' }, archiveSnapshot: { lastKnownObservation: null, observationMatchesArchivedState: false } } });
    const [learner] = await pg.db.select().from(learnerStates).where(eq(learnerStates.accountId, actor));
    expect(learner?.activeRoundId).toBeNull();
  });
  test('reset missing policy rolls back without archiving, replacing cash, or recording success', async () => {
    const gated = new RoundsService(pg.database, new TradingRuntime(), clock);
    await expect(gated.reset(actor, roundId, await input({ confirmed: true, startingCash: '25' }), randomUUID())).rejects.toMatchObject({ code: 'LIVE_TRADING_DISABLED' });
    expect((await state()).status).toBe('active');
    expect((await service.list(actor, {})).rounds).toHaveLength(1);
  });
  test('concurrent same-key resets create just one replacement round and one opening entry', async () => {
    const command = await input({ confirmed: true, startingCash: '50' }), key = randomUUID();
    const results = await Promise.all(Array.from({ length: 5 }, () => service.reset(actor, roundId, command, key)));
    for (const result of results) expect(result).toEqual(results[0]);
    const listed = await service.list(actor, {});
    expect(listed.rounds).toHaveLength(2); expect(listed.rounds.filter((r) => r.status === 'active')).toHaveLength(1);
    await expect(service.reset(actor, roundId, command, randomUUID())).rejects.toMatchObject({ code: 'ROUND_ARCHIVED' });
    await expect(service.reset(actor, roundId, { ...command, startingCash: '25' }, key)).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
  });
  test('confirmation versus reset cannot lose a fill or spend in an archived round', async () => {
    const preview = await trading.createPreview(actor, roundId, trade('buy', '10'));
    if (preview.status !== 'ready') throw new Error('Expected preview');
    const command = await input({ confirmed: true, startingCash: '25' });
    const results = await Promise.allSettled([trading.confirm(actor, preview.preview.previewId, randomUUID()), service.reset(actor, roundId, command, randomUUID())]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const persisted = await pg.db.select().from(fills).where(eq(fills.roundId, roundId)), old = await state();
    if (old.status === 'archived') { expect(persisted).toHaveLength(0); expect(old.cash).toBe('100'); }
    else { expect(persisted).toHaveLength(1); expect(old.cash).toBe('90'); }
  });
  test('confirmation versus rule revision uses the same learner lock and does not apply stale authority', async () => {
    const preview = await trading.createPreview(actor, roundId, trade('buy', '10'));
    if (preview.status !== 'ready') throw new Error('Expected preview');
    const command = await input({ rules: { ...noRules, maxBuyUsd: '1' } });
    const results = await Promise.allSettled([trading.confirm(actor, preview.preview.previewId, randomUUID()), service.reviseRules(actor, roundId, command, randomUUID())]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const row = await state(), persisted = await pg.db.select().from(fills).where(eq(fills.roundId, roundId));
    expect(row.rules.maxBuyUsd === '1' ? persisted.length === 0 : persisted.length === 1).toBe(true);
  });
  test('holding changes during out-of-lock fetch require refresh, never stale/missing coverage under the lock', async () => {
    let entered!: () => void, release!: () => void;
    const fetched = new Promise<void>((resolve) => { entered = resolve; }), barrier = new Promise<void>((resolve) => { release = resolve; });
    runtime.beforeFetch = async () => { entered(); await barrier; };
    const observing = service.observe(actor, roundId, await input(), randomUUID());
    const rejected = expect(observing).rejects.toMatchObject({ code: 'ROUND_CHANGED' });
    await fetched; runtime.beforeFetch = undefined;
    await fill('10', 'ethereum'); release(); await rejected;
    expect(await pg.db.select().from(observations).where(eq(observations.roundId, roundId))).toHaveLength(0);
    expect((await state()).cash).toBe('90');
  });
  test('forced failure opening a replacement rolls archive, journal, revisions, selection and command result back together', async () => {
    await fill();
    const command = await input({ confirmed: true, startingCash: '25' }), key = randomUUID();
    await pg.database.pool!.query(`CREATE FUNCTION fail_reset_fixture() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.kind = 'opening' THEN RAISE EXCEPTION 'TEST-ONLY reset failure'; END IF; RETURN NEW; END $$`);
    await pg.database.pool!.query('CREATE TRIGGER fail_reset_fixture BEFORE INSERT ON cash_journal FOR EACH ROW EXECUTE FUNCTION fail_reset_fixture()');
    try { await expect(service.reset(actor, roundId, command, key)).rejects.toThrow(); }
    finally { await pg.database.pool!.query('DROP TRIGGER fail_reset_fixture ON cash_journal'); await pg.database.pool!.query('DROP FUNCTION fail_reset_fixture()'); }
    expect(await state()).toMatchObject({ cash: '90', status: 'active', archiveSnapshot: null });
    expect((await service.list(actor, {})).rounds).toHaveLength(1);
    expect(await pg.db.select().from(roundCommands).where(and(eq(roundCommands.actorId, actor), eq(roundCommands.key, key)))).toHaveLength(0);
    expect(await service.reset(actor, roundId, command, key)).toMatchObject({ result: { round: { cash: '25' } } });
  });
  test('owner isolation and explicit confirmation apply to every lifecycle/read path; stale control updates conflict', async () => {
    const stranger = await pg.actor(), command = await input({ confirmed: true, startingCash: '25', rules: noRules });
    await expect(service.detail(stranger, roundId)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(service.observationHistory(stranger, roundId, {})).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(service.ruleHistory(stranger, roundId, {})).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(service.pause(stranger, roundId, await input({ confirmed: true }), randomUUID())).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(service.reset(stranger, roundId, command, randomUUID())).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(service.archive(actor, roundId, { contractVersion: '1', expectedStateVersion: 0, confirmed: false }, randomUUID())).rejects.toThrow();
    const stale = await input({ confirmed: true }); await service.pause(actor, roundId, stale, randomUUID());
    await expect(service.archive(actor, roundId, stale, randomUUID())).rejects.toMatchObject({ code: 'ROUND_CHANGED' });
    expect(await pg.db.select().from(ruleRevisions).where(eq(ruleRevisions.roundId, roundId))).toHaveLength(1);
  });
});
