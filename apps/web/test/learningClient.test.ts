import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { answerAttempt, checkSample, mapLearningError, startAttempt } from '../src/lib/learning.ts';
import { LearningApiError } from '../src/lib/learning.ts';

const originalFetch = globalThis.fetch;
let captured: { url: string; init?: RequestInit }[] = [];

function mockFetch(body: unknown, ok = true, status = 200) {
  captured = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    captured.push({ url: String(url), init });
    return {
      ok,
      status,
      json: async () => body
    } as Response;
  }) as typeof fetch;
}

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('learning client payloads (fixture fetch)', () => {
  it('starts attempts with contract version and idempotency key', async () => {
    mockFetch({ attemptId: 'a1' });
    await startAttempt({ kind: 'mission', missionId: 'm1' }, 'fixed-key-123');
    assert.equal(captured[0]?.url, '/api/v1/learning/attempts');
    const headers = captured[0]?.init?.headers as Record<string, string>;
    assert.equal(headers['idempotency-key'], 'fixed-key-123');
    assert.deepEqual(JSON.parse(String(captured[0]?.init?.body)), { contractVersion: '1', kind: 'mission', missionId: 'm1' });
  });

  it('sends answer actions with the expected version', async () => {
    mockFetch({ attempt: { version: 2 } });
    await answerAttempt('att-1', 1, 'q1', 'c2', 'fixed-key-456');
    assert.deepEqual(JSON.parse(String(captured[0]?.init?.body)), {
      contractVersion: '1', type: 'answer', expectedVersion: 1, questionId: 'q1', choiceId: 'c2'
    });
  });

  it('checks the public sample without idempotency (stateless)', async () => {
    mockFetch({ correct: true, feedback: 'yes', xpAwarded: 0, persistent: false });
    await checkSample('crypto-history-v1', 'q1', 'c1');
    assert.equal(captured[0]?.url, '/api/v1/learning/sample/check');
    assert.deepEqual(JSON.parse(String(captured[0]?.init?.body)), {
      contractVersion: '1', contentVersion: 'crypto-history-v1', questionId: 'q1', choiceId: 'c1'
    });
  });

  it('maps server failures to calm copy', () => {
    assert.match(mapLearningError(new LearningApiError(401, 'AUTH_REQUIRED', 'x')).title, /Sign in/);
    assert.match(mapLearningError(new LearningApiError(409, 'LEARNING_REVIEW_NOT_DUE', 'x')).title, /No review is due/);
    assert.match(mapLearningError(new LearningApiError(429, 'RATE_LIMITED', 'x')).message, /Wait a moment/);
  });
});
