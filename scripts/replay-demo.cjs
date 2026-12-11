// Walk the same HTTP routes as the UI. All credentials belong to this one fictional session.
const assert = require('node:assert/strict');

async function run() {
  const api = new URL('/api/v1/replay/', process.argv[2] ?? 'http://127.0.0.1:3000');
  async function request(path, body, token) {
    const response = await fetch(new URL(path, api), {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error', signal: AbortSignal.timeout(20000)
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(`${path} returned HTTP ${response.status} (${error.code ?? 'unknown error'}).`);
    }
    return response.json();
  }

  const lesson = await request('lesson');
  console.log(`${lesson.title} | ${lesson.source.provider} | ${lesson.marketData.delivery}`);
  console.log(`${lesson.source.attribution.label} · ${lesson.source.attribution.url}`);
  const initial = lesson.observations[0];
  const amount = lesson.suggestedBuyUsd;
  const preview = (date) => request(`preview?date=${date}&amountUsd=${amount}`);
  const [first, second] = await Promise.all([preview(initial.date), preview(lesson.decisionDate)]);
  assert.equal(first.allowed, true);
  assert.equal(second.reason, 'MAX_ALLOCATION');
  for (const quote of [first, second]) {
    const allocation = Number(quote.after.allocationPercent).toFixed(4);
    console.log(`${quote.date} | $${amount} buy → ${allocation}% RAY | within-limit maximum $${quote.maxAllowedBuyUsd}`);
  }

  const { session, learnerToken, guardianToken } = await request('sessions', {});
  const actions = `sessions/${session.id}/actions`;
  const asked = await request(actions, {
    type: 'request-exception', expectedVersion: session.version, amountUsd: amount, sharedMessage: 'Can we try this amount once?'
  }, learnerToken);
  const approved = await request(actions, {
    type: 'decide', expectedVersion: asked.version, requestId: asked.request.id, decision: 'approve'
  }, guardianToken);
  assert.equal(approved.outcome, null);
  assert.equal(approved.portfolio.cashUsd, session.portfolio.cashUsd);
  console.log(`Guardian approved once. Practice cash is still $${approved.portfolio.cashUsd}.`);
  const confirmed = await request(actions, {
    type: 'confirm-buy', expectedVersion: approved.version, amountUsd: amount, date: second.date,
    acceptedPriceUsd: second.priceUsd, exceptionId: approved.request.id, privateContent: { reason: 'learn' }
  }, learnerToken);
  assert.equal(confirmed.request.status, 'consumed');
  assert.equal(confirmed.outcome.receipt.appliedExceptionId, approved.request.id);
  const guardian = await request(`sessions/${session.id}`, undefined, guardianToken);
  assert.equal(Object.hasOwn(guardian, 'privateContent'), false);
  console.log(`Learner confirmed one paper buy. Remaining practice cash $${confirmed.portfolio.cashUsd}. Receipt ${confirmed.outcome.receipt.id}.`);
}

run().catch((error) => {
  console.error(`Replay walkthrough failed. ${error.message}`);
  process.exitCode = 1;
});
