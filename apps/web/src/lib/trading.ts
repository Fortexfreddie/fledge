import {
  financialReceiptSchema, observationHistorySchema, practiceHistorySchema, practiceListSchema,
  practicePreviewSchema, practiceReadSchema, practiceRoundSchema, tradeCommandSchema,
  type FinancialReceipt, type PracticePreview, type PracticeRead, type PracticeRound, type Rules, type TradeCommand
} from '@fledge/contracts';
import { matchesPracticeSource, practiceNumeric, practicePolicy, SimulationError, snapshotEligibility, validateAmount } from '@fledge/simulation-core';
import { ApiError, isOpaqueId, isRecord, requestJson, type AccountScope } from './api.ts';

export { ApiError as TradeApiError };
export const newIdempotencyKey = (): string => crypto.randomUUID();
export type RoundChange = { action: 'create' | 'reset'; startingCash: string } | { action: 'pause' | 'archive' } | { action: 'rules' | 'resume'; rules: Rules };
export type RoundList = { activeRoundId: string | null; rounds: PracticeRound[]; nextCursor: string | null };
export type Confirmation = { previewId: string; roundId: string; key: string };
export type Review = { preview: PracticePreview; command: TradeCommand };
export function definiteRejection(error: unknown) {
  return error instanceof ApiError && !error.uncertain && [400, 404, 409].includes(error.status) &&
    !['RETRY_REQUIRED', 'UNKNOWN', 'INVALID_RESPONSE'].includes(error.code);
}
export interface PracticeClient {
  list(cursor?: string): Promise<RoundList>;
  detail(id: string): Promise<PracticeRead>;
  observe(round: PracticeRound): Promise<PracticeRead>;
  change(round: PracticeRound | null, input: RoundChange, key: string): Promise<PracticeRound | void>;
  preview(data: PracticeRead, command: TradeCommand): Promise<Review>;
  confirm(pair: Confirmation, review?: Review): Promise<FinancialReceipt>;
  history(id: string, cursor?: string): Promise<ReturnType<typeof practiceHistorySchema.parse>>;
  observations(id: string, cursor?: string): Promise<ReturnType<typeof observationHistorySchema.parse>>;
  receipt(id: string, roundId: string): Promise<FinancialReceipt>;
}

export function parsePreview(raw: unknown, roundId: string, command: TradeCommand) {
  const p = practicePreviewSchema.parse(raw);
  if (p.approvalId !== command.approvalId || p.roundId !== roundId || p.instrumentId !== command.instrumentId || p.action !== command.action || p.closePosition !== command.closePosition ||
    p.position.instrumentId !== p.instrumentId || p.position.unitBasisVersion !== p.snapshot.unitBasisVersion || p.snapshot.instrumentId !== p.instrumentId ||
    p.snapshot.decimalPrice !== p.acceptedPrice || p.policyVersion !== practiceNumeric.version || !matchesPracticeSource(p.snapshot) ||
    snapshotEligibility(p.snapshot, Date.parse(p.expiresAt) - 1, practicePolicy) ||
    (command.amountUsd && validateAmount(command.amountUsd, practiceNumeric) !== p.amountUsd)) throw new Error('Preview mismatch');
  return p;
}

function checkReceipt(raw: unknown, roundId: string) {
  const r = financialReceiptSchema.parse(raw);
  if (r.roundId !== roundId || r.snapshot.instrumentId !== r.instrumentId || r.snapshot.decimalPrice !== r.acceptedPrice) throw new Error('Receipt mismatch');
  return r;
}

export function pendingConfirmation(raw: string | null): Confirmation | null {
  if (raw === null) return null;
  const value: unknown = JSON.parse(raw);
  if (!isRecord(value) || !isOpaqueId(value.previewId) || !isOpaqueId(value.roundId) || !isOpaqueId(value.key)) throw new Error('Invalid saved confirmation');
  return { previewId: value.previewId, roundId: value.roundId, key: value.key };
}

