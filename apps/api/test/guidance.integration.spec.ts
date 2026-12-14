import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { guidedOffer, restrictionSchema, type GuidedTerms, type TradeCommand } from '@fledge/contracts';
import { accountCredentials, accounts, cashJournal, exceptions, fills, learningContent, positions, previews } from '../src/platform/schema';
import { ApiError } from '../src/platform/errors';
import { FamilyService } from '../src/modules/family/family.service';
import { GuidedLessonService } from '../src/modules/family/guided-lesson.service';
import { GuidanceService } from '../src/modules/family/guidance.service';
import { RoundsService } from '../src/modules/rounds/rounds.service';
import { TradingService } from '../src/modules/trading/trading.service';
import { FixtureClock, FixtureRuntime, trade } from './support/fixtures';
import { isolatedPostgres, type IsolatedPostgres } from './support/postgres';

const terms: GuidedTerms = { mode: 'guided-v1', startingCash: '100', exceptions: true,
  rules: { maxBuyUsd: '15', maxAllocationPercent: '25', allowlist: ['solana','bitcoin'], lossThresholdUsd: '10' } };
const day = 86400000;
let pg: IsolatedPostgres, api: FamilyService, trading: TradingService, lifecycle: RoundsService, guidance: GuidanceService;
let clock: FixtureClock, runtime: FixtureRuntime, parent: string, teen: string;
beforeAll(async () => { pg = await isolatedPostgres(); });
afterAll(async () => { await pg?.close(); });
async function person(role: 'parent' | 'teen') {
  const id = await pg.actor(), now = clock.now();
  await pg.db.update(accounts).set({ role }).where(eq(accounts.id, id));
  await pg.db.insert(accountCredentials).values({ accountId: id, email: `${id}@example.invalid`, passwordHash: 'unused', createdAt: now, updatedAt: now });
  return id;
}
beforeEach(async () => {
  clock = new FixtureClock(); runtime = new FixtureRuntime();
  for (const asset of ['solana','bitcoin','ethereum'] as const) runtime.setPrice(asset, '5');
  trading = new TradingService(pg.database, runtime, clock); lifecycle = new RoundsService(pg.database, runtime, clock);
  api = new FamilyService(pg.database, clock, runtime, lifecycle);
  guidance = new GuidanceService(pg.database, runtime, clock, lifecycle, trading);
  parent = await person('parent'); teen = await person('teen');
});
async function link(settings = terms, learner = teen, upgradeLinkId?: string) {
  const offer = await api.invite(parent, '25', { terms: settings, upgradeLinkId });
  const review = guidedOffer.parse(await api.preview(learner, offer.token));
  const { link } = await api.accept(learner, offer.token, offer.invitation.id, review.consent);
  const { roundId, revision } = link.guided!;
  return { id: link.id, roundId, revision };
}
type Scope = Awaited<ReturnType<typeof link>>;
const buy = (amount: string, approvalId?: string) => ({ ...trade('buy', amount, 'solana'), approvalId });
async function preview(round: string, command: TradeCommand) {
  const result = await trading.createPreview(teen, round, command);
  if (result.status !== 'ready') throw new Error('not ready');
  return result.preview.previewId;
}
async function execute(round: string, command: TradeCommand) {
  return trading.confirm(teen, await preview(round, command), randomUUID());
}
async function impact(round: string, command: TradeCommand) {
  try { await preview(round, command); }
  catch (err) { if (err instanceof ApiError) return restrictionSchema.parse(err.details?.impact); throw err; }
  throw new Error('expected restriction');
}
async function request(s: Scope, amount = '20') {
  const { instrumentId, amountUsd, breaches, roundId, stateVersion, ruleVersion } = await impact(s.roundId, buy(amount));
  return (await trading.ask(teen, { instrumentId, amountUsd, breaches, roundId, stateVersion, ruleVersion, sharedMessage: 'Share this' })).requestId;
}
function decide(s: Scope, requestId: string, decision: 'approve' | 'decline' = 'approve') {
  return guidance.act(parent, s.id, { ...s, requestId, type: 'decide', decision });
}
async function approve(s: Scope, amount = '20') {
  const id = await request(s, amount); await decide(s, id); return id;
}
const status = async (id: string) => (await pg.db.select().from(exceptions).where(eq(exceptions.id, id)))[0]!.status;

