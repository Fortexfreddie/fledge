import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gt, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { guidedInvitation, type GuidedTerms, type SnapshotSet } from '@fledge/contracts';
import { practiceSource, shouldLatchPause, validateAmount, validateRules, valuePortfolio } from '@fledge/simulation-core';
import { alias } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { commandDigest } from '../../platform/command-digest';
import { Database, type Db } from '../../platform/database';
import { ApiError } from '../../platform/errors';
import { accountCredentials, accounts, agreements, exceptions, familyInvitations, familyLinks, learnerStates, positions, rounds, ruleRevisions } from '../../platform/schema';
import { hashToken, newToken } from '../auth/security';
import { quoteReplayBuy, replayPortfolio, replayTerms, type ReplayPortfolio } from '../replay/lesson-math';
import { closeReplayRequest, decisionDate, initialReplayState, lessonId, type ReplayState } from '../replay/replay-workflow';
import { bumpLearner, lockLearner, lockOwnedRound, requireActiveRound } from '../rounds/locking';
import { openRound } from '../rounds/new-round';
import { RoundsService } from '../rounds/rounds.service';
import { Clock, TradingRuntime } from '../trading/runtime';
import { getFamilyLink } from './family-access';
import { authority, invalidate, staleAuthority } from './authority';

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
  id: familyInvitations.id, limitPercent: familyInvitations.limitPercent, proposal: familyInvitations.proposal,
  createdAt: familyInvitations.createdAt, expiresAt: familyInvitations.expiresAt
};
type ReadDb = Pick<Db, 'select'>;
type Contact = { accountId: string; email: string };
type Invitation = Pick<typeof familyInvitations.$inferSelect, keyof typeof invitationColumns>;
type Link = Pick<typeof familyLinks.$inferSelect, 'id' | 'limitPercent' | 'createdAt' | 'endedAt' | 'guidedRevision' | 'historical'> & { guardian: Contact; learner: Contact; roundId: string | null };

