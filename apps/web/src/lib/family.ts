import {
  acceptedOffer, cancelledOffer, endedLink, familyCode, familyLesson, familyOffer, familyOverview, issuedOffer,
  guidedOffer, issuedGuidance, guidedPractice, opaqueId, type GuidedAction, type GuidedTerms, type Restriction,
  parentDashboard, profileSchema, recordedPreviewSchema, replayLimit, type FamilyLesson, type FamilyLink,
  type FamilyOffer, type PrivateBuyContent, type Profile
} from '@fledge/contracts';
import { ApiError, requestJson, type AccountScope } from './api.ts';
import { fixed } from './replay.ts';

export type LessonAction = { expectedVersion: number } & (
  | { type: 'request-exception'; amountUsd: string; sharedMessage?: string }
  | { type: 'cancel-request'; requestId: string }
  | { type: 'decide'; decision: 'approve' | 'decline'; requestId: string; guardianMessage?: string }
  | { type: 'keep-cash' }
  | { type: 'confirm-buy'; date: string; amountUsd: string; acceptedPriceUsd: string; exceptionId?: string; privateContent: PrivateBuyContent }
);
export type FamilyPage = 'parent' | 'family' | 'summary';
export type OfferReview = { token: string; offer: FamilyOffer | ReturnType<typeof guidedOffer.parse> };
export type FamilyQuote = ReturnType<typeof recordedPreviewSchema.parse>;

export function relationship(p: Profile, startingView: 'teen' | 'parent') {
  const learners = p.linkedLearners;
  const guiding = learners ? `${learners} ${learners === 1 ? 'learner' : 'learners'} linked` : 'No learners linked';
  return [startingView === 'parent' || learners ? guiding : '', p.hasParent ? 'Parent linked' : startingView === 'teen' ? 'No parent linked' : '']
    .filter(Boolean).join(' · ');
}

function requireMatch(condition: boolean) {
  if (!condition) throw new Error('Family response does not match this view.');
}