test('review is private and stale consent fails; preserved basis, receipts, observations, starting cash and fractional holdings', async () => {
  const round = (await trading.createRound(teen, { contractVersion: '1', startingCash: '100' })).roundId;
  const offer = await api.invite(parent,'25',{ terms: { ...terms, startingCash: '50' } });
  const first = guidedOffer.parse(await api.preview(teen, offer.token));
  runtime.setPrice('solana','3');
  await execute(round, buy('35'));
  await lifecycle.observe(teen, round, { contractVersion: '1', expectedStateVersion: 1 }, randomUUID());
  const before = await lifecycle.detail(teen, round), history = await trading.history(teen, round, {});
  const observations = await lifecycle.observationHistory(teen, round, {});
  expect((await api.parentDashboard(parent)).guidedLearners).toEqual([]);
  await expect(api.accept(teen, offer.token, offer.invitation.id, first.consent)).rejects.toMatchObject({ code: 'CONSENT_CHANGED' });
  const review = guidedOffer.parse(await api.preview(teen, offer.token));
  const stale = await preview(round, buy('1'));
  const { link } = await api.accept(teen, offer.token, offer.invitation.id, review.consent);
  expect(link.guided?.roundId).toBe(round);
  const after = await guidance.refresh(parent, link.id);
  expect(after.round).toMatchObject({ cash: '65', startingCash: '100', ruleVersion: 1 });
  expect(after.positions).toMatchObject(before.positions);
  expect(after.receipts).toEqual(history.receipts);
  expect((await lifecycle.observationHistory(teen, round, {})).observations[0]).toEqual(observations.observations[0]);
  expect((await lifecycle.ruleHistory(teen, round, {})).revisions).toHaveLength(2);
  expect(JSON.stringify(after)).not.toMatch(/privateContent|FICTIONAL|notebook|totalXp|choiceId/);
  await expect(trading.confirm(teen, stale, randomUUID())).rejects.toMatchObject({ code: 'PREVIEW_INVALIDATED' });
  await expect(trading.createPreview(parent, round, buy('5'))).rejects.toMatchObject({ status: 404 });
  await expect(lifecycle.reset(teen, round, { contractVersion: '1', expectedStateVersion: 2, confirmed: true, startingCash: '100' }, randomUUID())).rejects.toMatchObject({ code: 'GUIDED_CONTROLS' });
});

test('cent boundary, cash denominator, appreciation, excluded asset and no forced sale', async () => {
  const s = await link();
  await execute(s.roundId, buy('15'));
  expect(await impact(s.roundId, buy('10.01'))).toMatchObject({ totalValue: '100', allocationPercent: '15', resultingAllocationPercent: '25.01', maxAllowedBuyUsd: '10' });
  await execute(s.roundId, buy('10'));
  runtime.setPrice('solana','10');
  expect(await impact(s.roundId, buy('0.01'))).toMatchObject({ maxAllowedBuyUsd: '0', heldUsd: '50', totalValue: '125' });
  expect(await impact(s.roundId, trade('buy','2','ethereum'))).toMatchObject({ canRequest: false, maxAllowedBuyUsd: '0' });
  expect((await guidance.refresh(parent, s.id)).positions[0]?.units).toBe('5');
});

