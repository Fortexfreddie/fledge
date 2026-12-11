import { randomUUID } from 'node:crypto';
import Decimal from 'decimal.js';
import { z } from 'zod';
import { opaqueId, privateBuyContentSchema, stateVersionSchema, type PrivateBuyContent } from '@fledge/contracts';
import { ApiError } from '../../platform/errors';
import { quoteReplayBuy, replayBuyAmountSchema, replayPortfolio, type ReplayPortfolio } from './lesson-math';
import { getRayReplayQuote, rayReplayDates } from './ray-market';

export const decisionDate = rayReplayDates[1];
export const lessonId = 'ray-concentration-2026-12-v1';
const message = z.string().trim().min(1).max(400).optional();
const version = { expectedVersion: stateVersionSchema };

export const replayActionSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('request-exception'), ...version, amountUsd: replayBuyAmountSchema, sharedMessage: message }),
  z.strictObject({ type: z.literal('decide'), ...version, requestId: opaqueId, decision: z.enum(['approve', 'decline']), guardianMessage: message }),
  z.strictObject({ type: z.literal('cancel-request'), ...version, requestId: opaqueId }),
  z.strictObject({
    type: z.literal('confirm-buy'), ...version, amountUsd: replayBuyAmountSchema, date: z.enum(rayReplayDates),
    acceptedPriceUsd: z.string().min(1).max(80), privateContent: privateBuyContentSchema, exceptionId: opaqueId.optional()
  }),
  z.strictObject({ type: z.literal('keep-cash'), ...version })
]);
export type ReplayAction = z.infer<typeof replayActionSchema>;
export type ReplayRole = 'learner' | 'guardian';

interface ReplayException {
  id: string;
  status: 'pending' | 'approved' | 'declined' | 'cancelled' | 'consumed';
  maximumAmountUsd: string;
  resultingAllocationPercent: string;
  sharedMessage: string | null;
  guardianMessage: string | null;
}

interface ReplayReceipt {
  id: string;
  simulated: true;
  modeledFeesAndSlippage: false;
  action: 'buy';
  amountUsd: string;
  unitsBought: string;
  roundingResidualUsd: string;
  quote: ReturnType<typeof getRayReplayQuote>;
  confirmedAt: string;
  appliedExceptionId: string | null;
  portfolio: ReplayPortfolio;
}

export interface ReplayState {
  request: ReplayException | null;
  outcome: { type: 'kept-cash' } | { type: 'paper-buy'; receipt: ReplayReceipt } | null;
  privateContent: PrivateBuyContent | null;
}
export function initialReplayState(): ReplayState {
  return { request: null, outcome: null, privateContent: null };
}

export function lessonView(state: ReplayState, role: ReplayRole, version: number) {
  const { request, outcome, privateContent } = state;
  const shared = {
    lessonId, version, decisionDate, request, outcome,
    portfolio: outcome?.type === 'paper-buy' ? outcome.receipt.portfolio : replayPortfolio(decisionDate)
  } as const;
  return role === 'learner' ? { ...shared, role, privateContent } : { ...shared, role };
}

export function closeReplayRequest(request: ReplayException | null): ReplayException | null {
  if (request?.status === 'pending' || request?.status === 'approved') return { ...request, status: 'cancelled' };
  return request;
}

export function assertLessonActionRole(role: ReplayRole, action: ReplayAction['type'], context: 'replay' | 'family') {
  const requiredRole = action === 'decide' ? 'guardian' : 'learner';
  if (role !== requiredRole) {
    if (context === 'family') throw new ApiError(403, 'FAMILY_ROLE_REQUIRED', `Only the linked ${requiredRole} can take this action.`);
    throw new ApiError(403, 'REPLAY_ROLE_REQUIRED', `Use the ${requiredRole} view for this action.`);
  }
}

export function applyReplayAction(state: ReplayState, role: ReplayRole, action: ReplayAction, now: Date, family?: { limitPercent: string }): ReplayState {
  assertLessonActionRole(role, action.type, family ? 'family' : 'replay');
  if (state.outcome) throw new ApiError(409, 'LESSON_COMPLETE', 'This lesson already has a final decision.');

  const request = state.request;
  switch (action.type) {
    case 'keep-cash':
      return { ...state, request: closeReplayRequest(request), outcome: { type: 'kept-cash' } };
    case 'request-exception': {
      if (request?.status === 'pending' || request?.status === 'approved') {
        throw new ApiError(409, 'REQUEST_OPEN', 'Cancel the existing request before replacing it.');
      }
      const preview = quoteReplayBuy(decisionDate, action.amountUsd, family?.limitPercent);
      if (preview.reason !== 'MAX_ALLOCATION' || !preview.after) {
        throw new ApiError(409, preview.reason ?? 'WITHIN_LIMIT', 'Only an affordable buy above the allocation limit can be requested.');
      }
      return { ...state, request: {
        id: randomUUID(), status: 'pending', maximumAmountUsd: preview.amountUsd, resultingAllocationPercent: preview.after.allocationPercent,
        sharedMessage: action.sharedMessage ?? null, guardianMessage: null
      } };
    }
    case 'decide':
      if (!request || request.id !== action.requestId || request.status !== 'pending') {
        throw new ApiError(409, 'REQUEST_NOT_PENDING', 'Review the current pending request.');
      }
      return { ...state, request: { ...request, status: action.decision === 'approve' ? 'approved' : 'declined', guardianMessage: action.guardianMessage ?? null } };
    case 'cancel-request':
      if (!request || request.id !== action.requestId || (request.status !== 'approved' && request.status !== 'pending')) {
        throw new ApiError(409, 'REQUEST_NOT_OPEN', 'This request is already closed.');
      }
      return { ...state, request: closeReplayRequest(request) };
    case 'confirm-buy': {
      const reference = getRayReplayQuote(decisionDate);
      if (action.date !== reference.date || action.acceptedPriceUsd !== reference.priceUsd) {
        throw new ApiError(409, 'REPLAY_QUOTE_CHANGED', 'Preview the buy at the second close and confirm that exact reference price.');
      }
      const preview = quoteReplayBuy(decisionDate, action.amountUsd, family?.limitPercent);
      if (preview.reason === 'INSUFFICIENT_CASH' || !preview.after || !preview.unitsBought || preview.roundingResidualUsd === null) {
        throw new ApiError(409, 'INSUFFICIENT_CASH', 'The buy exceeds the available practice cash.');
      }
      const needsException = preview.reason === 'MAX_ALLOCATION';
      if (needsException && !(request?.status === 'approved' && request.id === action.exceptionId && new Decimal(preview.amountUsd).lte(request.maximumAmountUsd))) {
        throw new ApiError(409, 'EXCEPTION_REQUIRED', 'Reduce the amount or obtain approval covering this buy.', { maxAllowedBuyUsd: preview.maxAllowedBuyUsd });
      }
      if (!needsException && action.exceptionId) throw new ApiError(409, 'EXCEPTION_NOT_NEEDED', 'This amount fits the limit. Confirm it without an exception.');
      const receipt: ReplayReceipt = {
        id: randomUUID(), simulated: true, modeledFeesAndSlippage: false, action: 'buy', amountUsd: preview.amountUsd,
        unitsBought: preview.unitsBought, roundingResidualUsd: preview.roundingResidualUsd, quote: reference,
        confirmedAt: now.toISOString(), appliedExceptionId: needsException ? request!.id : null, portfolio: preview.after
      };
      return {
        request: needsException ? { ...request!, status: 'consumed' } : closeReplayRequest(request),
        outcome: { type: 'paper-buy', receipt }, privateContent: action.privateContent
      };
    }
  }
}
