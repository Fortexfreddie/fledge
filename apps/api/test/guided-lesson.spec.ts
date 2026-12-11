import { applyReplayAction, initialReplayState, lessonView, type ReplayAction } from '../src/modules/replay/replay-workflow';

test('a family request uses the accepted limit and a cancelled approval cannot fill', () => {
  const state = initialReplayState();
  const now = new Date('2026-12-11T12:00:00Z');
  const terms = { limitPercent: '25' };
  const request: ReplayAction = { type: 'request-exception', expectedVersion: 0, amountUsd: '5.00' };
  expect(() => applyReplayAction(state, 'learner', request, now, { limitPercent: '30' })).toThrow(expect.objectContaining({ code: 'WITHIN_LIMIT' }));
  const requested = applyReplayAction(state, 'learner', request, now, terms);
  const id = requested.request!.id;
  const decision: ReplayAction = { type: 'decide', expectedVersion: 1, requestId: id, decision: 'approve' };
  expect(() => applyReplayAction(requested, 'learner', decision, now, terms)).toThrow(expect.objectContaining({ code: 'FAMILY_ROLE_REQUIRED' }));
  const approved = applyReplayAction(requested, 'guardian', decision, now, terms);
  expect(lessonView(approved, 'learner', 2).portfolio).toEqual(lessonView(state, 'learner', 0).portfolio);
  const cancelled = applyReplayAction(approved, 'learner', { type: 'cancel-request', expectedVersion: 2, requestId: id }, now, terms);
  expect(cancelled.request?.status).toBe('cancelled');
  const confirmation: ReplayAction = {
    type: 'confirm-buy', expectedVersion: 3, amountUsd: '5.00', date: '2026-12-06', acceptedPriceUsd: '1.2370624567093125',
    privateContent: { reason: 'learn' }, exceptionId: id
  };
  expect(() => applyReplayAction(cancelled, 'guardian', confirmation, now, terms)).toThrow(expect.objectContaining({ code: 'FAMILY_ROLE_REQUIRED' }));
  expect(() => applyReplayAction(cancelled, 'learner', confirmation, now, terms)).toThrow(expect.objectContaining({ code: 'EXCEPTION_REQUIRED' }));
  expect(cancelled.outcome).toBeNull();
});
