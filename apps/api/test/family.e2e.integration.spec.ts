import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { familyLesson, parentDashboard, profileSchema, type AccountState } from '@fledge/contracts';
import { AppModule } from '../src/app.module';
import { configureApp, createAdapter } from '../src/bootstrap';
import { AppConfig, parseConfig } from '../src/platform/config';
import { familyInvitations } from '../src/platform/schema';
import type { ReplayBuyQuote } from '../src/modules/replay/lesson-math';
import type { GuidedLessonView as Lesson } from '../src/modules/replay/replay-responses';
import { client, json, origin } from './support/http-client';
import { isolatedPostgres, type IsolatedPostgres } from './support/postgres';

const family = '/api/v1/family';
const dashboard = '/api/v1/parent/dashboard';
const decisionDate = '2026-12-06';
type Browser = ReturnType<typeof client>;
type Link = { id: string; limitPercent: string; guardian: { accountId: string }; learner: { accountId: string }; endedAt: string | null };
type Invitation = { invitation: { id: string; limitPercent: string; expiresAt: string }; token: string };
type Dashboard = { linkedLearners: Link[]; openInvitations: { id: string }[]; pendingRequests: unknown[] };

async function error(response: Response, status: number, code: string) {
  const requestId = response.headers.get('x-request-id');
  expect(requestId).toBeTruthy();
  expect(await json(response, status)).toMatchObject({ code, requestId });
}

