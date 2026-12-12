import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const root = path.resolve(import.meta.dirname, '..');
const output = path.join(root, '.local', 'web-review');
const origin = process.env.FLEDGE_REVIEW_ORIGIN ?? 'http://127.0.0.1:5175';
const attribution = { label: 'Data provided by CoinGecko', url: 'https://www.coingecko.com/en/api' };
const instruments = [
  ['tesla-xstock', 'TSLAX', 'Tesla xStock', 'tokenized-equity-exposure'],
  ['nvidia-xstock', 'NVDAX', 'NVIDIA xStock', 'tokenized-equity-exposure'],
  ['apple-xstock', 'AAPLX', 'Apple xStock', 'tokenized-equity-exposure'],
  ['bitcoin', 'BTC', 'Bitcoin', 'crypto-market-reference'],
  ['ethereum', 'ETH', 'Ethereum', 'crypto-market-reference'],
  ['solana', 'SOL', 'Solana', 'native-solana'],
  ['jupiter-exchange-solana', 'JUP', 'Jupiter', 'solana-protocol-token'],
  ['raydium', 'RAY', 'Raydium', 'solana-protocol-token']
].map(([id, symbol, name, classification]) => ({
  id, symbol, name, classification, sourcePattern: ['bitcoin', 'ethereum', 'solana'].includes(id) ? 'coin-reference' : 'solana-token',
  unitBasis: id === 'solana' ? 'native-SOL' : ['bitcoin', 'ethereum'].includes(id) ? 'coin' : 'raw-token',
  network: ['bitcoin', 'ethereum'].includes(id) ? null : 'solana', mint: null,
  caveat: classification === 'tokenized-equity-exposure' ? 'Tokenized equity exposure is not direct share ownership. Issuer terms, token units, and coverage require verification.' : 'Market reference only. Source, units, and coverage require verification.',
  tradeEnabled: false, validationStatus: 'unvalidated', disabledReasons: ['OPEN-01_SOURCE_COVERAGE', 'OPEN-02_UNIT_VALIDATION', 'OPEN-03_FRESHNESS_POLICY', 'OPEN-05_NUMERIC_POLICY']
}));
const envelope = { contractVersion: '1', tradeEnabled: false, disabledReasons: instruments[0].disabledReasons, attribution };
let mode = 'normal';
const requests = [];
const unexpectedRequests = [];
const errors = [];
const failures = [];
const checks = [];
const layouts = [];

