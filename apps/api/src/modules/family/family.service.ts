import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gt, isNull, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { commandDigest } from '../../platform/command-digest';
import { Database, type Db } from '../../platform/database';
import { ApiError } from '../../platform/errors';
import { accountCredentials, accounts, familyInvitations, familyLinks } from '../../platform/schema';
import { hashToken, newToken } from '../auth/security';
import { quoteReplayBuy, replayPortfolio, replayTerms, type ReplayPortfolio } from '../replay/lesson-math';
import { closeReplayRequest, decisionDate, initialReplayState, lessonId, type ReplayState } from '../replay/replay-workflow';
import { lockLearner } from '../rounds/locking';
import { Clock } from '../trading/runtime';
import { getFamilyLink } from './family-access';

const inviteLifetimeMs = 72 * 60 * 60 * 1000;
const guardianCredential = alias(accountCredentials, 'family_guardian_credential');
const learnerCredential = alias(accountCredentials, 'family_learner_credential');
const visibility = {
  learnerSeesGuardianEmail: true,
  guardianSeesLearnerEmailAfterAcceptance: true,
  sharedWithGuardian: ['Learner sign-in email', 'Guided lesson portfolio and paper receipt', 'Exception requests, shared messages and decisions'],
  privateToLearner: ['Buy reason', 'Private note'],
  guardianCan: ['Review guided practice', 'Approve or decline requested purchases', 'End the connection']
};
const invitationColumns = {
  id: familyInvitations.id, limitPercent: familyInvitations.limitPercent,
  createdAt: familyInvitations.createdAt, expiresAt: familyInvitations.expiresAt
};
type ReadDb = Pick<Db, 'select'>;
type Contact = { accountId: string; email: string };
type Invitation = Pick<typeof familyInvitations.$inferSelect, keyof typeof invitationColumns>;
type Link = Pick<typeof familyLinks.$inferSelect, 'id' | 'limitPercent' | 'createdAt' | 'endedAt'> & { guardian: Contact; learner: Contact };

function invitationView(row: Invitation) {
  return { id: row.id, limitPercent: row.limitPercent, createdAt: row.createdAt.toISOString(), expiresAt: row.expiresAt.toISOString() };
}

function consentView(invitation: Invitation, guardian: Contact) {
  return {
    invitation: invitationView(invitation), guardian,
    terms: { ...replayTerms, lessonId, mode: 'historical-replay' as const, limitPercent: invitation.limitPercent },
    visibility
  };
}

function linkView(row: Link) {
  return {
    id: row.id, guardian: row.guardian, learner: row.learner, limitPercent: row.limitPercent,
    createdAt: row.createdAt.toISOString(), endedAt: row.endedAt?.toISOString() ?? null
  };
}

function familyRows(db: ReadDb, where: SQL | undefined) {
  // Read only the shared parts of the lesson JSON. Private reasons and notes
  // are intentionally absent from both the query and the response projection.
  return db.select({
    id: familyLinks.id, limitPercent: familyLinks.limitPercent, createdAt: familyLinks.createdAt, endedAt: familyLinks.endedAt,
    guardian: { accountId: guardianCredential.accountId, email: guardianCredential.email },
    learner: { accountId: learnerCredential.accountId, email: learnerCredential.email },
    lessonVersion: familyLinks.lessonVersion,
    request: sql<ReplayState['request']>`${familyLinks.lessonState}->'request'`,
    outcomeType: sql<'paper-buy' | 'kept-cash' | null>`${familyLinks.lessonState}#>>'{outcome,type}'`,
    filledPortfolio: sql<ReplayPortfolio | null>`${familyLinks.lessonState}#>'{outcome,receipt,portfolio}'`
  }).from(familyLinks)
    .innerJoin(guardianCredential, eq(guardianCredential.accountId, familyLinks.guardianId))
    .innerJoin(learnerCredential, eq(learnerCredential.accountId, familyLinks.learnerId))
    .where(where).orderBy(desc(familyLinks.createdAt), asc(familyLinks.id));
}