export function familyClient(scope: AccountScope) {
  const root = '/api/v1/family';
  const owner = scope.accountId;
  const get = <T>(path: string, signal: AbortSignal, parse: (data: unknown) => T) =>
    requestJson(path, parse, { scope, signal, status: 200 });
  const post = <T>(path: string, body: object, parse: (data: unknown) => T, status = 200, signal?: AbortSignal) =>
    requestJson(root + path, parse, { scope, method: 'POST', body, status, signal });
  const lesson = (link: FamilyLink) => `/links/${link.id}/lesson`;
  const participant = (link: FamilyLink, asLearner: boolean) => link.guardian.accountId !== link.learner.accountId &&
    (asLearner ? link.learner : link.guardian).accountId === owner;
  function parseLesson(link: FamilyLink, raw: unknown) {
    const result = familyLesson.parse(raw);
    requireMatch(result.linkId === link.id && participant(link, result.role === 'learner') && result.limitPercent === link.limitPercent);
    return result;
  }
  return {
    async read(page: FamilyPage, signal: AbortSignal) {
      const [profile, overview, dashboard] = await Promise.all([
        get('/api/v1/auth/profile', signal, raw => {
          const p = profileSchema.parse(raw);
          requireMatch(p.accountId === owner && (p.openInvitations > 0) === !!p.nextExpiry);
          return p;
        }),
        page === 'family' ? get(root, signal, raw => {
          const f = familyOverview.parse(raw);
          requireMatch(f.asLearner.every(l => participant(l, true) && !l.endedAt) && f.asGuardian.every(l => participant(l, false) && !l.endedAt)
            && f.archived.every(l => participant(l, true) && l.endedAt));
          return f;
        }) : undefined,
        page === 'parent' ? get('/api/v1/parent/dashboard', signal, raw => {
          const d = parentDashboard.parse(raw);
          requireMatch((d.guidedLearners ?? []).every(l => l.guided && participant(l, false) && !l.endedAt) &&
            d.linkedLearners.every(l => participant(l, false) && !l.endedAt) && d.pendingRequests.every(p =>
            d.linkedLearners.some(l => l.id === p.linkId && l.learner.accountId === p.learner.accountId && l.limitPercent === p.limitPercent &&
              l.request?.id === p.request.id && l.request.status === 'pending' && p.request.status === 'pending')));
          return d;
        }) : undefined
      ]);
      // Separate reads can straddle acceptance or unlink. Never combine two different snapshots.
      if ((overview && (profile.hasParent !== !!overview.asLearner.length || profile.archivedLessons !== overview.archived.length ||
          profile.linkedLearners !== overview.asGuardian.length)) || (dashboard && (profile.linkedLearners !== dashboard.linkedLearners.length + (dashboard.guidedLearners?.length ?? 0) ||
          profile.openInvitations !== dashboard.openInvitations.length))) throw new ApiError(409, 'FAMILY_CHANGED', 'Refresh family');
      return { profile, overview, dashboard };
    },
    invite(limit: string | GuidedTerms, upgradeLinkId?: string) {
      if (typeof limit !== 'string') return post('/invitations', { terms: limit, upgradeLinkId }, raw => {
        const issued = issuedGuidance.parse(raw);
        requireMatch(issued.guardian.accountId === owner && !!issued.invitation.proposal && issued.invitation.proposal.upgradeLinkId === upgradeLinkId);
        return issued;
      }, 201);
      const limitPercent = replayLimit.parse(limit);
      return post('/invitations', { limitPercent }, raw => {
        const issued = issuedOffer.parse(raw);
        requireMatch(issued.guardian.accountId === owner && issued.terms.limitPercent === limitPercent && issued.invitation.limitPercent === limitPercent);
        return issued;
      }, 201);
    },
    review(code: string, signal?: AbortSignal) {
      const token = familyCode.parse(code.trim());
      return post('/invitations/preview', { token }, raw => {
        const guided = guidedOffer.safeParse(raw);
        if (guided.success) {
          const offer = guided.data;
          requireMatch(offer.guardian.accountId !== owner && JSON.stringify(offer.terms) === JSON.stringify(offer.invitation.proposal?.terms));
          return { offer, token };
        }
        const offer = familyOffer.parse(raw);
        requireMatch(offer.guardian.accountId !== owner && offer.terms.limitPercent === offer.invitation.limitPercent);
        return { offer, token };
      }, 200, signal);
    },
    accept({ token, offer }: OfferReview) {
      return post('/invitations/accept', { token, invitationId: offer.invitation.id, confirmed: true, ...('consent' in offer && { consent: offer.consent }) }, raw => {
        const { link } = acceptedOffer.parse(raw);
        requireMatch(participant(link, true) && link.guardian.accountId === offer.guardian.accountId && !link.endedAt &&
          ('consent' in offer ? !!link.guided : !link.guided && link.limitPercent === offer.terms.limitPercent));
        return link;
      });
    },
    cancel(id: string) {
      return post(`/invitations/${id}/cancel`, { confirmed: true }, raw => requireMatch(cancelledOffer.parse(raw).invitationId === id));
    },
    practice(link: FamilyLink, signal: AbortSignal) {
      return post(`/links/${link.id}/practice`, {}, raw => {
        const result = guidedPractice.parse(raw);
        requireMatch(result.linkId === link.id && participant(link, result.role === 'learner') && result.round.guidedLinkId === link.id &&
          result.roundId === result.round.roundId && result.receipts.every(r => r.roundId === result.roundId) &&
          result.roundId === link.guided?.roundId && result.revision === link.guided.revision);
        return result;
      }, 200, signal);
    },
    control(id: string, action: GuidedAction) {
      return post(`/links/${id}/practice/actions`, action, raw => requireMatch(!!raw && typeof raw === 'object' && 'linkId' in raw && raw.linkId === id));
    },
    request(impact: Restriction, message: string) {
      const { instrumentId, roundId, amountUsd, ruleVersion, stateVersion, breaches } = impact;
      return post('/requests', { instrumentId, roundId, amountUsd, ruleVersion, stateVersion, breaches, sharedMessage: message.trim() || undefined },
        raw => opaqueId.parse(raw && typeof raw === 'object' && 'requestId' in raw && raw.requestId), 201);
    },
    unlink(id: string, guided?: FamilyLink['guided']) {
      return post(`/links/${id}/unlink`, { confirmed: true, guided: guided && { roundId: guided.roundId, revision: guided.revision } }, raw => requireMatch(endedLink.parse(raw).linkId === id));
    },
    lesson(link: FamilyLink, signal: AbortSignal) {
      return get(root + lesson(link), signal, raw => parseLesson(link, raw));
    },
    preview(link: FamilyLink, current: FamilyLesson, amountUsd: string, signal: AbortSignal) {
      const query = new URLSearchParams({ date: current.decisionDate, amountUsd });
      return get(`${root}${lesson(link)}/preview?${query}`, signal, raw => {
        const quote = recordedPreviewSchema.parse(raw);
        requireMatch(quote.date === current.decisionDate && quote.periodEnd === '2026-12-07T00:00:00.000Z' && quote.limitPercent === link.limitPercent &&
          quote.amountUsd === fixed(amountUsd, 2) && quote.before.cashUsd === current.portfolio.cashUsd && quote.before.units === current.portfolio.units);
        return quote;
      });
    },
    act(link: FamilyLink, action: LessonAction) {
      return post(`${lesson(link)}/actions`, action, raw => {
        const result = parseLesson(link, raw);
        requireMatch(!result.endedAt && result.version === action.expectedVersion + 1);
        if (action.type === 'confirm-buy') requireMatch(result.outcome?.type === 'paper-buy' && result.outcome.receipt.amountUsd === action.amountUsd &&
          result.outcome.receipt.quote.priceUsd === action.acceptedPriceUsd && result.outcome.receipt.appliedExceptionId === (action.exceptionId ?? null));
        return result;
      });
    }
  };
}
export type FamilyClient = ReturnType<typeof familyClient>;
export type FamilyRead = Awaited<ReturnType<FamilyClient['read']>>;

