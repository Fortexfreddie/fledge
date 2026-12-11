#!/usr/bin/env node
/**
 * Round-2 evidence screenshots -> audit/screens-v2/.
 * Prerequisites: web preview on BASE_URL (default http://127.0.0.1:4173)
 * and a contract-shaped API on :3000 (fixture or real). The "enabled
 * ticket" captures intercept API responses in-page (clearly a fixture):
 * catalog flips bitcoin to tradeEnabled/validated, auth/me 200s, and
 * round/preview/confirm return contract-shaped fake responses.
 * Usage: node audit/scripts/audit-v2.mjs
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const BASE = (process.env.BASE_URL ?? 'http://127.0.0.1:4173').replace(/\/$/, '');
const OUT = path.resolve(import.meta.dirname, '..', 'screens-v2');
await mkdir(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'msedge', headless: true });

async function ctx(width, height) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: width === 390 ? 2 : 1 });
  return { context, page: await context.newPage() };
}
async function shot(page, name, opts = {}) {
  await page.screenshot({ path: path.join(OUT, name), animations: 'disabled', ...opts });
  console.log('shot', name);
}
async function load(page, route) {
  await page.goto(`${BASE}${route}`, { waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForSelector('main h1', { timeout: 15000 }).catch(() => {});
  await sleep(900);
}

// Workspace loaded 1440 + 390
{
  const { context, page } = await ctx(1440, 900);
  await load(page, '/');
  await shot(page, 'workspace__loaded__1440.png');
  await shot(page, 'workspace__loaded__1440__full.png', { fullPage: true });
  await context.close();
}
{
  const { context, page } = await ctx(390, 844);
  await load(page, '/');
  await shot(page, 'workspace__loaded__390.png');
  await shot(page, 'workspace__loaded__390__full.png', { fullPage: true });
  await page.screenshot({ path: path.join(OUT, 'bottom-tab-bar__390.png'), clip: { x: 0, y: 788, width: 390, height: 56 } });
  console.log('shot bottom-tab-bar__390.png');
  await context.close();
}

// Scrub tooltip (pointer) + keyboard scrub + guide
{
  const { context, page } = await ctx(1440, 900);
  await load(page, '/');
  const chart = page.locator('[aria-label^="Price chart"]').first();
  await chart.scrollIntoViewIfNeeded();
  const box = await chart.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.5);
    await sleep(500);
    await shot(page, 'chart__scrub-tooltip__1440.png');
    await chart.focus();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await sleep(500);
    await shot(page, 'chart__scrub-keyboard__1440.png');
  }
  await page.getByRole('button', { name: 'How to read this' }).click().catch(() => {});
  await sleep(400);
  await chart.scrollIntoViewIfNeeded().catch(() => {});
  await shot(page, 'chart__guide-on__1440.png');
  // What-if card element shot
  const whatIf = page.locator('text=What if you had practised with');
  await whatIf.first().scrollIntoViewIfNeeded().catch(() => {});
  await sleep(300);
  await shot(page, 'what-if-card__1440.png');
  await context.close();
}

// Glossary popover (24h range ?)
{
  const { context, page } = await ctx(1440, 900);
  await load(page, '/explore/bitcoin');
  const btn = page.getByRole('button', { name: 'What is 24h range?' }).first();
  await btn.scrollIntoViewIfNeeded().catch(() => {});
  await btn.click().catch(() => {});
  await sleep(400);
  await shot(page, 'glossary__popover__1440.png');
  await context.close();
}

// Ticket disabled with real reasons (fixture catalog: tradeEnabled false)
{
  const { context, page } = await ctx(1440, 1000);
  await load(page, '/explore/bitcoin');
  await page.getByText('reliable enough price coverage').scrollIntoViewIfNeeded().catch(() => {});
  await sleep(300);
  await shot(page, 'ticket__disabled-reasons__1440.png');
  await context.close();
}
{
  const { context, page } = await ctx(390, 844);
  await load(page, '/explore/bitcoin');
  await page.getByText('reliable enough price coverage').scrollIntoViewIfNeeded().catch(() => {});
  await sleep(300);
  await shot(page, 'ticket__disabled-reasons__390.png');
  await context.close();
}

// Ticket enabled flow via in-page fixture interception (NOT real trading)
{
  const { context, page } = await ctx(1440, 1000);
  const roundId = '11111111-1111-4111-8111-111111111111';
  const previewId = '22222222-2222-4222-8222-222222222222';
  await page.route('**/api/v1/**', async route => {
    const url = route.request().url();
    const method = route.request().method();
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.includes('/auth/me')) return json({ contractVersion: '1', accountId: 'fixture-account', activeRoundId: roundId, role: 'teen' });
    if (url.includes('/instruments/bitcoin/price')) {
      const data = await (await fetch('http://127.0.0.1:3000/api/v1/instruments/bitcoin/price')).json().catch(() => null);
      return json(data ?? { contractVersion: '1', tradeEnabled: true, disabledReasons: [], attribution: { label: 'Powered by CoinGecko', url: 'https://www.coingecko.com/' }, snapshot: { instrumentId: 'bitcoin', sourceId: 'fixture', currency: 'USD', decimalPrice: '98420.15', unitBasis: 'coin', unitBasisVersion: '1', providerUpdatedAt: null, lastTradeAt: null, retrievedAt: new Date().toISOString(), validationStatus: 'validated' } });
    }
    if (url.includes('/instruments') && !url.includes('price') && !url.includes('history') && method === 'GET') {
      const res = await fetch('http://127.0.0.1:3000/api/v1/instruments').then(r => r.json()).catch(() => null);
      if (res) {
        for (const inst of res.instruments) {
          if (inst.id === 'bitcoin') { inst.tradeEnabled = true; inst.validationStatus = 'validated'; inst.disabledReasons = []; }
        }
        return json(res);
      }
      return route.continue();
    }
    if (url.includes('/rounds?') || (url.endsWith('/rounds') && method === 'GET')) return json({ contractVersion: '1', activeRoundId: null, rounds: [], nextCursor: null });
    if (url.endsWith('/rounds') && method === 'POST') return json({ contractVersion: '1', commandId: 'c1', operation: 'create-round', committedAt: new Date().toISOString(), result: { round: { id: roundId } } }, 201);
    if (url.includes('/portfolio')) return json({ contractVersion: '1', roundId, startingCash: '100', cash: '100', status: 'active', paused: false, policyVersion: 'fixture-v1', simulated: true, positions: [], valuation: { status: 'ready', totalValue: '100', roundPnlUsd: '0', returnPercent: '0' } });
    if (url.includes('/trade-previews') && method === 'POST') return json({ contractVersion: '1', previewId, roundId, instrumentId: 'bitcoin', action: 'buy', amountUsd: '10', units: '0.0001016', acceptedPrice: '98420.15', resultingCash: '90', simulated: true });
    if (url.includes('/confirm')) return json({ contractVersion: '1', receiptId: '33333333-3333-4333-8333-333333333333', previewId, roundId, instrumentId: 'bitcoin', action: 'buy', amountUsd: '10', units: '0.0001016', acceptedPrice: '98420.15', roundingResidualUsd: '0', basisRemovedUsd: '10', realizedPnlUsd: '0', resultingCash: '90', filledAt: new Date().toISOString(), policyVersion: 'fixture-v1', simulated: true, modeledFeesAndSlippage: false });
    return route.continue();
  });
  await load(page, '/explore/bitcoin');
  await page.getByRole('button', { name: /Review practice trade/ }).scrollIntoViewIfNeeded().catch(() => {});
  await sleep(600);
  await shot(page, 'ticket__enabled-fixture__1440.png');
  await page.getByRole('button', { name: /Review practice trade/ }).click().catch(() => {});
  await sleep(900);
  await shot(page, 'ticket__review-step__1440.png');
  await page.getByRole('button', { name: /Confirm practice trade/ }).click().catch(() => {});
  await sleep(900);
  await shot(page, 'ticket__result__1440.png');
  await context.close();
}

// Portfolio
{
  const { context, page } = await ctx(1440, 900);
  await load(page, '/portfolio');
  await shot(page, 'portfolio__1440.png');
  await shot(page, 'portfolio__1440__full.png', { fullPage: true });
  await context.close();
}

// Lesson with Pip "Show me where" outline (2 wrong answers)
{
  const { context, page } = await ctx(1440, 1200);
  await load(page, '/learn/portfolio-mix');
  const wrong = page.getByLabel(/Only the 30 virtual USD/).first();
  await wrong.click().catch(() => {});
  await page.getByRole('button', { name: /Check my understanding/ }).click().catch(() => {});
  await sleep(400);
  await page.getByRole('button', { name: /Check my understanding/ }).click().catch(() => {});
  await sleep(500);
  await page.getByRole('button', { name: 'Show me where' }).click().catch(() => {});
  await sleep(600);
  await shot(page, 'lesson__pip-show-me-where__1440.png');
  await context.close();
}

// Pip moods via dock events (fresh context per mood so the 20s speaking
// budget does not suppress captures). Clipped dock region.
{
  const moods = [
    ['idle', null],
    ['happy', 'pip:reflection-saved'],
    ['curious', 'pip:asset-selected'],
    ['thinking', 'pip:idle-chart'],
    ['sleepy', 'pip:api-error'],
    ['explain', 'pip:help-term']
  ];
  for (const [mood, eventName] of moods) {
    const { context, page } = await ctx(1440, 900);
    await context.addInitScript(() => {
      try {
        window.localStorage.setItem('fledge.pip.v1', JSON.stringify({ muted: false, tourDone: true, seen: ['first-visit'] }));
      } catch {}
    });
    await load(page, '/');
    // Dismiss the first-visit bubble when present (curious/thinking/sleepy are unprompted).
    await page.getByRole('button', { name: "I'll explore" }).click({ timeout: 1500 }).catch(() => {});
    await sleep(200);
    // Wait out the 20s speaking budget (consumed by first-visit/big-move on load).
    if (eventName && eventName !== 'pip:help-term') await sleep(20500);
    if (eventName) {
      await page.evaluate(name => {
        const detail = name === 'pip:help-term' ? { key: 'range-24h', term: '24h range' }
          : name === 'pip:asset-selected' ? { asset: 'Bitcoin' } : {};
        window.dispatchEvent(new CustomEvent(name, { detail }));
      }, eventName);
      await sleep(450);
    }
    await page.screenshot({
      path: path.join(OUT, `pip__mood-${mood}__1440.png`),
      clip: { x: 920, y: 430, width: 520, height: 470 },
      animations: 'disabled'
    });
    console.log('shot', `pip__mood-${mood}__1440.png`);
    await context.close();
  }
}

await browser.close();
console.log('done ->', OUT);
