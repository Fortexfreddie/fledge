import 'reflect-metadata';
import { and, eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { TradeCommand } from '@fledge/contracts';
import { noRules, phase9PracticeMarkets, practiceSource } from '@fledge/simulation-core';
import { AppModule } from '../src/app.module';
import { configureApp, createAdapter } from '../src/bootstrap';
import { AppConfig, parseConfig } from '../src/platform/config';
import { Database } from '../src/platform/database';
import { IdentityVerifier } from '../src/platform/identity';
import { cashJournal, fills, idempotency, instruments, learnerStates, learningContent, positions, previews, rounds } from '../src/platform/schema';
import { MarketService } from '../src/modules/market/market.service';
import { approval, candidates } from '../src/modules/market/registry';
import { safeError } from '../src/platform/errors';
import { TradingService } from '../src/modules/trading/trading.service';
import { Clock, TradingRuntime } from '../src/modules/trading/runtime';
import { FixtureClock, FixtureRuntime, TEST_ONLY_FIXTURE_POLICY, trade } from './support/fixtures';
import { isolatedPostgres, type IsolatedPostgres } from './support/postgres';

describe('real PostgreSQL: fixture solo trading, isolation and transaction integrity', () => {
  let pg: IsolatedPostgres;
  let actor: string, roundId: string;
  let clock: FixtureClock, runtime: FixtureRuntime, service: TradingService;
  beforeAll(async () => { pg = await isolatedPostgres(); });
  afterAll(async () => { await pg?.close(); });
  beforeEach(async () => {
    actor = await pg.actor(); clock = new FixtureClock(); runtime = new FixtureRuntime();
    runtime.setPrice('bitcoin', '5'); runtime.setPrice('ethereum', '5');
    service = new TradingService(pg.database, runtime, clock);
    roundId = (await service.createRound(actor, { contractVersion: '1', startingCash: '100' })).roundId;
  });
  async function preview(command: TradeCommand, owner = actor, round = roundId) {
    const result = await service.createPreview(owner, round, command);
    if (result.status !== 'ready') throw new Error(`Blocked: ${result.code}`);
    return result.preview;
  }
  async function fill(command: TradeCommand, key = randomUUID()) {
    const p = await preview(command);
    const result = await service.confirm(actor, p.previewId, key);
    if (result.status !== 'filled') throw new Error(`Blocked: ${result.code}`);
    return result.receipt;
  }
  async function state() {
    const [round] = await pg.db.select().from(rounds).where(eq(rounds.id, roundId));
    const held = await pg.db.select().from(positions).where(eq(positions.roundId, roundId));
    const trades = await pg.db.select().from(fills).where(eq(fills.roundId, roundId));
    const journal = await pg.db.select().from(cashJournal).where(eq(cashJournal.roundId, roundId));
    return { round, held, trades, journal };
  }
  test('migrations apply twice safely in an isolated schema with no public-schema FKs', async () => {
    const result = await pg.database.pool!.query<{ current_schema: string }>('select current_schema()');
    expect(result.rows[0]?.current_schema).toBe(pg.schemaName);
    const crossReferences = await pg.database.pool!.query<{ count: string }>(
      `select count(*) from pg_constraint c join pg_class source on source.oid=c.conrelid join pg_namespace source_ns on source_ns.oid=source.relnamespace join pg_class target on target.oid=c.confrelid join pg_namespace target_ns on target_ns.oid=target.relnamespace where c.contype='f' and source_ns.nspname=$1 and target_ns.nspname<>$1`, [pg.schemaName]
    );
    expect(crossReferences.rows[0]?.count).toBe('0');
    const catalog = await pg.database.pool!.query<{ count: string }>('select count(*) from instruments where trade_enabled=false and validation_status=$1', ['unvalidated']);
    expect(catalog.rows[0]?.count).toBe(String(candidates.length));
  });
  test('AC-03: accepted buy persists fill, journal, cash, position, private content and durable result together', async () => {
    const p = await preview(trade('buy', '10'));
    expect((await state()).round?.cash).toBe('100');
    expect((await state()).trades).toHaveLength(0);
    const key = randomUUID(), first = await service.confirm(actor, p.previewId, key);
    expect(first).toMatchObject({ status: 'filled', receipt: { units: '2', resultingCash: '90', acceptedPrice: '5' } });
    expect(await service.confirm(actor, p.previewId, key)).toEqual(first);
    const s = await state();
    expect(s.round?.cash).toBe('90'); expect(s.held[0]).toMatchObject({ units: '2', remainingBasisUsd: '10' });
    expect(s.trades).toHaveLength(1); expect(s.journal.map((j) => j.deltaUsd).sort()).toEqual(['-10', '100']);
    const privateRows = await pg.db.select().from(learningContent).where(eq(learningContent.fillId, s.trades[0]!.id));
    expect(privateRows).toHaveLength(1);
    expect(privateRows[0]?.content.note).toContain('FICTIONAL private');
    const durable = await pg.db.select().from(idempotency).where(eq(idempotency.actorId, actor));
    expect(durable).toHaveLength(1);
    const query = await pg.database.pool!.query<{ delta: string }>('select sum(delta_usd)::text as delta from cash_journal where round_id=$1', [roundId]);
    expect(query.rows[0]?.delta).toBe(s.round?.cash);
  });
  test('committed retry returns its authorized receipt even after expiry/archive/source outage', async () => {
    const p = await preview(trade('buy', '10')), key = randomUUID();
    const first = await service.confirm(actor, p.previewId, key);
    await pg.db.transaction(async (tx) => {
      await tx.select().from(learnerStates).where(eq(learnerStates.accountId, actor)).for('update');
      await tx.select().from(rounds).where(eq(rounds.id, roundId)).for('update');
      await tx.update(rounds).set({ status: 'archived', stateVersion: sql`${rounds.stateVersion} + 1` }).where(eq(rounds.id, roundId));
    });
    clock.millis += 1000000; runtime.disabled.add('bitcoin');
    const fetches = runtime.fetchCount;
    expect(await service.confirm(actor, p.previewId, key)).toEqual(first);
    expect(runtime.fetchCount).toBe(fetches);
  });
  test('AC-04: insufficient cash/units rejects with no economic mutation', async () => {
    await expect(preview(trade('buy', '100.01'))).rejects.toMatchObject({ code: 'INSUFFICIENT_CASH' });
    await expect(preview(trade('sell', '1'))).rejects.toMatchObject({ code: 'INSUFFICIENT_UNITS' });
    const s = await state();
    expect(s.round?.cash).toBe('100'); expect(s.held).toHaveLength(0); expect(s.trades).toHaveLength(0); expect(s.journal).toHaveLength(1);
  });
  test('AC-05: two buys and partial sale reconcile weighted cost, realized/unrealized results and $102', async () => {
    const original = await fill(trade('buy', '10'));
    runtime.setPrice('bitcoin', '10'); await fill(trade('buy', '20'));
    runtime.setPrice('bitcoin', '8'); const sale = await fill(trade('sell', '8'));
    expect(sale).toMatchObject({ units: '1', basisRemovedUsd: '7.5', realizedPnlUsd: '0.5', resultingCash: '78' });
    const portfolio = await service.portfolioResult(actor, roundId);
    expect(portfolio.positions[0]).toMatchObject({ units: '3', remainingBasisUsd: '22.5', averageCostUsd: '7.5', realizedPnlUsd: '0.5' });
    expect(portfolio.valuation).toMatchObject({ status: 'complete', totalValue: '102', unrealizedPnlUsd: '1.5', realizedPnlUsd: '0.5', roundPnlUsd: '2' });
    expect((await service.receipt(actor, original.receiptId)).acceptedPrice).toBe('5');
    const journal = await pg.database.pool!.query<{ sum: string }>('select sum(delta_usd)::text from cash_journal where round_id=$1', [roundId]);
    expect(journal.rows[0]?.sum).toBe('78');
  });
  test('AC-06/07: equality, allocation denominator, prospective allowlist and eligible sells', async () => {
    await service.reviseSoloRules(actor, roundId, { ...noRules, maxBuyUsd: '25', maxAllocationPercent: '25' });
    expect((await preview(trade('buy', '25'))).resultingAllocationPercent).toBe('25');
    await fill(trade('buy', '20'));
    await expect(preview(trade('buy', '10'))).rejects.toMatchObject({ code: 'RULE_BLOCKED' });
    await service.reviseSoloRules(actor, roundId, { ...noRules, allowlist: [], maxBuyUsd: '1', maxAllocationPercent: '1' });
    await expect(preview(trade('buy', '1'))).rejects.toMatchObject({ code: 'RULE_BLOCKED' });
    expect((await state()).held[0]?.units).toBe('4');
    const sold = await fill(trade('sell', '10'));
    expect(sold.units).toBe('2');
  });
  test('AC-08: missing holding price blocks buys, not a valid sell of another holding; never creates a loss pause', async () => {
    await fill(trade('buy', '10')); await fill(trade('buy', '10', 'ethereum'));
    await service.reviseSoloRules(actor, roundId, { ...noRules, lossThresholdUsd: '1' });
    delete runtime.data.bitcoin;
    expect((await service.portfolioResult(actor, roundId)).valuation).toMatchObject({ status: 'incomplete', totalValue: null, roundPnlUsd: null });
    await expect(preview(trade('buy', '1', 'ethereum'))).rejects.toMatchObject({ code: 'VALUATION_INCOMPLETE' });
    expect((await state()).round?.paused).toBe(false);
    const sold = await fill(trade('sell', '5', 'ethereum'));
    expect(sold.resultingCash).toBe('85'); expect((await state()).round?.paused).toBe(false);
  });
  test('accepted preview is never silently repriced when the provider changes', async () => {
    const p = await preview(trade('buy', '10'));
    runtime.setPrice('bitcoin', '6');
    const result = await service.confirm(actor, p.previewId, randomUUID());
    expect(result).toMatchObject({ status: 'filled', receipt: { acceptedPrice: '5', units: '2', resultingCash: '90' } });
  });
  test('AC-09: rule/state revision invalidates an open preview', async () => {
    const p = await preview(trade('buy', '10'));
    await service.reviseSoloRules(actor, roundId, { ...noRules, maxBuyUsd: '1' });
    await expect(service.confirm(actor, p.previewId, randomUUID())).rejects.toMatchObject({ code: 'PREVIEW_INVALIDATED' });
    expect((await state()).trades).toHaveLength(0);
  });
  test('confirmation rechecks current post-buy allocation while keeping the accepted price immutable', async () => {
    await service.reviseSoloRules(actor, roundId, { ...noRules, maxAllocationPercent: '25' });
    const p = await preview(trade('buy', '25'));
    runtime.setPrice('bitcoin', '10');
    await expect(service.confirm(actor, p.previewId, randomUUID())).rejects.toMatchObject({ code: 'RULE_BLOCKED', details: { breaches: ['MAX_ALLOCATION'], resultingAllocationPercent: '40' } });
    const s = await state(); expect(s.round?.cash).toBe('100'); expect(s.trades).toHaveLength(0);
  });
  test('AC-09: expired preview is rechecked after a learner-lock wait', async () => {
    const p = await preview(trade('buy', '10'));
    const blocker = await pg.database.pool!.connect();
    await blocker.query('BEGIN');
    await blocker.query('select account_id from learner_states where account_id=$1 for update', [actor]);
    let fetched!: () => void;
    const fetchReached = new Promise<void>((resolve) => { fetched = resolve; });
    runtime.beforeFetch = async () => { fetched(); };
    const attempt = service.confirm(actor, p.previewId, randomUUID());
    const rejection = expect(attempt).rejects.toMatchObject({ code: 'PREVIEW_EXPIRED' });
    await fetchReached;
    clock.millis += TEST_ONLY_FIXTURE_POLICY.freshness.previewValidityMs + 1;
    await blocker.query('COMMIT'); blocker.release();
    await rejection;
    expect((await state()).trades).toHaveLength(0);
  });
  test('source freshness shortens the advertised preview lifetime', async () => {
    runtime.data.bitcoin!.providerUpdatedAt = new Date(clock.millis - TEST_ONLY_FIXTURE_POLICY.freshness.maxProviderAgeMs + 1).toISOString();
    const p = await preview(trade('buy', '10'));
    expect(Date.parse(p.expiresAt)).toBe(clock.millis + 1);
    clock.millis += 2;
    await expect(service.confirm(actor, p.previewId, randomUUID())).rejects.toMatchObject({ code: 'PREVIEW_EXPIRED' });
    expect((await state()).trades).toHaveLength(0);
  });
  test('current instrument/unit validation revocation prevents accepted fill', async () => {
    const p = await preview(trade('buy', '10')); runtime.disabled.add('bitcoin');
    await expect(service.confirm(actor, p.previewId, randomUUID())).rejects.toMatchObject({ code: 'SOURCE_NOT_VALIDATED' });
    expect((await state()).trades).toHaveLength(0);
  });
  test('learner lock timeout preserves the preview and original key, then only one fill commits', async () => {
    const p = await preview(trade('buy', '10')), key = randomUUID();
    const blocker = await pg.database.pool!.connect();
    try {
      await blocker.query('BEGIN');
      await blocker.query('select account_id from learner_states where account_id=$1 for update', [actor]);
      const result = await service.confirm(actor, p.previewId, key).catch(error => safeError(error, 'retry-test'));
      expect(result).toMatchObject({ status: 409, body: { code: 'RETRY_REQUIRED' } });
      expect((await state()).trades).toHaveLength(0);
    } finally { await blocker.query('ROLLBACK'); blocker.release(); }
    const filled = await service.confirm(actor, p.previewId, key);
    expect(filled).toMatchObject({ status: 'filled', receipt: { resultingCash: '90' } });
    expect(await service.confirm(actor, p.previewId, key)).toEqual(filled);
    expect((await state()).trades).toHaveLength(1);
  }, 15000);
  test('losing a required holding or target before confirmation is not a fallback quote', async () => {
    await fill(trade('buy', '10'));
    await fill(trade('buy', '10', 'ethereum'));
    const p = await preview(trade('buy', '5', 'ethereum'));
    runtime.disabled.add('bitcoin');
    await expect(service.confirm(actor, p.previewId, randomUUID())).rejects.toMatchObject({ code: 'VALUATION_INCOMPLETE' });
    expect((await service.portfolioResult(actor, roundId)).valuation).toMatchObject({ status: 'incomplete', missingInstruments: ['bitcoin'] });
    const sale = await preview(trade('sell', '5', 'ethereum'));
    delete runtime.data.ethereum;
    await expect(service.confirm(actor, sale.previewId, randomUUID())).rejects.toMatchObject({ code: 'PRICE_UNAVAILABLE' });
    runtime.setPrice('ethereum', '5');
    expect((await fill(trade('sell', '5', 'ethereum'))).resultingCash).toBe('85');
  });
  test('an accepted fill latches a new loss pause at the current mark before prices recover', async () => {
    await service.reviseSoloRules(actor, roundId, { ...noRules, lossThresholdUsd: '10' });
    const p = await preview(trade('buy', '50'));
    runtime.setPrice('bitcoin', '4');
    await service.confirm(actor, p.previewId, randomUUID());
    expect((await state()).round).toMatchObject({ cash: '50', paused: true, pauseReason: 'loss' });
    runtime.setPrice('bitcoin', '4.5');
    await expect(preview(trade('buy', '1'))).rejects.toMatchObject({ code: 'LOSS_PAUSED' });
    expect((await fill(trade('sell', '45'))).resultingCash).toBe('95');
  });
  test('two simultaneous sales cannot oversell; journal and fills reconstruct the projections', async () => {
    await fill(trade('buy', '10'));
    runtime.setPrice('bitcoin', '10'); await fill(trade('buy', '20'));
    runtime.setPrice('bitcoin', '8');
    const p = await Promise.all([preview(trade('sell', '24')), preview(trade('sell', '24'))]);
    const outcomes = await Promise.allSettled(p.map(v => service.confirm(actor, v.previewId, randomUUID())));
    expect(outcomes.filter(v => v.status === 'fulfilled')).toHaveLength(1);
    const { rows } = await pg.database.pool!.query(`select
      (select sum(delta_usd) from cash_journal where round_id=$1) = r.cash as journal,
      r.starting_cash + sum(case when action='buy' then -amount_usd else amount_usd end) = r.cash as cash,
      sum(case when action='buy' then f.units else -f.units end) = p.units as units,
      sum(case when action='buy' then amount_usd else -basis_removed_usd end) = p.remaining_basis_usd as basis,
      sum(case when action='buy' then 0 else amount_usd-basis_removed_usd end) = p.realized_pnl_usd as realized
      from rounds r join fills f on r.id=f.round_id join positions p on p.round_id=f.round_id and p.instrument_id=f.instrument_id
      where r.id=$1 group by r.id, p.round_id, p.instrument_id`, [roundId]);
    expect(rows).toEqual([{ journal: true, cash: true, units: true, basis: true, realized: true }]);
    expect((await state()).held[0]).toMatchObject({ units: '1', remainingBasisUsd: '7.5', realizedPnlUsd: '1.5' });
  });
  test('a committed retry wins even if a competing request lost its feed', async () => {
    const p = await preview(trade('buy', '5')), key = randomUUID();
    runtime.beforeFetch = async () => {
      runtime.beforeFetch = undefined;
      await service.confirm(actor, p.previewId, key);
      throw new Error('interrupted source');
    };
    const result = await service.confirm(actor, p.previewId, key);
    expect(result.status).toBe('filled');
    expect((await state()).trades).toHaveLength(1);
  });
  test('AC-14: a blocked buy COMMITS the newly latched pause, without money/fill/idempotency consumption', async () => {
    await service.reviseSoloRules(actor, roundId, { ...noRules, lossThresholdUsd: '10' });
    await fill(trade('buy', '50'));
    const p = await preview(trade('buy', '1'));
    runtime.setPrice('bitcoin', '4');
    const key = randomUUID(), result = await service.confirm(actor, p.previewId, key);
    expect(result).toMatchObject({ status: 'blocked', code: 'LOSS_PAUSED' });
    let s = await state();
    expect(s.round).toMatchObject({ cash: '50', paused: true });
    expect(s.held[0]?.units).toBe('10'); expect(s.trades).toHaveLength(1); expect(s.journal).toHaveLength(2);
    const [unconsumed] = await pg.db.select().from(previews).where(eq(previews.id, p.previewId));
    expect(unconsumed?.consumedAt).toBeNull();
    expect(await pg.db.select().from(idempotency).where(and(eq(idempotency.actorId, actor), eq(idempotency.key, key)))).toHaveLength(0);
    runtime.setPrice('bitcoin', '4.5');
    await expect(preview(trade('buy', '1'))).rejects.toMatchObject({ code: 'LOSS_PAUSED' });
    delete runtime.data.bitcoin;
    expect((await service.portfolioResult(actor, roundId)).valuation.status).toBe('incomplete');
    expect((await state()).round?.paused).toBe(true);
    runtime.setPrice('bitcoin', '4.5'); await fill(trade('sell', '4.5'));
    s = await state();
    expect(s.round?.paused).toBe(true); expect(s.round?.cash).toBe('54.5'); expect(s.held[0]?.units).toBe('9');
  });
  test('preview observation also commits a new pause on a rejected buy', async () => {
    await service.reviseSoloRules(actor, roundId, { ...noRules, lossThresholdUsd: '10' });
    await fill(trade('buy', '50')); runtime.setPrice('bitcoin', '4');
    expect(await service.createPreview(actor, roundId, trade('buy', '1'))).toMatchObject({ status: 'blocked', code: 'LOSS_PAUSED' });
    expect((await state()).round).toMatchObject({ cash: '50', paused: true });
    expect((await state()).trades).toHaveLength(1);
  });
  test('AC-23: concurrent SAME-key submissions produce one fill and identical receipts', async () => {
    const p = await preview(trade('buy', '80')), key = randomUUID();
    const results = await Promise.all(Array.from({ length: 5 }, () => service.confirm(actor, p.previewId, key)));
    for (const result of results) expect(result).toEqual(results[0]);
    const s = await state(); expect(s.trades).toHaveLength(1); expect(s.round?.cash).toBe('20'); expect(s.journal).toHaveLength(2);
  });
  test('AC-23: different keys cannot reuse one preview', async () => {
    const p = await preview(trade('buy', '10'));
    const outcomes = await Promise.allSettled([service.confirm(actor, p.previewId, randomUUID()), service.confirm(actor, p.previewId, randomUUID())]);
    expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    expect(outcomes.find((o) => o.status === 'rejected')).toMatchObject({ reason: { code: 'PREVIEW_ALREADY_USED' } });
    expect((await state()).trades).toHaveLength(1);
  });
  test('AC-23: concurrent DIFFERENT previews cannot overspend', async () => {
    const a = await preview(trade('buy', '80')), b = await preview(trade('buy', '80', 'ethereum'));
    const outcomes = await Promise.allSettled([service.confirm(actor, a.previewId, randomUUID()), service.confirm(actor, b.previewId, randomUUID())]);
    expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    expect(outcomes.find((o) => o.status === 'rejected')).toMatchObject({ reason: { code: expect.stringMatching(/PREVIEW_INVALIDATED|REFRESH_REQUIRED/) } });
    const s = await state(); expect(s.round?.cash).toBe('20'); expect(s.trades).toHaveLength(1);
  });
  test('same actor/key with a different preview digest is a conflict', async () => {
    const key = randomUUID(); await fill(trade('buy', '10'), key);
    const p = await preview(trade('buy', '10'));
    await expect(service.confirm(actor, p.previewId, key)).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
    expect((await state()).trades).toHaveLength(1);
  });
  test('forced failure AFTER fill/journal writes rolls back every projection, private content and consumption', async () => {
    const p = await preview(trade('buy', '10')), key = randomUUID();
    await pg.database.pool!.query(`CREATE FUNCTION fail_position_fixture() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'TEST-ONLY forced mid-write failure'; END $$`);
    await pg.database.pool!.query('CREATE TRIGGER fail_position_fixture BEFORE INSERT ON positions FOR EACH ROW EXECUTE FUNCTION fail_position_fixture()');
    try { await expect(service.confirm(actor, p.previewId, key)).rejects.toThrow(); }
    finally { await pg.database.pool!.query('DROP TRIGGER fail_position_fixture ON positions'); await pg.database.pool!.query('DROP FUNCTION fail_position_fixture()'); }
    const s = await state();
    expect(s.round?.cash).toBe('100'); expect(s.held).toHaveLength(0); expect(s.trades).toHaveLength(0); expect(s.journal).toHaveLength(1);
    const [unconsumed] = await pg.db.select().from(previews).where(eq(previews.id, p.previewId));
    expect(unconsumed?.consumedAt).toBeNull();
    expect(await pg.db.select().from(idempotency).where(eq(idempotency.actorId, actor))).toHaveLength(0);
    expect(await service.confirm(actor, p.previewId, key)).toMatchObject({ status: 'filled', receipt: { resultingCash: '90' } });
  });
  test.each(['NaN', 'Infinity', '-Infinity', '-0.01'])('PostgreSQL independently rejects cash %s', async (value) => {
    await expect(pg.database.pool!.query('update rounds set cash=$1::numeric where id=$2', [value, roundId])).rejects.toMatchObject({ code: '23514' });
    expect((await state()).round?.cash).toBe('100');
  });
  test('unrelated accounts cannot read or trade another round or replay its receipts; financial outputs omit private content', async () => {
    const key = randomUUID(), p = await preview(trade('buy', '10'));
    const result = await service.confirm(actor, p.previewId, key);
    if (result.status !== 'filled') throw new Error('Expected fill');
    const stranger = await pg.actor();
    await expect(service.portfolioResult(stranger, roundId)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(service.history(stranger, roundId, {})).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(service.receipt(stranger, result.receipt.receiptId)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(service.confirm(stranger, p.previewId, key)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(service.createPreview(stranger, roundId, trade('buy', '1'))).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const history = await service.history(actor, roundId, {}), portfolio = await service.portfolioResult(actor, roundId);
    for (const response of [result.receipt, history, portfolio]) expect(JSON.stringify(response)).not.toMatch(/privateContent|FICTIONAL private|"reason"|"note"|"ownerId"/);
  });
  test('cursor history pages keep original facts and do not include private content', async () => {
    await fill(trade('buy', '10')); await fill(trade('buy', '10')); await fill(trade('sell', '5'));
    const first = await service.history(actor, roundId, { limit: 2 });
    expect(first.receipts).toHaveLength(2); expect(first.nextCursor).not.toBeNull();
    const second = await service.history(actor, roundId, { limit: 2, cursor: first.nextCursor });
    expect(second.receipts).toHaveLength(1); expect(second.nextCursor).toBeNull();
    expect(new Set([...first.receipts, ...second.receipts].map((r) => r.receiptId)).size).toBe(3);
  });
  test('tiny fractional units and nonzero rounding residuals persist exactly in NUMERIC; full close leaves no units/basis', async () => {
    runtime.setPrice('bitcoin', '98321.123456');
    const bought = await fill(trade('buy', '0.01'));
    expect(bought.roundingResidualUsd).not.toBe('0');
    const reconciled = await pg.database.pool!.query<{ reconciled: boolean }>('select amount_usd = units * accepted_price + rounding_residual_usd as reconciled from fills where id=$1', [bought.receiptId]);
    expect(reconciled.rows[0]?.reconciled).toBe(true);
    runtime.setPrice('bitcoin', '100000');
    const sold = await fill(trade('sell', '0.01', 'bitcoin', true));
    expect(sold.units).toBe(bought.units);
    expect((await state()).held[0]).toMatchObject({ units: '0', remainingBasisUsd: '0' });
    expect((await state()).round?.cash).toBe('100');
  });
  test('repeated partial sale basis and exact close reconcile in PostgreSQL, not just in memory', async () => {
    runtime.setPrice('bitcoin', '3'); await fill(trade('buy', '10'));
    for (let i = 0; i < 3; i++) await fill(trade('sell', '1'));
    // Three upward-rounded one-dollar sales leave a $6.99 cent-floor close.
    const closed = await fill(trade('sell', '6.99', 'bitcoin', true));
    expect(closed.resultingCash).toBe('99.99');
    const s = await state(); expect(s.held[0]).toMatchObject({ units: '0', remainingBasisUsd: '0', realizedPnlUsd: '-0.01' });
    const result = await pg.database.pool!.query<{ basis_reconciles: boolean; cash: string }>('select (select sum(basis_removed_usd) = 10 from fills where round_id=$1) as basis_reconciles, (select sum(delta_usd) from cash_journal where round_id=$1)::text as cash', [roundId]);
    expect(result.rows[0]?.basis_reconciles).toBe(true);
    expect(result.rows[0]?.cash).toBe('99.99');
  });
  test('Fastify injection: only TEST bootstrap provides identity/fixture policy, owner endpoints persist actual PostgreSQL state', async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AppConfig).useValue({ value: parseConfig({ NODE_ENV: 'test', ALLOWED_ORIGINS: 'https://fledge.example' }) })
      .overrideProvider(Database).useValue({ requireDb: () => pg.db, ready: () => pg.database.ready() })
      .overrideProvider(IdentityVerifier).useValue({ verify: async () => ({ accountId: actor }) })
      .overrideProvider(TradingRuntime).useValue(runtime)
      .overrideProvider(Clock).useValue(clock).compile();
    const app = module.createNestApplication<NestFastifyApplication>(createAdapter(), { logger: false });
    await configureApp(app);
    try {
      const body = { ...trade('buy', '10') };
      const headers = { origin: 'https://fledge.example' };
      const staleTab = await app.inject({ method: 'POST', url: `/api/v1/rounds/${roundId}/trade-previews`, headers: { ...headers, 'x-practice-account': randomUUID() }, payload: body });
      expect(staleTab.statusCode).toBe(401);
      expect(runtime.fetchCount).toBe(0);
      const p = await app.inject({ method: 'POST', url: `/api/v1/rounds/${roundId}/trade-previews`, headers, payload: body });
      expect(p.statusCode).toBe(201);
      const id = p.json().previewId, key = randomUUID();
      const request = { method: 'POST' as const, url: `/api/v1/trade-previews/${id}/confirm`, headers: { ...headers, 'idempotency-key': key }, payload: { contractVersion: '1' } };
      const filled = await app.inject(request), replay = await app.inject(request);
      expect(filled.statusCode).toBe(201); expect(replay.json()).toEqual(filled.json());
      expect(filled.json()).toMatchObject({ units: '2', resultingCash: '90' });
      const invalid = await app.inject({ ...request, payload: { contractVersion: '1', amountUsd: '999', acceptedPrice: '0.01' } });
      expect(invalid.statusCode).toBe(400);
      const foreign = (await service.createRound(await pg.actor(), { contractVersion: '1', startingCash: '25' })).roundId;
      expect((await app.inject(`/api/v1/rounds/${foreign}/portfolio`)).statusCode).toBe(404);
      expect((await app.inject('/health/ready')).statusCode).toBe(200);
    } finally { await app.close(); }
  });

  test('signed-in paper buys and full closes persist for all 24 new registered markets', async () => {
    const originals = (await pg.db.select().from(instruments)).filter(row => phase9PracticeMarkets.some(id => row.id === id));
    const upstream = jest.spyOn(globalThis, 'fetch').mockImplementation(async input => {
      const params = new URL(String(input)).searchParams;
      const keys = (params.get('ids') ?? params.get('contract_addresses'))!.split(',');
      return Response.json(Object.fromEntries(keys.map(key => [key, { usd: '0.000125', last_updated_at: Math.floor(Date.now() / 1000) }])));
    });
    try {
      for (const id of phase9PracticeMarkets) {
        const metadata = approval(candidates.find(c => c.id === id)!)!;
        await pg.db.update(instruments).set({ metadata, validationStatus: 'validated', tradeEnabled: true }).where(eq(instruments.id, id));
      }
      const market = new MarketService({ value: parseConfig({ NODE_ENV: 'test', COINGECKO_PRO_API_KEY: 'fixture' }) }, pg.database);
      const paper = new TradingService(pg.database, new TradingRuntime(market), new Clock());
      const owner = await pg.actor();
      const { roundId: id } = await paper.createRound(owner, { contractVersion: '1', startingCash: '100' });
      for (const action of ['buy', 'sell'] as const) for (const instrumentId of phase9PracticeMarkets) {
        const command = action === 'buy' ? trade('buy', '1', instrumentId) : { contractVersion: '1', action, instrumentId, closePosition: true };
        const draft = await paper.createPreview(owner, id, command);
        if (draft.status !== 'ready') throw new Error('Expected preview');
        expect(await paper.confirm(owner, draft.preview.previewId, randomUUID())).toMatchObject({ status: 'filled',
          receipt: { instrumentId, action, units: '8000', snapshot: practiceSource(instrumentId) } });
      }
      const history = await paper.history(owner, id, { limit: 100 });
      expect(history.receipts).toHaveLength(48);
      expect(history.receipts.at(-1)?.resultingCash).toBe('100');
    } finally {
      upstream.mockRestore();
      for (const row of originals) await pg.db.update(instruments).set(row).where(eq(instruments.id, row.id));
    }
  }, 30000);

  test('paper policy with mocked HTTP: late revocation blocks public quotes and locked confirmations; exact dust settles in NUMERIC', async () => {
    const coin = candidates.find(c => c.id === 'bitcoin')!;
    const [original] = await pg.db.select().from(instruments).where(eq(instruments.id, coin.id));
    const register = (tradeEnabled: boolean) => pg.db.update(instruments).set({ metadata: approval(coin)!, validationStatus: 'validated', tradeEnabled }).where(eq(instruments.id, coin.id));
    const upstream = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ bitcoin: { usd: 3, last_updated_at: Math.floor(Date.now() / 1000) } }));
    const market = () => new MarketService({ value: parseConfig({ NODE_ENV: 'test', COINGECKO_PRO_API_KEY: 'fixture' }) }, pg.database);
    try {
      await register(true);
      const owner = await pg.actor(), liveClock = new Clock();
      const paper = new TradingService(pg.database, new TradingRuntime(market()), liveClock);
      const { roundId: id } = await paper.createRound(owner, { contractVersion: '1', startingCash: '100' });
      const draft = await paper.createPreview(owner, id, trade('buy', '0.01'));
      if (draft.status !== 'ready') throw new Error('Expected preview');
      const disableDuringFetch = async () => {
        await register(false);
        return Response.json({ bitcoin: { usd: 3, last_updated_at: Math.floor(Date.now() / 1000) } });
      };
      upstream.mockImplementationOnce(disableDuringFetch);
      expect(await market().price('bitcoin')).toMatchObject({ tradeEnabled: false, valuationEnabled: true });
      await register(true);
      upstream.mockImplementationOnce(disableDuringFetch);
      const competing = new TradingService(pg.database, new TradingRuntime(market()), liveClock);
      await expect(competing.confirm(owner, draft.preview.previewId, randomUUID())).rejects.toMatchObject({ code: 'SOURCE_NOT_VALIDATED' });
      expect((await paper.history(owner, id, {})).receipts).toHaveLength(0);
      await register(true);
      const fresh = await paper.createPreview(owner, id, trade('buy', '0.01'));
      if (fresh.status !== 'ready') throw new Error('Expected new preview');
      await paper.confirm(owner, fresh.preview.previewId, randomUUID());
      const exit = await paper.createPreview(owner, id, { contractVersion: '1', action: 'sell', instrumentId: coin.id, closePosition: true });
      if (exit.status !== 'ready') throw new Error('Expected close');
      expect(await paper.confirm(owner, exit.preview.previewId, randomUUID())).toMatchObject({ receipt: { amountUsd: '0.009999999999999999', resultingCash: '99.999999999999999999' } });
      const history = await paper.history(owner, id, { order: 'newest', limit: 1 });
      expect(history.receipts[0]?.action).toBe('sell');
      expect((await paper.history(owner, id, { order: 'newest', cursor: history.nextCursor })).receipts.map(r => r.action)).toEqual(['buy']);
      const { rows } = await pg.database.pool!.query(`select r.cash = (select sum(delta_usd) from cash_journal where round_id=r.id) as journal,
        p.units=0 and p.remaining_basis_usd=0 and p.realized_pnl_usd=r.cash-r.starting_cash as closed
        from rounds r join positions p on r.id=p.round_id where r.id=$1`, [id]);
      expect(rows).toEqual([{ journal: true, closed: true }]);
    } finally {
      upstream.mockRestore();
      await pg.db.update(instruments).set({ metadata: original!.metadata, validationStatus: original!.validationStatus, tradeEnabled: original!.tradeEnabled }).where(eq(instruments.id, coin.id));
    }
  });
});