test('one approval, simultaneous decisions, failed late write rollback, identical retry, distinct confirmation and no reuse', async () => {
  const s = await link(), requestId = await request(s);
  const results = await Promise.allSettled([decide(s, requestId), decide(s, requestId)]);
  expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
  const state = await guidance.refresh(parent, s.id);
  expect(state.round.cash).toBe('100'); expect(state.requests[0]).toMatchObject({ sharedMessage: 'Share this', status: 'approved' });
  await expect(preview(s.roundId, buy('21', requestId))).rejects.toMatchObject({ code: 'GUIDANCE_CHANGED' });
  await expect(preview(s.roundId, { ...trade('buy','20'), approvalId: requestId })).rejects.toMatchObject({ code: 'GUIDANCE_CHANGED' });
  const p = await preview(s.roundId, buy('20', requestId)), key = randomUUID();
  const db = pg.database.pool!;
  await db.query(`CREATE FUNCTION fail_result() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test rollback'; END; $$;
    CREATE TRIGGER fail_result BEFORE INSERT ON idempotency FOR EACH ROW EXECUTE FUNCTION fail_result()`);
  try { await expect(trading.confirm(teen,p,key)).rejects.toThrow(); }
  finally { await db.query('DROP TRIGGER fail_result ON idempotency'); }
  expect(await status(requestId)).toBe('approved');
  expect((await lifecycle.detail(teen,s.roundId)).round.cash).toBe('100');
  expect((await pg.db.select().from(previews).where(eq(previews.id,p)))[0]?.consumedAt).toBeNull();
  expect(await pg.db.select().from(positions).where(eq(positions.roundId,s.roundId))).toHaveLength(0);
  const results2 = await Promise.all([trading.confirm(teen,p,key),trading.confirm(teen,p,key)]);
  expect(results2[0]).toEqual(results2[1]);
  expect(results2[0]).toMatchObject({ receipt: { approvalId: requestId, resultingCash: '80' } });
  expect(await status(requestId)).toBe('used');
  expect(await pg.db.select().from(cashJournal).where(eq(cashJournal.roundId,s.roundId))).toHaveLength(2);
  const rows = await pg.db.select().from(fills).where(eq(fills.roundId,s.roundId));
  expect(rows).toHaveLength(1);
  expect(await pg.db.select().from(learningContent).where(eq(learningContent.fillId,rows[0]!.id))).toHaveLength(1);
  await expect(trading.confirm(teen,p,randomUUID())).rejects.toMatchObject({ code: 'PREVIEW_ALREADY_USED' });
  await expect(preview(s.roundId, buy('20',requestId))).rejects.toMatchObject({ code: 'GUIDANCE_CHANGED' });
});

test('approval cannot cover a new breach or a missing quote; pending and approved windows are independent', async () => {
  const s = await link(), first = await request(s);
  clock.millis += day; runtime.setPrice('solana','5',clock.millis);
  await expect(decide(s,first)).rejects.toMatchObject({ code: 'GUIDANCE_CHANGED' });
  const id = await request(s); clock.millis += day - 1; await decide(s,id);
  expect(await status(first)).toBe('expired');
  runtime.setPrice('solana','5',clock.millis);
  await execute(s.roundId,buy('10'));
  await expect(preview(s.roundId,buy('20',id))).rejects.toMatchObject({ code: 'GUIDANCE_CHANGED' });
  delete runtime.data.solana;
  await expect(preview(s.roundId,buy('20',id))).rejects.toMatchObject({ code: 'PRICE_UNAVAILABLE' });
  const view = await guidance.refresh(parent,s.id);
  expect(view.observation?.valuation.status).toBe('incomplete'); expect(view.round.paused).toBe(false);
  clock.millis += day; runtime.setPrice('solana','5',clock.millis);
  expect((await guidance.refresh(teen,s.id)).requests.find(r => r.id === id)?.status).toBe('expired');
});

test('acceptance latches threshold; recovery needs review, sales work and a pause cannot be overridden', async () => {
  const round = (await trading.createRound(teen, { contractVersion: '1', startingCash: '100' })).roundId;
  await execute(round, buy('50')); runtime.setPrice('solana','4');
  const s = await link();
  expect((await lifecycle.detail(teen,round)).round.paused).toBe(true);
  const resume = { ...s, type: 'resume', confirmed: true, expectedStateVersion: 2 } as const;
  await expect(guidance.act(parent,s.id,resume)).rejects.toMatchObject({ code: 'LOSS_THRESHOLD_STILL_BREACHED' });
  runtime.setPrice('solana','5');
  expect((await guidance.refresh(teen,s.id)).round.paused).toBe(true);
  await execute(round,trade('sell','5','solana'));
  await guidance.act(parent,s.id,{ ...resume, expectedStateVersion: 3 });
  const id = await approve(s);
  runtime.setPrice('solana','3');
  expect(await trading.createPreview(teen, round,buy('20',id))).toMatchObject({ code: 'LOSS_PAUSED' });
  expect(await status(id)).toBe('approved');
});