describe('signed-in family pairing and guardian decisions over loopback HTTP', () => {
  let pg: IsolatedPostgres, app: NestFastifyApplication, api: string;

  beforeEach(async () => {
    // Each case has its own migration schema, accounts, cookies and rate-limit counters.
    pg = await isolatedPostgres();
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AppConfig).useValue({ value: parseConfig({
        NODE_ENV: 'test', DATABASE_URL: pg.config.value.DATABASE_URL, ALLOWED_ORIGINS: origin,
      }) }).compile();
    app = module.createNestApplication<NestFastifyApplication>(createAdapter(), { logger: false });
    await configureApp(app);
    await app.listen(0, '127.0.0.1');
    api = await app.getUrl();
  });
  afterEach(async () => {
    try { await app?.close(); }
    finally { await pg?.close(); }
  });

  async function register(role?: 'teen' | 'parent') {
    const send = client(api);
    const credentials = { email: `family-${randomUUID()}@example.invalid`, password: `Fictional family password ${randomUUID()}` };
    const reply = await send('/auth/sign-up', role ? { ...credentials, role } : credentials);
    expect(reply.headers.getSetCookie()[0]).toMatch(/^fledge_session=.*; HttpOnly\b/i);
    const account = await json<AccountState>(reply, 201);
    expect(account).toMatchObject({ contractVersion: '1', accountId: expect.any(String), activeRoundId: null, role: role ?? 'teen' });
    return { send, credentials, account };
  }

  const newInvite = async (parent: Browser, limitPercent?: string) =>
    json<Invitation>(await parent(`${family}/invitations`, limitPercent ? { limitPercent } : {}), 201);

  function acceptBody(invite: Invitation) {
    return { token: invite.token, invitationId: invite.invitation.id, confirmed: true };
  }

  async function link(parent: Browser, teen: Browser, limitPercent?: string) {
    const invite = await newInvite(parent, limitPercent);
    const preview = await json<{ invitation: { id: string; limitPercent: string } }>(
      await teen(`${family}/invitations/preview`, { token: invite.token })
    );
    expect(preview.invitation).toEqual(invite.invitation);
    const accepted = await json<{ link: Link }>(await teen(`${family}/invitations/accept`, acceptBody(invite)));
    expect(accepted.link).toMatchObject({ limitPercent: limitPercent ?? '25', endedAt: null });
    return accepted.link;
  }

  test('sign-up and restore distinguish the parent and teen home; choosing a parent home grants no family relationship', async () => {
    const [parent, teen] = await Promise.all([register('parent'), register()]);
    expect(parent.account.accountId).not.toBe(teen.account.accountId);
    expect(await json(await parent.send('/auth/me'))).toEqual(parent.account);
    expect(await json(await teen.send('/auth/me'))).toEqual(teen.account);
    const anonymous = client(api);
    await error(await anonymous(dashboard), 401, 'AUTH_REQUIRED');
    await error(await anonymous('/auth/sign-up', { email: 'invalid-role@example.invalid', password: 'Fictional only password!', role: 'guardian' }), 400, 'VALIDATION_ERROR');
    await error(await teen.send(`${family}/invitations`, {}), 403, 'FAMILY_PARENT_REQUIRED');
    expect(await json(await parent.send(dashboard))).toMatchObject({ linkedLearners: [], pendingRequests: [], openInvitations: [] });
    const changed = await json(await teen.send('/auth/me', { role: 'parent' }, undefined, 'PATCH'));
    expect(changed).toMatchObject({ accountId: teen.account.accountId, role: 'parent' });
    expect(await json(await teen.send('/auth/me'))).toEqual(changed);
    expect(await json(await teen.send(dashboard))).toMatchObject({ linkedLearners: [], pendingRequests: [] });
    const invitation = await newInvite(teen.send);
    expect(invitation.invitation.limitPercent).toBe('25');
  });

  test('profile counts follow consent and unlink, while switching views preserves only existing relationship permissions', async () => {
    const [parent, teen, sibling] = await Promise.all([register('parent'), register(), register()]);
    const profile = async (send: Browser) => profileSchema.parse(await json(await send('/api/v1/auth/profile')));
    const invite = await newInvite(parent.send);
    await json(await teen.send(`${family}/invitations/preview`, { token: invite.token }));
    expect(await profile(parent.send)).toMatchObject({ linkedLearners: 0, openInvitations: 1, nextExpiry: invite.invitation.expiresAt });
    expect(await profile(teen.send)).toMatchObject({ hasParent: false, openInvitations: 0, nextExpiry: null });
    const { link: accepted } = await json<{ link: Link }>(await teen.send(`${family}/invitations/accept`, acceptBody(invite)));
    const second = await link(parent.send, sibling.send, '28');
    await json(await parent.send('/auth/me', { role: 'teen' }, undefined, 'PATCH'));
    await json(await teen.send('/auth/me', { role: 'parent' }, undefined, 'PATCH'));
    await error(await parent.send(`${family}/invitations`, {}), 403, 'FAMILY_PARENT_REQUIRED');
    const summary = await profile(parent.send);
    expect(summary).toEqual({ email: parent.credentials.email, accountId: parent.account.accountId, hasParent: false,
      linkedLearners: 2, openInvitations: 0, nextExpiry: null, archivedLessons: 0, lastLinkEndedAt: null });
    expect(await profile(teen.send)).toMatchObject({ hasParent: true, linkedLearners: 0 });
    expect(parentDashboard.parse(await json(await teen.send(dashboard))).linkedLearners).toEqual([]);
    const lesson = `${family}/links/${accepted.id}/lesson`;
    expect(familyLesson.parse(await json(await parent.send(lesson))).role).toBe('guardian');
    expect(familyLesson.parse(await json(await teen.send(lesson))).role).toBe('learner');
    await error(await teen.send(`${family}/links/${second.id}/lesson`), 404, 'FAMILY_LINK_NOT_FOUND');
    await error(await parent.send(`${lesson}/actions`, { type: 'keep-cash', expectedVersion: 0 }), 403, 'FAMILY_ROLE_REQUIRED');
    const ended = await json<{ endedAt: string }>(await parent.send(`${family}/links/${accepted.id}/unlink`, { confirmed: true }));
    expect(await profile(parent.send)).toEqual({ ...summary, linkedLearners: 1, lastLinkEndedAt: ended.endedAt });
    expect(await profile(teen.send)).toMatchObject({ hasParent: false, archivedLessons: 1 });
    expect(await profile(sibling.send)).toMatchObject({ hasParent: true, archivedLessons: 0 });
    await error(await parent.send(lesson), 404, 'FAMILY_LINK_NOT_FOUND');
  });

  test('the teen reviews the actual terms, the parent reviews a pending buy and only the teen spends once', async () => {
    const [parent, teen, stranger] = await Promise.all([register('parent'), register('teen'), register('parent')]);
    const invite = await newInvite(parent.send, '26');
    expect(invite.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const visitor = client(api);
    await error(await visitor(`${family}/invitations/preview`, { token: invite.token }), 401, 'AUTH_REQUIRED');
    await error(await visitor(`${family}/invitations/accept`, acceptBody(invite)), 401, 'AUTH_REQUIRED');
    const review = await json(await teen.send(`${family}/invitations/preview`, { token: invite.token }));
    expect(review).toMatchObject({
      guardian: { accountId: parent.account.accountId, email: parent.credentials.email },
      invitation: { id: invite.invitation.id, limitPercent: '26' },
      terms: { limitPercent: '26', startingCashUsd: '100', openingBuyUsd: '20' },
      visibility: { learnerSeesGuardianEmail: true, guardianSeesLearnerEmailAfterAcceptance: true },
    });
    expect(await json(await teen.send(family))).toMatchObject({ asLearner: [], asGuardian: [] });
    const before = await json<Dashboard>(await parent.send(dashboard));
    expect(before.openInvitations).toEqual([expect.objectContaining({ id: invite.invitation.id })]);
    expect(before.linkedLearners).toEqual([]);
    expect(JSON.stringify(before)).not.toContain(invite.token);
    await error(await teen.send(`${family}/invitations/accept`, { token: invite.token, invitationId: invite.invitation.id }), 400, 'VALIDATION_ERROR');
    const { link: connected } = await json<{ link: Link }>(await teen.send(`${family}/invitations/accept`, acceptBody(invite)));
    expect(connected).toMatchObject({
      limitPercent: '26', guardian: { accountId: parent.account.accountId }, learner: { accountId: teen.account.accountId },
    });
    const path = `${family}/links/${connected.id}/lesson`;
    const actions = `${path}/actions`;
    const restoredParent = client(api);
    expect(await json(await restoredParent('/auth/sign-in', parent.credentials))).toEqual(parent.account);
    expect(await json(await restoredParent(dashboard))).toMatchObject({ linkedLearners: [expect.objectContaining({ id: connected.id })] });
    const opening = await json<Lesson>(await teen.send(path));
    expect(opening).toMatchObject({ role: 'learner', version: 0, limitPercent: '26', request: null, outcome: null });
    await error(await client(api)(path), 401, 'AUTH_REQUIRED');
    await error(await stranger.send(path), 404, 'FAMILY_LINK_NOT_FOUND');
    await error(await stranger.send(actions, { type: 'keep-cash', expectedVersion: 0 }), 404, 'FAMILY_LINK_NOT_FOUND');
    const amount = '5.00';
    const preview = await json<ReplayBuyQuote>(await teen.send(`${path}/preview?date=${decisionDate}&amountUsd=${amount}`));
    expect(preview).toMatchObject({ allowed: false, reason: 'MAX_ALLOCATION', limitPercent: '26', maxAllowedBuyUsd: '3.54' });
    const pending = await json<Lesson>(await teen.send(actions, {
      type: 'request-exception', expectedVersion: opening.version, amountUsd: amount, sharedMessage: 'Can we discuss this paper purchase?',
    }));
    const requestId = pending.request!.id;
    const waiting = await json<Dashboard>(await restoredParent(dashboard));
    expect(waiting.pendingRequests).toEqual([expect.objectContaining({
      linkId: connected.id, learner: expect.objectContaining({ accountId: teen.account.accountId }),
      request: expect.objectContaining({ id: requestId, status: 'pending', sharedMessage: 'Can we discuss this paper purchase?' }),
      projectedPortfolio: preview.after,
    })]);
    expect(waiting.linkedLearners).toEqual([expect.objectContaining({ id: connected.id, portfolio: opening.portfolio, outcomeType: null })]);
    const decline = { type: 'decide', expectedVersion: pending.version, requestId, decision: 'decline' };
    await error(await teen.send(actions, decline), 403, 'FAMILY_ROLE_REQUIRED');
    const declined = await json<Lesson>(await restoredParent(actions, decline));
    expect(declined).toMatchObject({ role: 'guardian', request: { status: 'declined' }, outcome: null, portfolio: opening.portfolio });

    const quoted = await json<ReplayBuyQuote>(await teen.send(`${path}/preview?amountUsd=4.00`));
    const revised = await json<Lesson>(await teen.send(actions, { type: 'request-exception', expectedVersion: declined.version, amountUsd: quoted.amountUsd }));
    const approval = { type: 'decide', expectedVersion: revised.version, requestId: revised.request!.id, decision: 'approve' };
    const approved = await json<Lesson>(await restoredParent(actions, approval));
    expect(approved).toMatchObject({ request: { status: 'approved', maximumAmountUsd: '4.00' }, outcome: null, portfolio: opening.portfolio });
    const privateContent = { reason: 'learn', note: 'Learner-only reasoning about the size of this position.' };
    const buy = {
      type: 'confirm-buy', expectedVersion: approved.version, date: quoted.date,
      amountUsd: quoted.amountUsd, acceptedPriceUsd: quoted.priceUsd, exceptionId: revised.request!.id, privateContent,
    };
    await error(await restoredParent(actions, buy), 403, 'FAMILY_ROLE_REQUIRED');
    await error(await teen.send(actions, { ...buy, amountUsd: '4.01' }), 409, 'EXCEPTION_REQUIRED');
    const commit = async () => json<Lesson>(await teen.send(actions, buy));
    const [filled, duplicate] = await Promise.all([commit(), commit()]);
    expect(duplicate).toEqual(filled);
    expect(filled).toMatchObject({
      version: approved.version + 1, request: { status: 'consumed' }, privateContent,
      outcome: { type: 'paper-buy', receipt: { id: expect.any(String), simulated: true, amountUsd: '4.00', appliedExceptionId: revised.request!.id } },
    });
    expect(Number(filled.portfolio.cashUsd)).toBe(76);
    await error(await restoredParent(actions, buy), 403, 'FAMILY_ROLE_REQUIRED');
    await error(await teen.send(actions, { type: 'keep-cash', expectedVersion: approved.version }), 409, 'GUIDED_LESSON_CHANGED');
    const restoredTeen = client(api);
    expect(await json(await restoredTeen('/auth/sign-in', teen.credentials))).toEqual(teen.account);
    expect(await json(await restoredTeen(path))).toEqual(filled);
    const guardianView = await json<Lesson>(await restoredParent(path));
    expect(familyLesson.parse(filled)).toMatchObject({ role: 'learner', privateContent });
    expect(familyLesson.parse(guardianView).role).toBe('guardian');
    expect(familyLesson.safeParse({ ...guardianView, privateContent }).success).toBe(false);
    expect(guardianView).toMatchObject({ role: 'guardian', outcome: filled.outcome, portfolio: filled.portfolio });
    expect(guardianView).not.toHaveProperty('privateContent');
    const finalHome = await json<Dashboard>(await restoredParent(dashboard));
    expect(finalHome.pendingRequests).toEqual([]);
    expect(finalHome.linkedLearners).toEqual([expect.objectContaining({
      id: connected.id, portfolio: filled.portfolio, outcomeType: 'paper-buy', request: expect.objectContaining({ status: 'consumed' }),
    })]);
    expect(JSON.stringify([guardianView, finalHome])).not.toContain(privateContent.note);
    const unrelated = await json<Dashboard>(await stranger.send(dashboard));
    expect(unrelated.linkedLearners).toEqual([]);
    expect(JSON.stringify(unrelated)).not.toContain(teen.credentials.email);
  });

  test('an invitation identifies one actual offer and cannot be redeemed twice, after expiry, or for oneself', async () => {
    const [parent, teen, secondParent] = await Promise.all([register('parent'), register('teen'), register('parent')]);
    const invite = await newInvite(parent.send);
    const accept = `${family}/invitations/accept`;
    await error(await parent.send(accept, acceptBody(invite)), 409, 'FAMILY_SELF_LINK');
    await error(await teen.send(accept, { ...acceptBody(invite), invitationId: randomUUID() }), 404, 'FAMILY_INVITATION_UNAVAILABLE');
    const replies = await Promise.all([teen.send(accept, acceptBody(invite)), teen.send(accept, acceptBody(invite))]);
    expect(replies.map((r) => r.status).sort()).toEqual([200, 404]);
    await error(replies.find((r) => r.status === 404)!, 404, 'FAMILY_INVITATION_UNAVAILABLE');
    const membership = await json<{ asLearner: Link[] }>(await teen.send(family));
    expect(membership.asLearner).toHaveLength(1);
    expect(membership.asLearner[0]!.guardian.accountId).toBe(parent.account.accountId);
    const replacement = await newInvite(secondParent.send);
    await error(await teen.send(accept, acceptBody(replacement)), 409, 'FAMILY_ALREADY_LINKED');
    await error(await parent.send(`${family}/invitations/${replacement.invitation.id}/cancel`, { confirmed: true }), 404, 'FAMILY_INVITATION_UNAVAILABLE');
    await json(await secondParent.send(`${family}/invitations/${replacement.invitation.id}/cancel`, { confirmed: true }));
    await error(await teen.send(`${family}/invitations/preview`, { token: replacement.token }), 404, 'FAMILY_INVITATION_UNAVAILABLE');
    const expired = await newInvite(secondParent.send);
    // Age the single invitation in this test schema while exercising real application time.
    const [backdated] = await pg.db.update(familyInvitations).set({
      createdAt: new Date('2000-01-01T00:00:00.000Z'), expiresAt: new Date('2000-01-04T00:00:00.000Z'),
    }).where(eq(familyInvitations.id, expired.invitation.id)).returning({ id: familyInvitations.id });
    expect(backdated?.id).toBe(expired.invitation.id);
    expect(await json(await secondParent.send('/auth/profile'))).toMatchObject({ openInvitations: 0, nextExpiry: null });
    await error(await teen.send(`${family}/invitations/preview`, { token: expired.token }), 404, 'FAMILY_INVITATION_UNAVAILABLE');
    await error(await teen.send(accept, acceptBody(expired)), 404, 'FAMILY_INVITATION_UNAVAILABLE');
  });

  test('unlinking revokes an unused approval and preserves the teen archive without affecting another linked learner', async () => {
    const [parent, teen, sibling] = await Promise.all([register('parent'), register('teen'), register('teen')]);
    const strict = await link(parent.send, teen.send, '25');
    const flexible = await link(parent.send, sibling.send, '28');
    const path = `${family}/links/${strict.id}/lesson`, otherPath = `${family}/links/${flexible.id}/lesson`;
    const strictBuy = await json<ReplayBuyQuote>(await teen.send(`${path}/preview?amountUsd=5.00`));
    const independent = await json<ReplayBuyQuote>(await sibling.send(`${otherPath}/preview?amountUsd=5.00`));
    expect(strictBuy).toMatchObject({ allowed: false, maxAllowedBuyUsd: '2.51' });
    expect(independent).toMatchObject({ allowed: true, limitPercent: '28' });
    await error(await sibling.send(path), 404, 'FAMILY_LINK_NOT_FOUND');
    const asked = await json<Lesson>(await teen.send(`${path}/actions`, { type: 'request-exception', expectedVersion: 0, amountUsd: strictBuy.amountUsd }));
    const decision = { type: 'decide', expectedVersion: asked.version, requestId: asked.request!.id, decision: 'approve' };
    const approved = await json<Lesson>(await parent.send(`${path}/actions`, decision));
    const ended = await json<{ endedAt: string }>(await teen.send(`${family}/links/${strict.id}/unlink`, { confirmed: true }));
    expect(ended.endedAt).toBeTruthy();
    await error(await parent.send(path), 404, 'FAMILY_LINK_NOT_FOUND');
    await error(await parent.send(`${path}/actions`, decision), 404, 'FAMILY_LINK_NOT_FOUND');
    await error(await teen.send(`${path}/preview?amountUsd=5.00`), 404, 'FAMILY_LINK_NOT_FOUND');
    await error(await teen.send(`${path}/actions`, {
      type: 'confirm-buy', expectedVersion: approved.version, date: strictBuy.date, amountUsd: strictBuy.amountUsd,
      acceptedPriceUsd: strictBuy.priceUsd, exceptionId: asked.request!.id, privateContent: { reason: 'learn' },
    }), 404, 'FAMILY_LINK_NOT_FOUND');
    const archive = await json<Lesson>(await teen.send(path));
    expect(archive).toMatchObject({ role: 'learner', endedAt: ended.endedAt, request: { status: 'cancelled' }, outcome: null, portfolio: approved.portfolio });
    const parentHome = await json<Dashboard>(await parent.send(dashboard));
    expect(parentHome.linkedLearners).toEqual([expect.objectContaining({ id: flexible.id })]);
    expect(JSON.stringify(parentHome)).not.toContain(teen.credentials.email);
    expect(await json(await teen.send(family))).toMatchObject({ asLearner: [], archived: [expect.objectContaining({ id: strict.id })] });
    const siblingBuy = await json<Lesson>(await sibling.send(`${otherPath}/actions`, {
      type: 'confirm-buy', expectedVersion: 0, date: independent.date, amountUsd: independent.amountUsd,
      acceptedPriceUsd: independent.priceUsd, privateContent: { reason: 'diversify' },
    }));
    expect(siblingBuy.outcome).toMatchObject({ type: 'paper-buy', receipt: { appliedExceptionId: null } });
    expect(Number(siblingBuy.portfolio.cashUsd)).toBe(75);
  });
});