function response(url) {
  const segments = new URL(url).pathname.split('/');
  const error = message => ({ status: 503, body: { code: 'PROVIDER_UNAVAILABLE', message } });
  if (segments.length === 4 && segments[3] === 'instruments') return mode === 'catalog-error' ? error('Catalog unavailable.') : { body: { contractVersion: '1', attribution, instruments: mode === 'catalog-empty' ? [] : instruments } };
  const instrument = instruments.find(item => item.id === segments[4]);
  if (!instrument) return error('This endpoint is outside the market fixture.');
  const candle = instrument.sourcePattern === 'solana-token';
  const price = instrument.id === 'bitcoin' ? '64123.50' : '274.50';
  if (segments[5] === 'price') return mode === 'price-error' ? error('Price unavailable.') : { body: { ...envelope, snapshot: { instrumentId: instrument.id, sourceId: `design-fixture:${instrument.id}`, currency: 'USD', decimalPrice: mode === 'malformed' ? 'NaN' : mode === 'long-decimal' ? `999999999999999999999999999999.${'12345678'.repeat(8)}` : price, unitBasis: instrument.unitBasis, unitBasisVersion: 'unvalidated', retrievedAt: '2026-12-10T10:15:00.000Z', providerUpdatedAt: null, lastTradeAt: null, validationStatus: 'unvalidated' } } };
  if (mode === 'history-error') return error('History unavailable.');
  const count = mode === 'empty' ? 0 : mode === 'single' ? 1 : candle ? 30 : 169;
  const points = Array.from({ length: count }, (_, index) => {
    const close = Number(price) * (.94 + index / Math.max(1, count) * .055 + Math.sin(index * 1.7) * .009);
    const open = close + Math.cos(index * 1.2) * Number(price) * .009;
    return { at: new Date(Date.UTC(2026, 11, 10) - (count - 1 - index) * (candle ? 86400000 : 3600000)).toISOString(), price: close.toFixed(6), ...(candle ? { open: open.toFixed(6), high: (Math.max(close, open) + 2).toFixed(6), low: (Math.min(close, open) - 2).toFixed(6), volume: `${1000 + index}.123456789` } : {}) };
  });
  return { body: { ...envelope, history: { instrumentId: instrument.id, sourceId: `design-fixture:${instrument.id}`, sourceKind: instrument.sourcePattern, currency: 'USD', unitBasis: instrument.unitBasis, unitBasisVersion: 'unvalidated', retrievedAt: '2026-12-10T10:16:00.000Z', priceSourceCompatibility: 'needs-manual-verification', points, coverage: { from: points[0]?.at ?? null, to: points.at(-1)?.at ?? null, gaps: 'not-filled', complete: false } } } };
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  await context.addInitScript(() => {
    localStorage.setItem('fledge.pip.v1', JSON.stringify({ muted: true, tourDone: true, seen: ['first-visit'] }));
    document.addEventListener('DOMContentLoaded', () => {
      const banner = document.createElement('aside');
      banner.id = 'fixture-banner';
      banner.textContent = 'Design preview · Fictional market data · No provider requests';
      banner.style.cssText = 'padding:10px 16px;background:#fff1b8;color:#7a5500;text-align:center;font:700 13px Nunito,sans-serif';
      document.body.prepend(banner);
    });
  });
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin && /^https?:/.test(url.protocol)) { unexpectedRequests.push(url.href); return route.abort(); }
    if (!url.pathname.startsWith('/api/')) return route.continue();
    requests.push(url.pathname + url.search);
    if (url.search || !/^\/api\/v1\/instruments(?:\/[^/]+\/(?:price|history))?$/.test(url.pathname)) unexpectedRequests.push(url.pathname + url.search);
    if (mode === 'pending') await new Promise(resolve => setTimeout(resolve, 700));
    const result = response(url.href);
    return route.fulfill({ status: result.status ?? 200, contentType: 'application/json', body: JSON.stringify(result.body) });
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  async function load(route = '/') {
    await page.goto(origin + route, { waitUntil: 'networkidle' });
    await page.locator('main h1').waitFor();
    await page.evaluate(() => document.fonts.ready.then(() => true));
  }
  async function check(label, action) {
    try { await action(); checks.push({ label, pass: true }); }
    catch (error) { failures.push(`${label}: ${error.message}`); checks.push({ label, pass: false }); }
  }
  const mainMarket = () => page.locator('main section').filter({ has: page.getByRole('heading', { name: 'Your market view', exact: true }) }).first();
  await load('/explore/tesla-xstock');
  await check('Returned OHLCV renders daily candles and switches to line', async () => {
    assert.equal(await page.locator('.price-candle').count(), 30);
    await page.getByRole('group', { name: 'Chart type', exact: true }).getByRole('button', { name: 'Line', exact: true }).click();
    assert.equal(await page.locator('.price-candle').count(), 0);
    await page.getByRole('group', { name: 'Chart type', exact: true }).getByRole('button', { name: 'Candles', exact: true }).click();
    await page.getByRole('group', { name: 'Chart period' }).getByRole('button', { name: '1D', exact: true }).click();
    assert.equal(await page.locator('.price-candle').count(), 2);
  });
  await check('OHLCV table preserves decimals, currency, UTC, and coverage', async () => {
    await mainMarket().locator('summary').filter({ hasText: 'View price data' }).click();
    const text = await page.getByRole('region', { name: 'Price history table' }).innerText();
    assert.match(text, /1,029\.123456789/); assert.match(text, /UTC/); assert.match(text, /Volume \(USD\)/);
  });
  await check('Provider time stays unavailable and retrieval time is distinct', async () => {
    await mainMarket().locator('summary').filter({ hasText: 'Source, timestamps' }).click();
    const text = await mainMarket().locator('.market-sources').innerText();
    assert.match(text, /Provider updated\s+Unavailable/); assert.match(text, /Price retrieved\s+Dec 10, 2026/);
  });
  await load('/explore/bitcoin');
  await check('Coin samples have no fabricated candle option', async () => {
    assert.equal(await page.getByRole('group', { name: 'Chart type', exact: true }).count(), 0);
    assert.equal(await page.locator('.price-candle').count(), 0);
    const chart = page.getByRole('img', { name: /^Price chart in USD/ }).first();
    await chart.focus(); await page.keyboard.press('Home');
    assert.match(await chart.innerText(), /Dec 3/);
  });
  mode = 'price-error'; await load();
  await check('Failed price does not silently become a historical quote', async () => {
    assert.equal(await page.locator('[data-reference-price]').innerText(), 'Unavailable');
    assert.equal(await page.getByRole('button', { name: 'Retry price', exact: true }).count(), 1);
    assert.ok(await page.getByRole('img', { name: /^Price chart in USD/ }).count());
  });
  mode = 'normal';
  await check('Retry recovers only the failed price', async () => {
    await page.getByRole('button', { name: 'Retry price', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[data-reference-price]')?.textContent === '$64,123.50');
  });
  mode = 'history-error'; await load();
  await check('Failed history has no fabricated fallback', async () => { assert.match(await mainMarket().innerText(), /chart needs a moment/); assert.equal(await page.getByRole('img', { name: /^Price chart in USD/ }).count(), 0); });
  mode = 'malformed'; await load();
  await check('Malformed prices are unavailable', async () => assert.equal(await page.locator('[data-reference-price]').innerText(), 'Unavailable'));
  mode = 'empty'; await load();
  await check('Empty history shows an empty state', async () => assert.match(await mainMarket().innerText(), /No observations in this period/));
  mode = 'single'; await load('/explore/tesla-xstock');
  await check('One returned candle remains visible', async () => assert.equal(await page.locator('.price-candle').count(), 1));
  mode = 'catalog-empty'; await load();
  await check('Empty catalog stops loading', async () => assert.match(await page.locator('main').innerText(), /No assets are available/));
  mode = 'catalog-error'; await load();
  await check('Catalog error has no mock fallback', async () => assert.equal(await page.locator('[data-reference-price]').count(), 0));
  mode = 'normal'; await load('/explore');
  await check('Search and group filters still work', async () => {
    await page.getByRole('searchbox').fill(' BTC ');
    assert.equal(await page.locator('main li').count(), 1);
    await page.getByRole('searchbox').fill('unmatched');
    await page.getByRole('button', { name: 'Clear search and filters' }).click();
    await page.getByRole('button', { name: 'Equity exposure', exact: true }).click();
    assert.equal(await page.locator('main li').count(), 3);
  });
  const routes = ['/', '/explore', '/explore/tesla-xstock', '/explore/bitcoin', '/portfolio', '/learn', '/learn/practice-money', '/your-space', '/missing'];
  for (const route of routes) {
    await load(route);
    for (const width of [1440, 1024, 768, 640, 390, 320]) {
      await page.setViewportSize({ width, height: 1000 });
      const measured = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth, overflow: [...document.querySelectorAll('main *')].filter(element => element.getBoundingClientRect().right > innerWidth + 1 && !element.closest('[role="region"]')).slice(0, 4).map(element => element.className) }));
      layouts.push({ route, scale: 1, ...measured });
      if (measured.scroll > width + 1) failures.push(`Overflow ${route} at ${width}: ${measured.overflow}`);
    }
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
      const measured = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth }));
      layouts.push({ route, scale: 2, ...measured });
      if (measured.scroll > width + 1) failures.push(`Overflow ${route} at ${width}, 200% root text: ${measured.scroll}`);
    }
    await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
  }
  mode = 'long-decimal'; await load(); await page.setViewportSize({ width: 320, height: 1000 });
  await check('Full contract decimal at 320px reflows', async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)));
  mode = 'normal'; await load(); await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: path.join(output, 'home-desktop.png'), fullPage: true, animations: 'disabled' });
  const markup = await page.evaluate(() => {
    const capture = document.body.cloneNode(true);
    capture.querySelectorAll('script, #root ~ div').forEach(element => element.remove());
    capture.querySelectorAll('a').forEach(link => { link.setAttribute('href', '#reference-notes'); link.removeAttribute('target'); });
    capture.querySelectorAll('button,input,textarea,select').forEach(control => { control.disabled = true; });
    capture.querySelectorAll('[tabindex]').forEach(element => element.removeAttribute('tabindex'));
    return capture.innerHTML;
  });
  await writeFile(path.join(output, 'home-dom.html'), markup);
  await page.setViewportSize({ width: 390, height: 1000 });
  await page.screenshot({ path: path.join(output, 'home-mobile.png'), fullPage: true, animations: 'disabled' });
  await load('/explore/tesla-xstock'); await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: path.join(output, 'candles-desktop.png'), fullPage: true, animations: 'disabled' });
  await check('Keyboard skip link has visible focus', async () => {
    await load(); await page.keyboard.press('Tab');
    assert.equal(await page.locator(':focus').innerText(), 'Skip to content');
    assert.ok(await page.locator(':focus').evaluate(element => Number.parseFloat(getComputedStyle(element).outlineWidth) >= 3));
  });
  await check('Reduced motion has no chart drawing animation', async () => assert.equal(await page.getByRole('img', { name: /^Price chart in USD/ }).first().locator('path').first().evaluate(element => getComputedStyle(element).animationName), 'none'));
  await check('No uncaught browser exceptions', async () => assert.deepEqual(errors, []));
  await check('No provider requests or unsupported market query parameters', async () => assert.deepEqual(unexpectedRequests, []));
  const report = { checkedAt: new Date().toISOString(), fixture: 'Network-intercepted fictional market data. No provider, account, or trading requests.', layouts, checks, errors, unexpectedRequests, requests, failures };
  await writeFile(path.join(output, 'current-market-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ layouts: layouts.length, checks: checks.length, failures }, null, 2));
  if (failures.length) process.exitCode = 1;
  await context.close();
} finally { await browser.close(); }
