import assert from 'node:assert/strict';
import { describe, it, type TestContext } from 'node:test';
import { ApiError, type AccountScope } from '../src/lib/api.ts';
import {
  attemptAction, changeTimeZone, checkSample, getAttempt, getCourse, getLearningHome, getNotebook, notebookAction, startAttempt,
  type LearningAttemptView, type LearningNotebookAction
} from '../src/lib/learningApi.ts';

const signal = new AbortController().signal;
const scope: AccountScope = { signal, expire() { assert.fail('Unexpected expiry'); } };
const now = '2026-12-14T09:00:00.000Z';
const source = { label: 'Source', url: 'https://example.invalid/source' };
const question = {
  id: 'q', prompt: 'Which?', kind: 'single-choice', xp: 10, choices: [{ id: 'a', text: 'First' }, { id: 'b', text: 'Second' }]
} as const;
const card = { id: 'card', title: 'Idea', note: 'Context', story: 'A story', sources: [source], historicalDate: null, discoveries: [],
  question: { ...question, choices: [...question.choices] } };
const attempt: LearningAttemptView = {
  contractVersion: '1', kind: 'mission', title: 'History', courseId: 'crypto', missionId: 'topic', activityId: 'topic',
  contentVersion: 'v1', attemptId: crypto.randomUUID(), createdAt: now, completedAt: null, eligibleLocalDate: null,
  nextReviewLocalDate: null, version: 3, resource: null, sources: [source], totalXp: 80, cards: [card], questions: [card.question],
  nextQuestionId: 'q', progress: [{ questionId: 'q', answers: 1, hintUsed: true, firstTryCorrect: false, completedAt: null,
    lastChoiceId: 'b', feedback: 'Try again.' }]
};
const save = { contractVersion: '1', type: 'save', contentVersion: 'v1', itemId: 'card', note: ' A note ', expectedVersion: 0 } as const;
const entry = { itemId: 'card', title: 'Idea', cardId: 'card', missionId: 'topic', version: 1, contentVersion: 'v1',
  createdAt: now, updatedAt: now, sources: [source], note: 'A note', authoredNote: 'Context' };
const calls = (t: TestContext, ...responses: (Response | Promise<Response>)[]) => {
  const results: { path: string; method?: string; key: string | null; body: unknown; credentials?: string }[] = [];
  t.mock.method(globalThis, 'fetch', (path: string, options: RequestInit) => {
    results.push({ path, method: options.method, key: new Headers(options.headers).get('idempotency-key'), body: options.body, credentials: options.credentials });
    return responses.shift();
  });
  return results;
};

