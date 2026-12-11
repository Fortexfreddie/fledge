import { eq } from 'drizzle-orm';
import { FamilyService } from '../src/modules/family/family.service';
import { GuidedLessonService } from '../src/modules/family/guided-lesson.service';
import { hashToken } from '../src/modules/auth/security';
import { getRayReplayQuote } from '../src/modules/replay/ray-market';
import { decisionDate } from '../src/modules/replay/replay-workflow';
import { Clock } from '../src/modules/trading/runtime';
import { accountCredentials, accounts, familyInvitations } from '../src/platform/schema';
import { isolatedPostgres, type IsolatedPostgres } from './support/postgres';

describe('family consent and revocation under competing PostgreSQL writes', () => {
  let pg: IsolatedPostgres, families: FamilyService, lessons: GuidedLessonService;
  beforeAll(async () => {
    pg = await isolatedPostgres();
    const clock = new Clock();
    families = new FamilyService(pg.database, clock);
    lessons = new GuidedLessonService(pg.database, clock);
  });
  afterAll(async () => { await pg?.close(); });

  async function person(role: 'teen' | 'parent') {
    const id = await pg.actor();
    const now = new Date();
    await pg.db.update(accounts).set({ role }).where(eq(accounts.id, id));
    await pg.db.insert(accountCredentials).values({
      accountId: id, email: `${id}@example.invalid`, passwordHash: 'unused-isolated-test-identity', createdAt: now, updatedAt: now
    });
    return id;
  }

  test('one private code cannot be shared into two separate active connections', async () => {
    const [parent, a, b] = await Promise.all([person('parent'), person('teen'), person('teen')]);
    const offered = await families.invite(parent, '25');
    const [stored] = await pg.db.select().from(familyInvitations).where(eq(familyInvitations.id, offered.invitation.id));
    expect(stored?.tokenHash).toBe(hashToken(offered.token));
    expect(JSON.stringify(stored)).not.toContain(offered.token);
    const attempts = await Promise.allSettled([a, b].map((id) => families.accept(id, offered.token, offered.invitation.id)));
    expect(attempts.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(attempts.find((x) => x.status === 'rejected')).toMatchObject({ reason: { code: 'FAMILY_INVITATION_UNAVAILABLE' } });
    const members = await families.parentDashboard(parent);
    expect(members.linkedLearners).toHaveLength(1);
    expect(members.openInvitations).toEqual([]);
  });

  test('racing two guardians preserves their distinct offers and never replaces the winner', async () => {
    const [a, b, firstTeen, secondTeen] = await Promise.all([person('parent'), person('parent'), person('teen'), person('teen')]);
    const offers = await Promise.all([families.invite(a, '18'), families.invite(b, '32')]);
    const attempts = await Promise.allSettled(offers.map((offer) => families.accept(firstTeen, offer.token, offer.invitation.id)));
    const losingIndex = attempts.findIndex((attempt) => attempt.status === 'rejected');
    expect(attempts.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(attempts[losingIndex]).toMatchObject({ reason: { code: 'FAMILY_ALREADY_LINKED' } });
    const other = offers[losingIndex]!;
    const sibling = await families.accept(secondTeen, other.token, other.invitation.id);
    const existing = (await families.family(firstTeen)).asLearner;
    expect(existing).toHaveLength(1);
    expect(existing[0]!.guardian.accountId).not.toBe(sibling.link.guardian.accountId);
    expect(sibling.link.limitPercent).toBe(other.invitation.limitPercent);
  });

  test('a confirmation racing unlink commits wholly before revocation or leaves the archived approval cancelled', async () => {
    const [parent, teen] = await Promise.all([person('parent'), person('teen')]);
    const offer = await families.invite(parent, '25');
    const { link } = await families.accept(teen, offer.token, offer.invitation.id);
    const pending = await lessons.act(teen, link.id, { type: 'request-exception', expectedVersion: 0, amountUsd: '5.00' });
    const requestId = pending.request!.id;
    await lessons.act(parent, link.id, { type: 'decide', expectedVersion: 1, requestId, decision: 'approve' });
    const [confirmation, unlink] = await Promise.allSettled([
      lessons.act(teen, link.id, {
        type: 'confirm-buy', expectedVersion: 2, amountUsd: '5.00', date: decisionDate,
        acceptedPriceUsd: getRayReplayQuote(decisionDate).priceUsd, exceptionId: requestId, privateContent: { reason: 'learn' }
      }),
      families.unlink(parent, link.id)
    ]);
    expect(unlink.status).toBe('fulfilled');
    const archive = await lessons.read(teen, link.id);
    if (confirmation.status === 'fulfilled') {
      expect(archive).toMatchObject({ outcome: confirmation.value.outcome, request: { status: 'consumed' } });
      expect(Number(archive.portfolio.cashUsd)).toBe(75);
    } else {
      expect(confirmation.reason).toMatchObject({ code: 'FAMILY_LINK_NOT_FOUND' });
      expect(archive).toMatchObject({ outcome: null, request: { status: 'cancelled' } });
      expect(Number(archive.portfolio.cashUsd)).toBe(80);
    }
    expect(archive.endedAt).not.toBeNull();
    await expect(lessons.read(parent, link.id)).rejects.toMatchObject({ code: 'FAMILY_LINK_NOT_FOUND' });
  });
});