function invitationView(row: Invitation) {
  return { id: row.id, limitPercent: row.limitPercent, ...(row.proposal && { proposal: row.proposal }), createdAt: row.createdAt.toISOString(), expiresAt: row.expiresAt.toISOString() };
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
    ...(row.guidedRevision && row.roundId && { guided: { revision: row.guidedRevision, roundId: row.roundId, legacy: row.historical } }),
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
    guidedRevision: familyLinks.guidedRevision, historical: familyLinks.historical, roundId: agreements.roundId, paused: rounds.paused,
    request: sql<ReplayState['request']>`${familyLinks.lessonState}->'request'`,
    outcomeType: sql<'paper-buy' | 'kept-cash' | null>`${familyLinks.lessonState}#>>'{outcome,type}'`,
    filledPortfolio: sql<ReplayPortfolio | null>`${familyLinks.lessonState}#>'{outcome,receipt,portfolio}'`
  }).from(familyLinks)
    .leftJoin(agreements, and(eq(agreements.linkId, familyLinks.id), eq(agreements.revision, familyLinks.guidedRevision)))
    .leftJoin(rounds, eq(rounds.id, agreements.roundId))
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
  constructor(private readonly database: Database, private readonly clock: Clock,
    private readonly runtime: TradingRuntime = new TradingRuntime(),
    private readonly lifecycle: RoundsService = new RoundsService(database, runtime, clock)) {}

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
      const guided = rows.filter(r => r.guidedRevision);
      const waiting = guided.length ? await tx.select({ linkId: exceptions.linkId }).from(exceptions).where(and(
        inArray(exceptions.linkId, guided.map(r => r.id)), eq(exceptions.status, 'pending'), gt(exceptions.expiresAt, this.clock.now()))) : [];
      const guidedLearners = guided.map(row => ({ ...linkView(row), paused: !!row.paused,
        pending: waiting.filter(r => r.linkId === row.id).length, historicalPending: row.historical && row.request?.status === 'pending' }));
      const linkedLearners = rows.filter(r => !r.guidedRevision).map((row) => ({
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
      return { linkedLearners, guidedLearners, openInvitations: open.map(invitationView), pendingRequests };
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }

  async invite(actorId: string, limitPercent: string, proposal?: { terms: GuidedTerms; upgradeLinkId?: string }) {
    if (proposal) {
      guidedInvitation.parse(proposal);
      validateGuidance(proposal.terms, this.runtime);
      if (proposal.upgradeLinkId) {
        const { link, role } = await getFamilyLink(this.database.requireDb(), proposal.upgradeLinkId, actorId, false);
        if (role !== 'guardian' || link.guidedRevision) throw unavailableInvitation();
      }
    }
    return this.database.requireDb().transaction(async (tx) => {
      const [parent] = await tx.select({ role: accounts.role, email: accountCredentials.email }).from(accounts)
        .innerJoin(accountCredentials, eq(accountCredentials.accountId, accounts.id))
        .where(eq(accounts.id, actorId)).for('update', { of: accounts });
      if (parent?.role !== 'parent') throw new ApiError(403, 'FAMILY_PARENT_REQUIRED', 'Choose the parent starting view before creating an invitation.');
      const createdAt = this.clock.now(), token = newToken();
      const [invitation] = await tx.insert(familyInvitations).values({
        id: randomUUID(), guardianId: actorId, tokenHash: hashToken(token), limitPercent, createdAt, proposal,
        expiresAt: new Date(createdAt.getTime() + inviteLifetimeMs)
      }).returning(invitationColumns);
      if (!invitation) throw new Error('Family invitation creation failed.');
      if (proposal) return { invitation: invitationView(invitation), guardian: { accountId: actorId, email: parent.email }, token };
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

  private async review(db: ReadDb, actorId: string, row: Invitation & { guardian: Contact }) {
    const { terms, upgradeLinkId } = guidedInvitation.parse(row.proposal);
    const [state] = await db.select().from(learnerStates).where(eq(learnerStates.accountId, actorId));
    const [existingLink] = await db.select().from(familyLinks).where(and(eq(familyLinks.learnerId, actorId), isNull(familyLinks.endedAt)));
    if (upgradeLinkId) {
      if (existingLink?.id !== upgradeLinkId || existingLink.guardianId !== row.guardian.accountId || existingLink.guidedRevision) throw unavailableInvitation();
    } else if (existingLink) throw new ApiError(409, 'FAMILY_ALREADY_LINKED', 'End the current guardian connection before accepting another.');
    const [round] = state?.activeRoundId ? await db.select().from(rounds).where(and(eq(rounds.id, state.activeRoundId), eq(rounds.ownerId, actorId))) : [];
    if (!state || (state.activeRoundId && (!round || round.status !== 'active' || round.guidedLinkId))) throw changed();
    const held = round ? await db.select().from(positions).where(eq(positions.roundId, round.id)).orderBy(asc(positions.instrumentId)) : [];
    const consent = commandDigest({ actorId, invitation: invitationView(row), guardian: row.guardian, state,
      version: round?.stateVersion ?? null, rules: round?.ruleVersion ?? null, held, cash: round?.cash ?? null });
    const existing = round ? { startingCash: round.startingCash, cash: round.cash, paused: round.paused,
      positions: held.filter(p => /[1-9]/.test(p.units)).length } : null;
    return { consent, existing, terms, invitation: invitationView(row), guardian: row.guardian };
  }

  async preview(actorId: string, token: string) {
    return this.database.requireDb().transaction(async tx => {
      const row = await this.available(tx, actorId, token);
      if (row.proposal) return this.review(tx, actorId, row);
      return consentView(row, row.guardian);
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }

  async accept(actorId: string, token: string, invitationId: string, consent?: string) {
    let fetched: SnapshotSet = {};
    if (consent) {
      const offer = await this.preview(actorId, token);
      if (!('consent' in offer) || consent !== offer.consent || invitationId !== offer.invitation.id) throw changed();
      const [round] = await this.database.requireDb().select().from(rounds).where(and(eq(rounds.ownerId, actorId), eq(rounds.status, 'active')));
      if (round) fetched = await this.lifecycle.fetchFor(round);
    }
    return this.database.requireDb().transaction(async (tx) => {
      const learner = await lockLearner(tx, actorId);
      const prior = consent && learner.activeRoundId ? (await lockOwnedRound(tx, actorId, learner.activeRoundId)).round : null;
      const invitation = await this.available(tx, actorId, token, invitationId);
      if (invitation.proposal) {
        const reviewed = await this.review(tx, actorId, invitation);
        if (!consent || consent !== reviewed.consent) throw changed();
        const { terms, upgradeLinkId } = invitation.proposal;
        const policy = validateGuidance(terms, this.runtime);
        const guardianId = invitation.guardian.accountId, id = upgradeLinkId ?? randomUUID();
        const portfolio = prior && await this.lifecycle.portfolio(tx, prior);
        const data = await this.runtime.recheck(fetched, tx);
        const now = this.clock.now();
        if (invitation.expiresAt <= now) throw unavailableInvitation();
        if (upgradeLinkId) {
          await tx.update(familyLinks).set({ guidedRevision: 1 }).where(eq(familyLinks.id, id));
        } else {
          await tx.insert(familyLinks).values({ id, invitationId, guardianId, learnerId: actorId, createdAt: now,
            limitPercent: invitation.limitPercent, historical: false, guidedRevision: 1 });
        }
        let active;
        if (prior && portfolio) {
          requireActiveRound(prior, learner.activeRoundId);
          if (prior.policyVersion !== policy.numeric.version) throw new ApiError(409, 'NUMERIC_POLICY_UNAVAILABLE', 'The original round policy is required.');
          const paused = shouldLatchPause(portfolio, valuePortfolio(portfolio, data, now.getTime(), policy), terms.rules, policy.numeric);
          [active] = await tx.update(rounds).set({ guidedLinkId: id, rules: terms.rules, ruleVersion: prior.ruleVersion + 1,
            stateVersion: prior.stateVersion + 1, paused, pauseReason: paused ? prior.pauseReason ?? 'loss' : null }).where(eq(rounds.id, prior.id)).returning();
          if (!active) throw changed();
          await tx.insert(ruleRevisions).values({ roundId: active.id, version: active.ruleVersion, rules: terms.rules, changedByAccountId: guardianId, createdAt: now });
          await this.lifecycle.saveObservation(tx, active, portfolio, data, policy, now);
          await bumpLearner(tx, actorId);
        } else {
          active = await openRound(tx, actorId, validateAmount(terms.startingCash, policy.numeric), terms.rules, policy.numeric.version, now, { linkId: id, guardianId });
        }
        await tx.insert(agreements).values({ linkId: id, revision: 1, consent, invitationId, roundId: active.id, learnerId: actorId,
          ruleVersion: active.ruleVersion, terms, changedAt: now });
        await tx.update(familyInvitations).set({ acceptedAt: now }).where(eq(familyInvitations.id, invitationId));
        const [row] = await familyRows(tx, eq(familyLinks.id, id));
        return { link: linkView(row!) };
      }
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

  async unlink(actorId: string, linkId: string, guided?: { roundId: string; revision: number }) {
    return this.database.requireDb().transaction(async (tx) => {
      const initial = await getFamilyLink(tx, linkId, actorId, false);
      const learner = await lockLearner(tx, initial.link.learnerId);
      const current = guided && learner.activeRoundId ? (await lockOwnedRound(tx, learner.accountId, learner.activeRoundId)).round : null;
      const { link, role } = await getFamilyLink(tx, linkId, actorId, true);
      const endedAt = this.clock.now();
      if (link.guidedRevision || guided) {
        if (!current || current.guidedLinkId !== linkId || current.id !== guided?.roundId || link.guidedRevision !== guided.revision) throw staleAuthority();
        requireActiveRound(current, learner.activeRoundId);
        await authority(tx, current);
        await invalidate(tx, linkId, endedAt, true);
        await this.lifecycle.archiveState(tx, current, endedAt);
        await tx.update(learnerStates).set({ activeRoundId: null, version: learner.version + 1 }).where(eq(learnerStates.accountId, learner.accountId));
      }
      await tx.update(familyLinks).set({
        endedAt, lessonVersion: link.lessonVersion + 1,
        lessonState: { ...link.lessonState, request: closeReplayRequest(link.lessonState.request) },
        lessonLastCommandRole: role, lessonLastCommandDigest: commandDigest({ type: 'unlink', linkId, version: link.lessonVersion })
      }).where(eq(familyLinks.id, linkId));
      return { linkId, endedAt: endedAt.toISOString() };
    });
  }
}

export function validateGuidance(terms: GuidedTerms, runtime: TradingRuntime) {
  const policy = runtime.policy();
  validateAmount(terms.startingCash, policy.numeric);
  validateRules(terms.rules, policy.numeric);
  if (terms.rules.allowlist.some(id => !practiceSource(id))) throw new ApiError(400, 'INVALID_RULE', 'Choose supported assets only.');
  return policy;
}

function changed() {
  return new ApiError(409, 'CONSENT_CHANGED', 'The portfolio or agreement changed. Review again before accepting.');
}
