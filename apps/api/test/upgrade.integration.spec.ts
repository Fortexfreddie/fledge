import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { calculateTrade, noRules } from '@fledge/simulation-core';
import { accountCredentials, accounts, cashJournal, fills, learningContent, observations, positions, rounds, ruleRevisions } from '../src/platform/schema';
import { isolatedPostgres } from './support/postgres';
import { FixtureClock, fixtureSnapshot, TEST_ONLY_FIXTURE_POLICY, trade } from './support/fixtures';

test('actual Phase 1 -> lifecycle/local-auth upgrade preserves fill facts, private content, journal, units, cash and a latched pause', async () => {
  const actor = randomUUID(), roundId = randomUUID(), previewId = randomUUID(), fillId = randomUUID();
  const clock = new FixtureClock(), now = clock.now(), snapshot = fixtureSnapshot();
  const rules = { ...noRules, lossThresholdUsd: '5' };
  const command = trade('buy', '10'), terms = calculateTrade({ startingCash: '100', cash: '100', positions: [], paused: false }, command, snapshot, { bitcoin: snapshot }, rules, now.getTime(), TEST_ONLY_FIXTURE_POLICY);
  const pg = await isolatedPostgres({ afterPhase1: async (database) => {
    expect(await database.ready()).toBe(false); // Phase 2 schema is not ready yet
    const pool = database.pool!;
    await pool.query('insert into accounts (id,issuer,subject,created_at) values ($1,$2,$3,$4)', [actor, 'TEST-ONLY:legacy', actor, now]);
    await pool.query('insert into learner_states (account_id,version) values ($1,3)', [actor]);
    await pool.query('insert into rounds (id,owner_id,starting_cash,cash,paused,state_version,rule_version,rules,policy_version,created_at) values ($1,$2,100,90,true,2,0,$3,$4,$5)', [roundId, actor, JSON.stringify(rules), TEST_ONLY_FIXTURE_POLICY.numeric.version, now]);
    await pool.query('update learner_states set active_round_id=$1 where account_id=$2', [roundId, actor]);
    await pool.query('insert into instruments (id,metadata) values ($1,$2)', ['bitcoin', JSON.stringify({ id: 'bitcoin', validationStatus: 'unvalidated' })]);
    await pool.query('insert into reference_snapshots (id,instrument_id,decimal_price,facts,retrieved_at) values ($1,$2,5,$3,$4)', [snapshot.snapshotId, 'bitcoin', JSON.stringify(snapshot), now]);
    await pool.query('insert into trade_previews (id,owner_id,round_id,snapshot_id,command,terms,round_version,rule_version,learner_version,policy_version,created_at,expires_at,consumed_at) values ($1,$2,$3,$4,$5,$6,0,0,1,$7,$8,$9,$8)', [previewId, actor, roundId, snapshot.snapshotId,
      JSON.stringify({ contractVersion: '1', action: 'buy', instrumentId: 'bitcoin', amountUsd: '10', closePosition: false }), JSON.stringify(terms), TEST_ONLY_FIXTURE_POLICY.numeric.version, now, new Date(now.getTime() + TEST_ONLY_FIXTURE_POLICY.freshness.previewValidityMs)]);
    await pool.query('insert into fills (id,preview_id,round_id,owner_id,instrument_id,snapshot_id,action,amount_usd,units,accepted_price,rounding_residual_usd,basis_removed_usd,realized_pnl_usd,resulting_cash,policy_version,filled_at) values ($1,$2,$3,$4,$5,$6,$7,10,2,5,0,0,0,90,$8,$9)', [fillId, previewId, roundId, actor, 'bitcoin', snapshot.snapshotId, 'buy', TEST_ONLY_FIXTURE_POLICY.numeric.version, now]);
    await pool.query('insert into cash_journal (id,round_id,kind,delta_usd,created_at) values ($1,$2,$3,100,$4)', [randomUUID(), roundId, 'opening', now]);
    await pool.query('insert into cash_journal (id,round_id,fill_id,kind,delta_usd,created_at) values ($1,$2,$3,$4,-10,$5)', [randomUUID(), roundId, fillId, 'buy', now]);
    await pool.query('insert into positions (round_id,instrument_id,unit_basis_version,units,remaining_basis_usd,realized_pnl_usd) values ($1,$2,$3,2,10,0)', [roundId, 'bitcoin', snapshot.unitBasisVersion]);
    await pool.query('insert into learning_content (fill_id,owner_id,content) values ($1,$2,$3)', [fillId, actor, JSON.stringify(command.privateContent)]);
  } });
  try {
    expect(await pg.database.ready()).toBe(true);
    const [round] = await pg.db.select().from(rounds).where(eq(rounds.id, roundId));
    expect(round).toMatchObject({ cash: '90', startingCash: '100', paused: true, pauseReason: 'loss', stateVersion: 2, ruleVersion: 0, rules });
    const [fill] = await pg.db.select().from(fills).where(eq(fills.id, fillId));
    expect(fill).toMatchObject({ units: '2', acceptedPrice: '5', amountUsd: '10', resultingCash: '90' });
    expect(fill?.filledAt.toISOString()).toBe(now.toISOString());
    expect(await pg.db.select().from(positions).where(eq(positions.roundId, roundId))).toMatchObject([{ units: '2', remainingBasisUsd: '10' }]);
    expect(await pg.db.select().from(cashJournal).where(eq(cashJournal.roundId, roundId))).toHaveLength(2);
    expect(await pg.db.select().from(learningContent).where(eq(learningContent.fillId, fillId))).toMatchObject([{ content: command.privateContent }]);
    expect(await pg.db.select().from(ruleRevisions).where(eq(ruleRevisions.roundId, roundId))).toHaveLength(0); // no invented history
    expect(await pg.db.select().from(observations).where(eq(observations.roundId, roundId))).toHaveLength(0);
    expect(await pg.db.select().from(accounts).where(eq(accounts.id, actor))).toHaveLength(1);
    expect((await pg.db.select().from(accounts).where(eq(accounts.id, actor)))[0]).toMatchObject({ issuer: 'TEST-ONLY:legacy', subject: actor });
    expect(await pg.db.select().from(accountCredentials).where(eq(accountCredentials.accountId, actor))).toHaveLength(0); // no guessed identity/password or automatic linking
  } finally { await pg.close(); }
});