describe('course response boundary', () => {
  it('validates source links, the requested version, sample membership and unique content', async t => {
    const missions = Array.from({ length: 6 }, (_, i) => ({ id: `m${i}`, title: 'Story', invitation: 'Read on',
      cards: [0, 1].map(j => ({ ...card, id: `c${i}${j}`, question: { ...question, id: `q${i}${j}` } })) }));
    const course = { contractVersion: '1', title: 'Course', courseId: 'c', contentVersion: 'v1', sampleCardId: 'c00', coreXpAvailable: 120, missions, challenges: [] };
    const unsafe = structuredClone(course);
    unsafe.missions[0]!.cards[0]!.sources[0]!.url = 'http://example.invalid';
    const requests = calls(t, ...[course, unsafe, { ...course, contentVersion: 'v2' }, { ...course, sampleCardId: 'absent' },
      { ...course, missions: Array(6).fill(missions[0]) }].map(data => Response.json(data)));
    assert.deepEqual(await getCourse(signal, 'v1'), course);
    for (let i = 0; i < 4; i++) await assert.rejects(getCourse(signal, 'v1'), { code: 'INVALID_RESPONSE' });
    assert.ok(requests.every(r => r.credentials === 'omit' && r.path === '/api/v1/learning/course?contentVersion=v1'));
  });

  it('never sends session data or accepts a saved or scored public sample', async t => {
    const result = { contractVersion: '1', contentVersion: 'v1', questionId: 'q', correct: false, feedback: 'Not yet.', xpAwarded: 0, persistent: false, nextCardId: 'card' };
    const requests = calls(t, ...[result, { ...result, xpAwarded: 10 }, { ...result, persistent: true }, { ...result, questionId: 'other' }].map(v => Response.json(v)));
    const submit = () => checkSample('v1', 'q', 'b', signal);
    assert.deepEqual(await submit(), result);
    for (let i = 0; i < 3; i++) await assert.rejects(submit(), { code: 'INVALID_RESPONSE' });
    assert.ok(requests.every(r => !r.key && r.credentials === 'omit' && r.method === 'POST'));
  });

  it('rejects the wrong activity, extra answer keys and contradictory resume data', async t => {
    const requests = calls(t, ...[attempt, { ...attempt, attemptId: crypto.randomUUID() }, { ...attempt, nextQuestionId: null },
      { ...attempt, progress: [] }, { ...attempt, answerKey: 'a' }, { ...attempt, missionId: 'another' }].map(v => Response.json(v)));
    const load = () => getAttempt(attempt.attemptId, scope, signal);
    assert.deepEqual(await load(), attempt);
    for (let i = 0; i < 4; i++) await assert.rejects(load(), { code: 'INVALID_RESPONSE' });
    await assert.rejects(startAttempt(scope, { contractVersion: '1', kind: 'mission', missionId: 'topic' })(signal), { uncertain: true });
    assert.throws(() => getAttempt('../home', scope, signal));
    assert.equal(requests.length, 6);
    assert.ok(requests.every(r => r.credentials === 'include'));
  });

  it('replays a lost answer exactly, trusts zero XP, and binds a new key to a different action', async t => {
    const next = { ...attempt, version: 4, completedAt: now, nextQuestionId: null,
      progress: [{ ...attempt.progress[0], answers: 2, lastChoiceId: 'a', feedback: 'Yes.', completedAt: now }] };
    const result = { contractVersion: '1', attempt: next, questionId: 'q', correct: true, type: 'answer', feedback: 'Yes.', dailyCreditAwarded: false, xpAwarded: 0 };
    const sent = calls(t, new Response(null, { status: 502 }), Response.json(result), Response.json(result));
    const input = { contractVersion: '1', type: 'answer', expectedVersion: 3, questionId: 'q', choiceId: 'a' } as const;
    const send = attemptAction(scope, attempt, input);
    await assert.rejects(send(signal), { uncertain: true });
    const response = await send(signal);
    assert.equal(response.attempt.totalXp, 80);
    assert.equal(response.xpAwarded, 0);
    assert.deepEqual(sent[0], sent[1]);
    assert.ok(sent[0]?.key);
    assert.deepEqual(JSON.parse(String(sent[0].body)), input);
    await assert.rejects(attemptAction(scope, attempt, { contractVersion: '1', type: 'hint', questionId: 'q', expectedVersion: 3 })(signal), { code: 'INVALID_RESPONSE' });
    assert.notEqual(sent[0].key, sent[2]?.key);
    assert.deepEqual(JSON.parse(String(sent[2]?.body)), { contractVersion: '1', type: 'hint', expectedVersion: 3, questionId: 'q' });
    assert.throws(() => attemptAction(scope, attempt, { ...input, expectedVersion: 2 }));
  });

  it('uses the private preferences contract without sending client dates or account IDs', async t => {
    const data = { contractVersion: '1', timeZone: 'Africa/Lagos', timeZoneLocked: false };
    const sent = calls(t, Response.json(data));
    assert.deepEqual(await changeTimeZone(scope, 'Africa/Lagos')(signal), data);
    assert.equal(sent[0]?.method, 'PATCH');
    assert.deepEqual(JSON.parse(String(sent[0]?.body)), { contractVersion: '1', timeZone: 'Africa/Lagos' });
    assert.ok(sent[0]?.key);
    assert.throws(() => changeTimeZone(scope, 'Not a zone'));
  });
});