function result(value: unknown) {
  if (!isRecord(value) || value.contractVersion !== '1' || !isRecord(value.result)) throw new Error('Invalid command result');
  return value.result;
}
const root = '/api/v1/rounds';
const page = (cursor?: string) => `?limit=10&order=newest${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
export function accountPractice(scope: AccountScope): PracticeClient {
  return {
    list: cursor => requestJson(`${root}?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, practiceListSchema.parse, { scope }),
    detail: id => requestJson(`${root}/${id}`, raw => {
      const data = practiceReadSchema.parse(raw);
      if (data.round.roundId !== id) throw new Error();
      return data;
    }, { scope }),
    observe: round => requestJson(`${root}/${round.roundId}/observe`, raw => {
      const data = practiceReadSchema.parse(result(raw)), obs = data.observation;
      if (!obs || data.round.roundId !== round.roundId || obs.roundId !== round.roundId || obs.roundVersion !== data.round.stateVersion ||
          obs.valuation.cash !== data.round.cash || obs.policyVersion !== data.round.policyVersion) throw new Error();
      return data;
    }, { method: 'POST', scope, idempotencyKey: newIdempotencyKey(), body: { contractVersion: '1', expectedStateVersion: round.stateVersion } }),
    async change(round, input, key) {
      const { action, ...fields } = input;
      const path = action === 'create' ? root : `${root}/${round!.roundId}/${action}`;
      const body = { contractVersion: '1', ...fields, ...(round && { expectedStateVersion: round.stateVersion }),
        ...(action !== 'create' && action !== 'rules' && { confirmed: true }) };
      return requestJson(path, raw => practiceRoundSchema.parse(result(raw).round), {
        method: action === 'rules' ? 'PATCH' : 'POST', scope, idempotencyKey: key, body
      });
    },
    async preview({ round }, raw) {
      const command = tradeCommandSchema.parse(raw);
      const preview = await requestJson(`${root}/${round.roundId}/trade-previews`, value => parsePreview(value, round.roundId, command), {
        method: 'POST', scope, body: command
      });
      return { preview, command };
    },
    confirm: (pair, review) => requestJson(`/api/v1/trade-previews/${pair.previewId}/confirm`, raw => {
      const receipt = checkReceipt(raw, pair.roundId);
      if (receipt.previewId !== pair.previewId || (review && (receipt.approvalId !== review.preview.approvalId || review.preview.snapshot.snapshotId !== receipt.snapshot.snapshotId ||
        (['amountUsd', 'units', 'acceptedPrice', 'instrumentId', 'action', 'resultingCash', 'realizedPnlUsd', 'basisRemovedUsd', 'roundingResidualUsd'] as const)
          .some(key => review.preview[key] !== receipt[key])))) throw new Error('Receipt mismatch');
      return receipt;
    }, { method: 'POST', scope, idempotencyKey: pair.key, body: { contractVersion: '1' } }),
    history: (id, cursor) => requestJson(`${root}/${id}/history${page(cursor)}`, raw => {
      const data = practiceHistorySchema.parse(raw);
      data.receipts.forEach(r => checkReceipt(r, id));
      return data;
    }, { scope }),
    observations: (id, cursor) => requestJson(`${root}/${id}/observations${page(cursor)}`, raw => {
      const data = observationHistorySchema.parse(raw);
      if (data.observations.some(o => o.roundId !== id)) throw new Error();
      return data;
    }, { scope }),
    receipt: (id, roundId) => requestJson(`/api/v1/receipts/${id}`, raw => {
      const receipt = checkReceipt(raw, roundId);
      if (receipt.receiptId !== id) throw new Error();
      return receipt;
    }, { scope })
  };
}