function unavailableInvitation() {
  return new ApiError(404, 'FAMILY_INVITATION_UNAVAILABLE', 'This invitation is unavailable.');
}

function sharedRequest(request: ReplayState['request']) {
  if (!request) return null;
  return {
    id: request.id, status: request.status, maximumAmountUsd: request.maximumAmountUsd,
    resultingAllocationPercent: request.resultingAllocationPercent, sharedMessage: request.sharedMessage, guardianMessage: request.guardianMessage
  };
}

@Injectable()
export class FamilyService {
  constructor(private readonly database: Database, private readonly clock: Clock) {}

  async family(actorId: string) {
    const rows = await familyRows(this.database.requireDb(), or(
      eq(familyLinks.learnerId, actorId), and(eq(familyLinks.guardianId, actorId), isNull(familyLinks.endedAt))
    ));
    return {
      asLearner: rows.filter((link) => link.learner.accountId === actorId && !link.endedAt).map(linkView),
      asGuardian: rows.filter((link) => link.guardian.accountId === actorId && !link.endedAt).map(linkView),
      archived: rows.filter((link) => link.learner.accountId === actorId && link.endedAt).map(linkView)
    };
  }

  async parentDashboard(actorId: string) {
    return this.database.requireDb().transaction(async (tx) => {
      const rows = await familyRows(tx, and(eq(familyLinks.guardianId, actorId), isNull(familyLinks.endedAt)));
      const openingPortfolio = replayPortfolio(decisionDate);
      const linkedLearners = rows.map((row) => ({
        ...linkView(row), lessonVersion: row.lessonVersion, portfolio: row.filledPortfolio ?? openingPortfolio,
        request: sharedRequest(row.request), outcomeType: row.outcomeType
      }));
      const pendingRequests = linkedLearners.flatMap((link) => {
        if (link.request?.status !== 'pending') return [];
        return [{
          linkId: link.id, learner: link.learner, limitPercent: link.limitPercent, request: link.request,
          projectedPortfolio: quoteReplayBuy(decisionDate, link.request.maximumAmountUsd, link.limitPercent).after
        }];
      });
      const open = await tx.select(invitationColumns).from(familyInvitations).where(and(
        eq(familyInvitations.guardianId, actorId), isNull(familyInvitations.acceptedAt), isNull(familyInvitations.cancelledAt),
        gt(familyInvitations.expiresAt, this.clock.now())
      )).orderBy(desc(familyInvitations.createdAt), asc(familyInvitations.id));
      return { linkedLearners, openInvitations: open.map(invitationView), pendingRequests };
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }

  async invite(actorId: string, limitPercent: string) {
    return this.database.requireDb().transaction(async (tx) => {
      const [parent] = await tx.select({ role: accounts.role, email: accountCredentials.email }).from(accounts)
        .innerJoin(accountCredentials, eq(accountCredentials.accountId, accounts.id))
        .where(eq(accounts.id, actorId)).for('update', { of: accounts });
      if (parent?.role !== 'parent') throw new ApiError(403, 'FAMILY_PARENT_REQUIRED', 'Choose the parent starting view before creating an invitation.');
      const createdAt = this.clock.now(), token = newToken();
      const [invitation] = await tx.insert(familyInvitations).values({
        id: randomUUID(), guardianId: actorId, tokenHash: hashToken(token), limitPercent, createdAt,
        expiresAt: new Date(createdAt.getTime() + inviteLifetimeMs)
      }).returning(invitationColumns);
      if (!invitation) throw new Error('Family invitation creation failed.');
      return { ...consentView(invitation, { accountId: actorId, email: parent.email }), token };
    });
  }

  private async available(db: ReadDb, actorId: string, token: string, invitationId?: string) {
    const query = db.select({
      ...invitationColumns, guardian: { accountId: accountCredentials.accountId, email: accountCredentials.email },
      cancelledAt: familyInvitations.cancelledAt, acceptedAt: familyInvitations.acceptedAt
    }).from(familyInvitations).innerJoin(accountCredentials, eq(accountCredentials.accountId, familyInvitations.guardianId))
      .where(and(eq(familyInvitations.tokenHash, hashToken(token)), invitationId ? eq(familyInvitations.id, invitationId) : undefined));
    const [row] = await (invitationId ? query.for('update', { of: familyInvitations }) : query);
    if (!row || row.cancelledAt || row.acceptedAt || row.expiresAt <= this.clock.now()) throw unavailableInvitation();
    if (row.guardian.accountId === actorId) throw new ApiError(409, 'FAMILY_SELF_LINK', 'A family connection requires two distinct accounts.');
    return row;
  }

  async preview(actorId: string, token: string) {
    const row = await this.available(this.database.requireDb(), actorId, token);
    return consentView(row, row.guardian);
  }

  async accept(actorId: string, token: string, invitationId: string) {
    return this.database.requireDb().transaction(async (tx) => {
      await lockLearner(tx, actorId);
      const invitation = await this.available(tx, actorId, token, invitationId);
      const [existing] = await tx.select({ id: familyLinks.id }).from(familyLinks)
        .where(and(eq(familyLinks.learnerId, actorId), isNull(familyLinks.endedAt))).limit(1);
      if (existing) throw new ApiError(409, 'FAMILY_ALREADY_LINKED', 'End the current guardian connection before accepting another.');
      const now = this.clock.now(), id = randomUUID();
      if (invitation.expiresAt <= now) throw unavailableInvitation();
      await tx.insert(familyLinks).values({
        id, invitationId, guardianId: invitation.guardian.accountId, learnerId: actorId,
        limitPercent: invitation.limitPercent, createdAt: now, lessonState: initialReplayState()
      });
      await tx.update(familyInvitations).set({ acceptedAt: now }).where(eq(familyInvitations.id, invitationId));
      const [row] = await familyRows(tx, eq(familyLinks.id, id));
      if (!row) throw new Error('Accepted family connection could not be loaded.');
      return { link: linkView(row) };
    });
  }

  async cancel(actorId: string, invitationId: string) {
    return this.database.requireDb().transaction(async (tx) => {
      const [row] = await tx.select({
        acceptedAt: familyInvitations.acceptedAt, cancelledAt: familyInvitations.cancelledAt, expiresAt: familyInvitations.expiresAt
      }).from(familyInvitations).where(and(eq(familyInvitations.id, invitationId), eq(familyInvitations.guardianId, actorId))).for('update');
      if (!row || row.acceptedAt) throw unavailableInvitation();
      if (row.cancelledAt) return { invitationId, cancelledAt: row.cancelledAt.toISOString() };
      const now = this.clock.now();
      if (row.expiresAt <= now) throw unavailableInvitation();
      await tx.update(familyInvitations).set({ cancelledAt: now }).where(eq(familyInvitations.id, invitationId));
      return { invitationId, cancelledAt: now.toISOString() };
    });
  }

  async unlink(actorId: string, linkId: string) {
    return this.database.requireDb().transaction(async (tx) => {
      const { link, role } = await getFamilyLink(tx, linkId, actorId, true);
      const endedAt = this.clock.now();
      await tx.update(familyLinks).set({
        endedAt, lessonVersion: link.lessonVersion + 1,
        lessonState: { ...link.lessonState, request: closeReplayRequest(link.lessonState.request) },
        lessonLastCommandRole: role, lessonLastCommandDigest: commandDigest({ type: 'unlink', linkId, version: link.lessonVersion })
      }).where(eq(familyLinks.id, linkId));
      return { linkId, endedAt: endedAt.toISOString() };
    });
  }
}
