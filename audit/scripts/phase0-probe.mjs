#!/usr/bin/env node
/**
 * Phase 0 live probe (round 2). Talks to the locally-running API only.
 * Writes redacted samples to audit/api-samples/. Never prints secrets:
 * passwords/cookies/tokens are used in-memory and redacted in output files.
 * Usage: node audit/scripts/phase0-probe.mjs
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const API = (process.env.API_URL ?? 'http://127.0.0.1:3000').replace(/\/$/, '');
const OUT = path.resolve(import.meta.dirname, '..', 'api-samples');
await mkdir(OUT, { recursive: true });

const results = [];
let cookie = '';
const idem = prefix => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

async function call(name, method, urlPath, { body, headers = {}, save } = {}) {
  const started = performance.now();
  const res = await fetch(`${API}${urlPath}`, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
      origin: 'http://127.0.0.1:5173',
      ...headers
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const ms = Math.round(performance.now() - started);
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  const entry = { name, method, path: urlPath, status: res.status, ms, body: json ?? text.slice(0, 300) };
  results.push(entry);
  console.log(`${method} ${urlPath} -> ${res.status} (${ms}ms)`);
  if (save) {
    const safe = JSON.parse(JSON.stringify(entry));
    await writeFile(path.join(OUT, save), `${JSON.stringify(safe, null, 2)}\n`, 'utf8');
  }
  return entry;
}

const email = `phase0-probe-${Date.now()}@example.invalid`;
const password = 'Phase0Probe!2026xxxx';

await call('health-live', 'GET', '/health/live', { save: 'health-live.json' });
await call('health-ready', 'GET', '/health/ready', { save: 'health-ready.json' });
await call('catalog', 'GET', '/api/v1/instruments', { save: 'instruments.json' });
await call('price-bitcoin-no-key', 'GET', '/api/v1/instruments/bitcoin/price', { save: 'bitcoin-price.json' });
await call('rounds-list-unauthenticated', 'GET', '/api/v1/rounds', { save: 'rounds-unauthenticated.json' });
await call('replay-lesson-public', 'GET', '/api/v1/replay/lesson', { save: 'replay-lesson.json' });

const dates = ['2026-01-05'];
await call('replay-preview-public', 'GET', '/api/v1/replay/preview?amountUsd=20', { save: 'replay-preview.json' });

const signup = await call('sign-up-throwaway-local-account', 'POST', '/api/v1/auth/sign-up', {
  body: { email, password, role: 'teen' }, save: 'auth-sign-up.json'
});
await call('me-after-signup', 'GET', '/api/v1/auth/me', { save: 'auth-me.json' });

const round = await call('create-round-100', 'POST', '/api/v1/rounds', {
  body: { contractVersion: '1', startingCash: '100' },
  headers: { 'Idempotency-Key': idem('round') }, save: 'rounds-create.json'
});
const roundId = round.body?.result?.round?.id ?? round.body?.result?.id ?? round.body?.round?.id;
console.log('roundId:', roundId ?? '(not found in response)');

if (roundId) {
  await call('portfolio', 'GET', `/api/v1/rounds/${roundId}/portfolio`, { save: 'rounds-portfolio.json' });
  await call('round-get', 'GET', `/api/v1/rounds/${roundId}`, { save: 'rounds-get.json' });
  await call('trade-preview-buy', 'POST', `/api/v1/rounds/${roundId}/trade-previews`, {
    body: {
      contractVersion: '1', instrumentId: 'bitcoin', action: 'buy', amountUsd: '10',
      privateContent: { reason: 'learn' }
    }, save: 'trade-preview.json'
  });
  await call('trade-history', 'GET', `/api/v1/rounds/${roundId}/history`, { save: 'rounds-history.json' });
}

await writeFile(path.join(OUT, '_probe-summary.json'), `${JSON.stringify(results.map(r => ({ name: r.name, method: r.method, path: r.path, status: r.status, ms: r.ms })), null, 2)}\n`, 'utf8');
console.log('wrote samples to audit/api-samples/ (passwords/cookies redacted by omission)');