const messages: Record<string, string> = {
  GUIDED_CONTROLS: 'Only your linked parent can change these rules or start a new guided round.',
  GUIDANCE_CHANGED: 'This approval or agreement changed. Check Family & invitations and review again.',
  EXCEPTION_UNNECESSARY: 'This amount now fits your rules. Review again without using an approval.',
  NETWORK: 'The practice service couldn’t be reached. Check your connection and refresh your portfolio.',
  TIMEOUT: 'The practice service took too long to respond. Check your portfolio before retrying.',
  DATABASE_UNAVAILABLE: 'Practice storage is unavailable. Refresh your portfolio when the service recovers.',
  NUMERIC_POLICY_UNAVAILABLE: 'This round uses a previous accounting policy. Its history remains available.',
  NOT_FOUND: 'This practice record wasn’t found for the signed-in account. Refresh your portfolio or sign in again.',
  INVALID_RESPONSE: 'The practice service returned an unexpected result. Refresh to check your saved round.',
  'OPEN-02_UNIT_VALIDATION': 'Token splits, dividends and unit changes aren’t verified. You can still explore the chart.',
  PRACTICE_NOT_APPROVED: 'Practice trading is unavailable for this asset. Explore its chart or compare past dates in Market Replay.',
  RETRY_REQUIRED: 'Your round is busy. Retry the original request in a moment.',
  'OPEN-01_SOURCE_COVERAGE': 'We do not have reliable enough price coverage for this asset yet.',
  SOURCE_NOT_VALIDATED: 'This source isn’t eligible for practice right now.',
  PRICE_UNAVAILABLE: 'A fresh reference price is unavailable. Try again later.',
  PRICE_STALE: 'That price is too old to use. Check for a fresh price.',
  PROVIDER_NOT_CONFIGURED: 'Market data is taking a breather.',
  LIVE_TRADING_DISABLED: 'Practice is not switched on yet for this service.',
  INSUFFICIENT_CASH: 'Not enough practice cash. Try a smaller amount.',
  INSUFFICIENT_UNITS: 'You don’t hold enough units. Try a smaller amount or sell all.',
  INVALID_AMOUNT: 'Enter $0.01 to $1,000,000 with at most two decimal places. A position can hold up to 10 billion units.',
  INVALID_RULE: 'Use a positive amount or a percentage up to 100, with at most two decimal places.',
  VALIDATION_ERROR: 'Check the amounts and choices, then try again.',
  RULE_BLOCKED: 'This buy exceeds your practice rules. Check the allowed assets, buy amount and allocation limit.',
  LOSS_PAUSED: 'New buys are paused. Review your rules in Portfolio. Eligible sales are still available.',
  LOSS_THRESHOLD_STILL_BREACHED: 'Your loss still meets this limit. Review the threshold or keep buys paused.',
  VALUATION_INCOMPLETE: 'Some prices are missing. A complete valuation is needed for this action.',
  ROUND_ARCHIVED: 'This round is archived. Open Portfolio to see your current round.',
  ACTIVE_ROUND_EXISTS: 'An active round already exists. Refresh to see it.',
  ROUND_CHANGED: 'Your round changed. Review the latest values before trying again.',
  PREVIEW_EXPIRED: 'This preview expired. Review a new price before confirming.',
  PREVIEW_INVALIDATED: 'The round or rules changed. Review the updated trade before confirming.',
  PREVIEW_ALREADY_USED: 'This preview already has a receipt. Check your history.',
  REFRESH_REQUIRED: 'Your portfolio changed. Review a new preview.',
  IDEMPOTENCY_CONFLICT: 'That command was already used. Check your history.',
  AUTH_REQUIRED: 'Your sign-in has run out. Sign in again to see your portfolio.',
  RATE_LIMITED: 'Fledge reached its request limit. Wait a minute, then refresh your portfolio.',
  STORAGE: 'Browser storage is unavailable or full. Check your settings before continuing.'
};
export function describeDisabledReasons(codes: string[]) {
  return (codes.length ? codes : ['']).map(code => messages[code] ?? 'Practice trading is not available for this asset yet.');
}
export function mapTradeError(error: unknown) {
  const code = error instanceof ApiError || error instanceof SimulationError ? error.code : '';
  if (code === 'CSRF_REJECTED' || code === 'ORIGIN_NOT_ALLOWED') {
    return typeof location !== 'undefined' && location.hostname === '127.0.0.1' && location.port === '5173'
      ? 'This address isn’t approved for account changes. Open http://localhost:5173/portfolio and sign in there. Guest rounds stay in the original browser address.'
      : 'This address isn’t approved for account changes. Open Fledge at its usual address and sign in again.';
  }
  if (messages[code]) return messages[code];
  if (error instanceof ApiError) {
    const reference = error.requestId && isOpaqueId(error.requestId) ? ` Reference: ${error.requestId}` : '';
    return (error.uncertain ? 'We couldn’t confirm the result. Check your portfolio before trying again.' : `The practice service declined this request (${error.status}). Refresh your portfolio.`) + reference;
  }
  return 'We could not reach your practice data. Please refresh and try again.';
}
