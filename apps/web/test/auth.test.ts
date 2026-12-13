import assert from 'node:assert/strict';
import { describe, it, type TestContext } from 'node:test';
import { ApiError, requestJson } from '../src/lib/api.ts';
import { authMessage, emailIssue, parseAccount, passwordIssue, submitAuth } from '../src/lib/auth.ts';
import { createSessionStore } from '../src/lib/session.ts';

const teen = { accountId: crypto.randomUUID(), activeRoundId: null, contractVersion: '1', role: 'teen' };
const parent = { ...teen, accountId: crypto.randomUUID(), role: 'parent', activeRoundId: crypto.randomUUID() };
const guest = () => Response.json({ code: 'AUTH_REQUIRED' }, { status: 401 });
const empty = () => new Response(null, { status: 204 });

function deferred() {
  let resolve!: (response: Response) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<Response>((accept, decline) => { resolve = accept; reject = decline; });
  return { promise, resolve, reject };
}

function responses(t: TestContext, ...steps: (Response | Promise<Response>)[]) {
  const requests: RequestInit[] = [];
  t.mock.method(globalThis, 'fetch', async (_: string, init: RequestInit) => {
    requests.push(init);
    const response = steps.shift();
    if (!response) throw new Error('Unexpected request');
    return response;
  });
  return requests;
}

describe('account contract', () => {
  it('rejects missing, unsupported or overbroad account projections', () => {
    assert.deepEqual(parseAccount(parent), parent);
    for (const patch of [{ contractVersion: 1 }, { role: 'learner' }, { role: undefined }, { accountId: 'abc' },
      { activeRoundId: 0 }, { activeRoundId: undefined }, { email: 'unexpected' }]) {
      assert.throws(() => parseAccount({ ...teen, ...patch }));
    }
  });

  it('checks registration in code points and the upper bound in code units without trimming', () => {
    assert.ok(passwordIssue('🌱'.repeat(14), true));
    assert.equal(passwordIssue('🌱'.repeat(15), true), '');
    assert.equal(passwordIssue('🌱'.repeat(64), true), '');
    assert.ok(passwordIssue('🌱'.repeat(64) + ' ', false));
    assert.equal(passwordIssue(' ', false), '');
    assert.ok(passwordIssue('', false));
    assert.equal(emailIssue('  Person+Home@example.invalid '), '');
    assert.ok(emailIssue('name@'));
    assert.ok(emailIssue('a'.repeat(240) + '@example.invalid'));
  });

  it('sends exact password text, strict JSON bodies and cookies, including empty logout and reset responses', async t => {
    const signal = new AbortController().signal;
    const requests = responses(t, Response.json(teen, { status: 201 }), Response.json(teen), empty(), empty());
    const email = ' Test@EXAMPLE.invalid ';
    const password = ` ${crypto.randomUUID()} `;
    await submitAuth({ type: 'sign-up', email, password, role: 'teen' }, signal);
    await submitAuth({ type: 'sign-in', email, password }, signal);
    await submitAuth({ type: 'sign-out' }, signal);
    await submitAuth({ type: 'reset-password', token: 'x'.repeat(43), password }, signal);
    for (const request of requests) {
      assert.equal(request.credentials, 'include');
      assert.equal(request.method, 'POST');
      assert.equal(new Headers(request.headers).get('content-type'), 'application/json');
    }
    const bodies = requests.map(req => JSON.parse(String(req.body)));
    assert.deepEqual(bodies[0], { email: 'test@example.invalid', password, role: 'teen' });
    assert.deepEqual(bodies[1], { email: 'test@example.invalid', password });
    assert.deepEqual(bodies[2], {});
    assert.deepEqual(bodies[3], { token: 'x'.repeat(43), password });
  });

  it('reports unavailable recovery separately and rejects a malformed acknowledgement', async t => {
    responses(t, Response.json({ code: 'AUTH_RECOVERY_UNAVAILABLE', requestId: 'test-id' }, { status: 503 }), Response.json({}, { status: 202 }));
    const forgot = () => submitAuth({ type: 'forgot-password', email: 'test@example.invalid' }, new AbortController().signal);
    await assert.rejects(forgot, (error: unknown) => {
      assert.ok(error instanceof ApiError && !error.uncertain);
      assert.equal(error.requestId, 'test-id');
      assert.match(authMessage(error), /unavailable/);
      return true;
    });
    await assert.rejects(forgot, { code: 'INVALID_RESPONSE', uncertain: true });
  });
});