test('a revised agreement defeats a racing confirmation and reset archives the round with pending requests cancelled', async () => {
  const s = await link(), id = await approve(s), p = await preview(s.roundId,buy('20',id));
  runtime.beforeFetch = async () => {
    runtime.beforeFetch = undefined;
    await guidance.act(parent,s.id,{ ...s, type:'rules', confirmed:true, expectedStateVersion:0, terms: { ...terms, startingCash:'50' } });
  };
  await expect(trading.confirm(teen,p,randomUUID())).rejects.toMatchObject({ code:'PREVIEW_INVALIDATED' });
  expect(await status(id)).toBe('invalidated');
  const pending = await request(s);
  await guidance.act(parent,s.id,{ ...s, revision:2, type:'reset', confirmed:true, expectedStateVersion:1 });
  const next = await guidance.refresh(teen,s.id);
  expect(next.roundId).not.toBe(s.roundId); expect(next.round.cash).toBe('50');
  expect((await lifecycle.detail(teen,s.roundId)).round.status).toBe('archived');
  expect(await status(pending)).toBe('cancelled');
});

test('sibling isolation, racing approval/unlink, independent restart, no access after unlink', async () => {
  const s = await link(), other = await person('teen'), sibling = await link({ ...terms, startingCash:'25' }, other);
  await expect(guidance.refresh(other,s.id)).rejects.toMatchObject({ status:404 });
  const id = await request(s);
  await expect(decide(sibling,id)).rejects.toMatchObject({ code:'GUIDANCE_CHANGED' });
  const result = await Promise.allSettled([api.unlink(teen,s.id,s),decide(s,id)]);
  expect(result[0].status).toBe('fulfilled'); expect(await status(id)).toBe('cancelled');
  await expect(guidance.refresh(parent,s.id)).rejects.toMatchObject({ status:404 });
  expect((await guidance.refresh(parent,sibling.id)).round.cash).toBe('25');
  expect((await trading.createRound(teen,{ contractVersion:'1', startingCash:'100' })).roundId).not.toBe(s.roundId);
});

test('upgrading requires the original learner and preserves open RAY requests, archived terms and separate permission', async () => {
  const legacy = await api.invite(parent,'21');
  const { link: old } = await api.accept(teen,legacy.token,legacy.invitation.id);
  const lesson = new GuidedLessonService(pg.database,clock);
  const before = await lesson.act(teen,old.id,{ type:'request-exception', amountUsd:'5.00', expectedVersion:0 });
  await expect(guidance.refresh(parent,old.id)).rejects.toMatchObject({ code:'GUIDANCE_CHANGED' });
  const upgrade = await api.invite(parent,'25',{ terms, upgradeLinkId:old.id });
  await expect(api.preview(await person('teen'),upgrade.token)).rejects.toMatchObject({ status:404 });
  const review = guidedOffer.parse(await api.preview(teen,upgrade.token));
  const { link: accepted } = await api.accept(teen,upgrade.token,upgrade.invitation.id,review.consent);
  expect(accepted.guided?.legacy).toBe(true); expect(await lesson.read(teen,old.id)).toEqual(before);
  await expect(api.unlink(parent,old.id)).rejects.toMatchObject({ code:'GUIDANCE_CHANGED' });
  await api.unlink(teen,old.id,accepted.guided);
  expect((await lesson.read(teen,old.id)).limitPercent).toBe('21');
});

test('spending remains possible while waiting; approval does not reserve cash', async () => {
  const s = await link({ ...terms, startingCash:'25', rules:{ ...terms.rules, maxAllocationPercent:'100' } });
  const id = await request(s);
  await execute(s.roundId,trade('buy','10','bitcoin'));
  await decide(s,id);
  await expect(preview(s.roundId,buy('20',id))).rejects.toMatchObject({ code:'INSUFFICIENT_CASH' });
  expect(await status(id)).toBe('approved');
});