export function familyError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 429) return 'Too many requests. Wait a minute, then refresh.';
    if (error.uncertain) return 'We couldn’t confirm that change. Check the latest family status before trying again.';
    switch (error.code) {
      case 'CONSENT_CHANGED': return 'Your portfolio or the agreement changed. Review the invitation again before accepting.';
      case 'LIVE_TRADING_DISABLED': return 'Current practice is unavailable. Check with the person running Fledge.';
      case 'LOSS_THRESHOLD_STILL_BREACHED': return 'The loss still meets the limit. Keep purchases paused or change future rules before resuming.';
      case 'VALUATION_INCOMPLETE': return 'The portfolio needs fresh prices before this review can be completed.';
      case 'LOSS_PAUSED': return 'Purchases are paused for review. Eligible sales can continue.';
      case 'EXCEPTION_UNNECESSARY': return 'The amount now fits. Review the purchase again without an exception.';
      case 'GUIDANCE_CHANGED': return 'The agreement, request or portfolio changed. Refresh and review again.';
      case 'FAMILY_SELF_LINK': return 'That code was created by this account. Use a separate learner account.';
      case 'FAMILY_INVITATION_UNAVAILABLE': return 'This invitation is invalid, expired, cancelled or already used. Ask the parent for a new code.';
      case 'FAMILY_ALREADY_LINKED': return 'You already have a parent link. It hasn’t been replaced.';
      case 'FAMILY_PARENT_REQUIRED': return 'Choose the Parent starting view in Account before creating invitations.';
      case 'FAMILY_LINK_NOT_FOUND': return 'This link is no longer available. Check your family status.';
      case 'FAMILY_ROLE_REQUIRED': return 'Only the other participant can do that.';
      case 'VALIDATION_ERROR': return 'Check the details and try again.';
      case 'AUTH_REQUIRED': return 'Your session ended. Sign in again.';
      case 'ORIGIN_NOT_ALLOWED': case 'CSRF_REJECTED': return 'Open Fledge at its usual address to make changes.';
      case 'INVALID_RESPONSE': return 'We couldn’t verify the family details. Refresh before continuing.';
    }
    if (error.status === 409) return 'Family details or lesson terms changed. Review the latest status before continuing.';
  }
  return 'Family status is unavailable. Check your connection and try again.';
}