describe('cookie session ownership', () => {
  it('shares concurrent restoration and never turns a broken service into logout', async t => {
    const store = createSessionStore();
    const calls = responses(t, new Response('bad gateway', { status: 502 }), new Response('bad data'),
      Response.json({}, { status: 401 }), guest(), Response.json(teen), guest());
    assert.equal(store.read().session.status, 'restoring');
    await Promise.all([store.refresh(), store.refresh()]);
    assert.equal(calls.length, 1);
    assert.equal(store.read().session.status, 'unavailable');
    for (const expected of ['unavailable', 'unavailable', 'signed-out', 'authenticated', 'expired', 'unavailable']) {
      await store.refresh();
      assert.equal(store.read().session.status, expected);
    }
  });

  it('never publishes an account from a POST when the browser rejected the cookie', async t => {
    const store = createSessionStore();
    responses(t, guest(), Response.json(teen), guest());
    await store.refresh();
    await assert.rejects(store.submit({ type: 'sign-in', email: 'test@example.invalid', password: 'x' }), { code: 'COOKIE_UNCONFIRMED' });
    assert.equal(store.read().session.status, 'signed-out');
  });

  it('waits for a new check if the session changed between sign-in and confirmation', async t => {
    const store = createSessionStore();
    responses(t, guest(), Response.json(teen), Response.json(parent), Response.json(parent));
    await store.refresh();
    const published: string[] = [];
    store.subscribe(() => {
      const { session } = store.read();
      if (session.status === 'authenticated') published.push(session.account.accountId);
    });
    await assert.rejects(store.submit({ type: 'sign-in', email: 'test@example.invalid', password: 'x' }), { code: 'COOKIE_UNCONFIRMED' });
    const { session } = store.read();
    assert.ok(session.status === 'unavailable' && !session.guestStorage);
    assert.deepEqual(published, []);
    await store.refresh();
    assert.deepEqual(published, [parent.accountId]);
  });

  it('closes private reads on an outage without silently switching notebooks', async t => {
    const store = createSessionStore();
    const outage = () => Response.json({ code: 'DATABASE_UNAVAILABLE' }, { status: 503 });
    responses(t, Response.json(teen), outage(), outage(), Response.json(teen), outage());
    await store.refresh();
    const initial = store.read().session;
    assert.ok(initial.status === 'authenticated');
    await store.refresh();
    assert.ok(initial.scope.signal.aborted);
    const unavailable = store.read().session;
    assert.ok(unavailable.status === 'unavailable' && !unavailable.guestStorage);
    store.openGuestNotebook();
    await store.refresh();
    const offlineGuest = store.read().session;
    assert.ok(offlineGuest.status === 'unavailable' && offlineGuest.guestStorage);
    await store.refresh();
    const recovered = store.read().session;
    assert.ok(recovered.status === 'authenticated' && !recovered.scope.signal.aborted);
    initial.scope.expire();
    assert.equal(store.read().session.status, 'authenticated');
    await store.refresh();
    const offlineAgain = store.read().session;
    assert.ok(offlineAgain.status === 'unavailable' && !offlineAgain.guestStorage);
  });

  it('keeps a role change in the same account scope and reconciles a lost save without resending', async t => {
    const store = createSessionStore();
    const calls = responses(t, Response.json(teen), Response.json(teen), new Response(null, { status: 502 }),
      Response.json({ ...teen, role: 'parent' }));
    await store.refresh();
    const initial = store.read().session;
    assert.ok(initial.status === 'authenticated');
    await assert.rejects(store.submit({ type: 'role', role: 'parent' }), { uncertain: true });
    const current = store.read().session;
    assert.ok(current.status === 'authenticated' && current.account.role === 'parent');
    assert.equal(current.scope, initial.scope);
    assert.deepEqual(calls.map(c => c.method), ['GET', 'GET', 'PATCH', 'GET']);
  });

  it('blocks duplicate submissions and reconciles a lost response by reading the session once', async t => {
    const store = createSessionStore();
    const lost = deferred();
    const calls = responses(t, guest(), lost.promise, Response.json(teen));
    await store.refresh();
    const action = { type: 'sign-in', email: 'test@example.invalid', password: 'x' } as const;
    const pending = store.submit(action);
    await assert.rejects(store.submit(action), { code: 'CANCELLED' });
    lost.reject(new TypeError('connection lost'));
    await assert.rejects(pending, { code: 'NETWORK', uncertain: true });
    assert.equal(store.read().session.status, 'authenticated');
    assert.equal(store.read().pending, null);
    assert.deepEqual(calls.map(c => c.method), ['GET', 'POST', 'GET']);
  });

  it('discards a stale restoration and late private response after logout, even if fetch ignores abort', async t => {
    const store = createSessionStore();
    const stale = deferred();
    const privateRead = deferred();
    responses(t, Response.json(teen), stale.promise, privateRead.promise, Response.json(teen), empty());
    await store.refresh();
    const session = store.read().session;
    assert.ok(session.status === 'authenticated');
    const refresh = store.refresh();
    const read = requestJson('/private', data => data, { scope: session.scope });
    await store.submit({ type: 'sign-out' });
    assert.ok(session.scope.signal.aborted);
    stale.resolve(Response.json(teen));
    privateRead.resolve(Response.json({ private: true }));
    await refresh;
    await assert.rejects(read, { code: 'CANCELLED' });
    assert.equal(store.read().session.status, 'signed-out');
  });

  it('checks the current cookie before saving a starting view and expires only the current scope', async t => {
    const store = createSessionStore();
    const calls = responses(t, Response.json(teen), Response.json(parent), guest());
    await store.refresh();
    const old = store.read().session;
    assert.ok(old.status === 'authenticated');
    await assert.rejects(store.submit({ type: 'role', role: 'parent' }), { code: 'CANCELLED' });
    assert.ok(old.scope.signal.aborted);
    old.scope.expire();
    const current = store.read().session;
    assert.ok(current.status === 'authenticated' && current.account.accountId === parent.accountId);
    await assert.rejects(requestJson('/private', data => data, { scope: current.scope }), { code: 'AUTH_REQUIRED' });
    assert.equal(store.read().session.status, 'expired');
    assert.ok(calls.every(c => c.method === 'GET'));
  });
});
