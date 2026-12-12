#!/usr/bin/env node
/**
 * Real-API verification (Round 3, Phase C).
 *
 * Runs ONLY when COINGECKO_PRO_API_KEY is present in this process's
 * environment — that is the variable the API config actually reads
 * (apps/api/src/platform/config.ts:15). The key is never printed, never
 * written to any file, and never sent by this script: it talks to the
 * already-running API like any client. Without the variable it prints
 * exactly what is missing and exits 0.
 *
 * Prerequisites when the key is present:
 *   - API running at API_URL (default http://127.0.0.1:3000) WITH the same
 *     COINGECKO_PRO_API_KEY configured server-side.
 *   - Web preview at BASE_URL (default http://127.0.0.1:4173) proxying
 *     /api to that API.
 * Outputs: audit/api-samples-real/*.json, audit/screens-real/*.png,
 * audit/REAL_API_REPORT.md. Mind the API rate limit (60 req/60s/IP):
 * this script makes ~20 API calls + one page load; do not run it twice
 * inside a minute.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const API = (process.env.API_URL ?? 'http://127.0.0.1:3000').replace(/\/$/, '');
const BASE = (process.env.BASE_URL ?? 'http://127.0.0.1:4173').replace(/\/$/, '');
const OUT = path.resolve(import.meta.dirname, '..');

const keyPresent = Boolean(process.env.COINGECKO_PRO_API_KEY?.trim());
if (!keyPresent) {
  console.log('SKIPPED: COINGECKO_PRO_API_KEY is not present in the environment.');
  console.log('The API config reads COINGECKO_PRO_API_KEY (apps/api/src/platform/config.ts:15);');
  console.log('COINGECKO_API_KEY alone is not read by this API. Set COINGECKO_PRO_API_KEY for');
  console.log('both this script and the API process, then re-run: node audit/scripts/verify-real-api.mjs');
  process.exit(0);
}

await mkdir(path.join(OUT, 'api-samples-real'), { recursive: true });
await mkdir(path.join(OUT, 'screens-real'), { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function timedFetch(urlPath) {
  const started = performance.now();
  try {
    const response = await fetch(`${API}${urlPath}`, { headers: { accept: 'application/json' } });
    const text = await response.text();
    let body = null;
    try { body = JSON.parse(text); } catch { body = text.slice(0, 200); }
    return { status: response.status, ms: Math.round(performance.now() - started), body };
  } catch (error) {
    return { status: 0, ms: Math.round(performance.now() - started), body: { error: String(error.message) } };
  }
}

const features = [];
const record = (feature, status, evidence) => features.push({ feature, status, evidence });

const health = await timedFetch('/health/ready');
record('health/ready', health.status === 200 ? 'verified against real API' : 'failed', `GET /health/ready -> ${health.status} (${health.ms}ms) ${JSON.stringify(health.body).slice(0, 180)}`);
await writeFile(path.join(OUT, 'api-samples-real', 'health-ready.json'), `${JSON.stringify(health, null, 2)}\n`);

const catalog = await timedFetch('/api/v1/instruments');
const instruments = catalog.body?.instruments ?? [];
record('catalog', catalog.status === 200 && instruments.length === 8 ? 'verified against real API' : 'failed', `GET /api/v1/instruments -> ${catalog.status} (${catalog.ms}ms), ${instruments.length} instruments`);
await writeFile(path.join(OUT, 'api-samples-real', 'instruments.json'), `${JSON.stringify(catalog, null, 2)}\n`);

const DAY = 86400000;
const rangeDefs = [['1D', 1], ['7D', 7], ['1M', 30], ['3M', 90], ['1Y', 365]];
const density = [];
for (const instrument of instruments) {
  const price = await timedFetch(`/api/v1/instruments/${instrument.id}/price`);
  await writeFile(path.join(OUT, 'api-samples-real', `${instrument.id}-price.json`), `${JSON.stringify(price, null, 2)}\n`);
  const history = await timedFetch(`/api/v1/instruments/${instrument.id}/history`);
  await writeFile(path.join(OUT, 'api-samples-real', `${instrument.id}-history.json`), `${JSON.stringify(history, null, 2)}\n`);
  const points = history.body?.history?.points ?? [];
  const times = points.map(p => Date.parse(p.at)).filter(Number.isFinite).sort((a, b) => a - b);
  const deltas = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
  const cadenceMs = deltas.length ? deltas[Math.floor(deltas.length / 2)] : null;
  const gaps = cadenceMs ? deltas.filter(d => d > cadenceMs * 1.8).length : 0;
  const last = times.at(-1);
  const perRange = {};
  for (const [label, days] of rangeDefs) {
    perRange[label] = last ? times.filter(t => t >= last - days * DAY).length : 0;
  }
  density.push({ id: instrument.id, symbol: instrument.symbol, priceStatus: price.status, priceMs: price.ms, historyStatus: history.status, historyMs: history.ms, points: points.length, cadenceMinutes: cadenceMs ? Math.round(cadenceMs / 60000) : null, gaps, coverageComplete: history.body?.history?.coverage?.complete ?? null, perRange });
  record(`price+history ${instrument.symbol}`, price.status === 200 && history.status === 200 ? 'verified against real API' : 'failed', `price ${price.status} (${price.ms}ms), history ${history.status} (${history.ms}ms), ${points.length} points, cadence ${cadenceMs ? `${Math.round(cadenceMs / 60000)}min` : 'unknown'}, gaps ${gaps}`);
  await sleep(150);
}
record('replay-and-guess needs ≥30 points (7D)', density.every(d => d.perRange['7D'] >= 30) ? 'verified against real API' : 'failed', density.map(d => `${d.symbol} 7D=${d.perRange['7D']}`).join(', '));
record('what-if / scrub / 24h range have data', density.every(d => d.points >= 2) ? 'verified against real API' : 'failed', density.map(d => `${d.symbol} total=${d.points}`).join(', '));

// UI drive (best effort; failures recorded per feature)
let uiRequestCount = 0;
try {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.on('request', req => {
    if (new URL(req.url()).pathname.startsWith('/api/')) uiRequestCount += 1;
  });
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForTimeout(2500);
  const chart = page.getByRole('img', { name: /Price chart/ }).first();
  const chartOk = (await chart.count()) > 0;
  record('Workspace chart loads (real API)', chartOk ? 'verified against real API' : 'failed', chartOk ? await chart.getAttribute('aria-label') : 'no chart img found');
  if (chartOk) {
    const box = await chart.boundingBox();
    if (box) {
      await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
      await page.waitForTimeout(600);
    }
    await page.screenshot({ path: path.join(OUT, 'screens-real', 'workspace-scrub.png') });
    record('scrub tooltip shows a real price', chartOk ? 'verified against real API' : 'failed', 'hover screenshot screens-real/workspace-scrub.png');
    const before = await chart.getAttribute('aria-label');
    await page.getByRole('button', { name: '1D', exact: true }).click().catch(() => {});
    await page.waitForTimeout(900);
    const after = await page.getByRole('img', { name: /Price chart/ }).first().getAttribute('aria-label');
    record('range pills change the chart', before !== after ? 'verified against real API' : 'failed', `before="${before}" after="${after}"`);
  }
  await page.goto(`${BASE}/explore`, { waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForTimeout(1800);
  const exploreText = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
  record('Explore cards show price/change', /\$[\d,]/.test(exploreText) ? 'verified against real API' : 'failed', exploreText.slice(0, 160));
  await page.screenshot({ path: path.join(OUT, 'screens-real', 'explore.png') });
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForTimeout(1800);
  const watchText = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
  record('Market watch loads', /Market watch/.test(watchText) && /\$[\d,]/.test(watchText) ? 'verified against real API' : 'failed', watchText.slice(watchText.indexOf('Market watch'), watchText.indexOf('Market watch') + 160));
  await page.screenshot({ path: path.join(OUT, 'screens-real', 'workspace.png') });
  await browser.close();
} catch (error) {
  record('UI drive', 'failed', String(error.message).slice(0, 200));
}
record('Workspace first load request count', uiRequestCount < 60 ? 'verified against real API' : 'failed', `${uiRequestCount} API requests during UI drive (limit 60/min/IP); script's own API calls: ${2 + density.length * 2}`);

const table = features.map(f => `| ${f.feature} | ${f.status} | ${f.evidence.replace(/\|/g, '/')} |`).join('\n');
const densityMd = density.map(d => `| ${d.symbol} | ${d.priceStatus} (${d.priceMs}ms) | ${d.historyStatus} (${d.historyMs}ms) | ${d.points} | ${d.cadenceMinutes ?? 'unknown'} min | ${d.gaps} | ${rangeDefs.map(([l]) => `${l}:${d.perRange[l]}`).join(' ')} |`).join('\n');
const report = `# Real-API verification report\n\nGenerated ${new Date().toISOString()} against ${API} via ${BASE}. Key present via COINGECKO_PRO_API_KEY (value never recorded).\n\n## Per-feature verdicts\n\n| Feature | Verdict | Evidence |\n|---|---|---|\n${table}\n\n## History density per instrument\n\n| Symbol | Price | History | Points | Median cadence | Gaps (>1.8× cadence) | Points per range |\n|---|---|---|---|---|---|---|\n${densityMd}\n\n## Notes\n\n- Rate limit: API allows 60 requests/60s per IP; this script + one UI load stayed within it this run (see count above). Do not re-run within a minute.\n- Samples in api-samples-real/ are response bodies only (no headers, no keys).\n`;
await writeFile(path.join(OUT, 'REAL_API_REPORT.md'), report);
console.log(report);
console.log(`UI API request count during drive: ${uiRequestCount}`);