describe('private learning data', () => {
  it('loads all pages and fails closed on duplicate pages or corrupted notes', async t => {
    const first = { contractVersion: '1', entries: [entry], nextCursor: entry.itemId };
    const other = { ...entry, itemId: 'discovery' };
    const sent = calls(t, ...[first, { ...first, entries: [other], nextCursor: null }, first, first, { ...first, entries: [{ ...entry, note: null }] }].map(data => Response.json(data)));
    const data = await getNotebook(scope, signal);
    assert.deepEqual([...data.values()], [entry, other]);
    assert.ok(sent[1]?.path.endsWith('&cursor=card'));
    await assert.rejects(getNotebook(scope, signal), { code: 'INVALID_RESPONSE' });
    await assert.rejects(getNotebook(scope, signal), { code: 'INVALID_RESPONSE' });
  });

  it('keeps exact notebook input on retry and respects the current removal projection', async t => {
    const sent = calls(t, new Response(null, { status: 429 }), Response.json({ contractVersion: '1', type: 'save', itemId: 'card', xpAwarded: 0, version: 2, entry: null }));
    const input: LearningNotebookAction = { ...save };
    const send = notebookAction(scope, input);
    await assert.rejects(send(signal), { status: 429 });
    input.note = 'Another draft';
    assert.equal((await send(signal)).entry, null);
    assert.deepEqual(sent[0], sent[1]);
    assert.deepEqual(JSON.parse(String(sent[0]?.body)), { ...save, note: 'A note' });
    assert.doesNotThrow(() => notebookAction(scope, { ...save, note: '🌱'.repeat(1000) }));
    assert.throws(() => notebookAction(scope, { ...save, note: '🌱'.repeat(1001) }));
  });

  it('retains only bounded conflict versions and rejects mismatched notebook successes', async t => {
    const conflict = (currentVersion: unknown) => Response.json({ code: 'LEARNING_NOTEBOOK_CHANGED', details: { currentVersion, note: 'do not render' } }, { status: 409 });
    const result = { contractVersion: '1', type: 'save', itemId: 'card', xpAwarded: 0, version: 1, entry };
    calls(t, conflict(2), conflict('2'), Response.json({ ...result, itemId: 'other' }), Response.json({ ...result, xpAwarded: 10 }), Response.json(result));
    const send = notebookAction(scope, save);
    for (const version of [2, undefined]) {
      await assert.rejects(send(signal), (error: unknown) => {
        assert.ok(error instanceof ApiError && !error.uncertain);
        assert.equal(error.currentVersion, version);
        assert.ok(!JSON.stringify(error).includes('do not render'));
        return true;
      });
    }
    for (let i = 0; i < 2; i++) await assert.rejects(send(signal), { code: 'INVALID_RESPONSE', uncertain: true });
    assert.deepEqual(await send(signal), result);
  });

  it('closes the owner on expiry and discards private responses arriving after cancellation', async t => {
    const owner = new AbortController();
    let finish!: (r: Response) => void;
    const late = new Promise<Response>(resolve => { finish = resolve; });
    calls(t, late, Response.json({ code: 'AUTH_REQUIRED' }, { status: 401 }));
    const mine = { signal: owner.signal, expire: () => owner.abort() };
    const pending = getNotebook(mine, signal);
    await assert.rejects(getLearningHome(mine, signal), { code: 'AUTH_REQUIRED' });
    finish(Response.json({ contractVersion: '1', entries: [entry], nextCursor: null }));
    await assert.rejects(pending, { code: 'CANCELLED' });
    await assert.rejects(notebookAction(mine, save)(signal), { code: 'CANCELLED' });
  });
});
