import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { chromium } from 'playwright';

const root = path.resolve(import.meta.dirname, '..');
const output = path.join(root, '.local', 'web-review');
const origin = 'http://127.0.0.1:5175';
const require = createRequire(import.meta.url);
// Use the built public projections so layout checks exercise the same lessons
// as the API, without starting a database or contacting a provider.
const learning = require('../apps/api/dist/modules/learning/content.js');
const web = createRequire(path.join(root, 'apps/web/package.json'));
const { preview } = await import(pathToFileURL(web.resolve('vite')));
const attribution = { label: 'Data provided by CoinGecko', url: 'https://www.coingecko.com/en/api' };
const instruments = require('../apps/api/dist/modules/market/registry.js').catalog();
const envelope = { contractVersion: '1', tradeEnabled: false, valuationEnabled: false, disabledReasons: instruments[0].disabledReasons, attribution };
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
  if (segments[4] === 'rows') {
    const params = new URL(url).searchParams;
    const field = params.get('field'), ids = params.get('ids').split(',');
    assert.ok(['price', 'history'].includes(field) && ids.length <= 4 && ids.length === new Set(ids).size);
    return { body: { contractVersion: '1', field, rows: ids.map(id => {
      const result = response(`${origin}/api/v1/instruments/${id}/${field}`);
      return { id, data: result.status ? null : result.body };
    }) } };
  }
  const instrument = instruments.find(item => item.id === segments[4]);
  if (!instrument) return error('This endpoint is outside the market fixture.');
  const params = new URL(url).searchParams;
  const token = instrument.sourcePattern === 'solana-token';
  const candle = token || params.get('type') === 'ohlc';
  const range = params.get('range') ?? (token ? '30' : '7');
  const durationSeconds = ({ '15m': 900, '30m': 1800, '1h': 3600, '4h': 14400, '12h': 43200,
    1: 86400, 7: 604800, 30: 2592000, 90: 7776000, 365: 31536000 })[range];
  const intervalSeconds = (token ? { '15m': 60, '30m': 60, '1h': 60, '4h': 300, '12h': 900, 1: 3600, 7: 14400, 30: 86400, 90: 86400 }
    : candle ? { '1h': 1800, '4h': 1800, '12h': 1800, 1: 1800, 7: 14400, 30: 14400, 90: 86400, 365: 345600 }
      : { '15m': 300, '30m': 300, '1h': 300, '4h': 300, '12h': 300, 1: 300, 7: 3600, 30: 3600, 90: 86400, 365: 86400 })[range];
  const tokenLimit = ({ '15m': 15, '30m': 30, '1h': 60, '4h': 48, '12h': 48, 1: 24, 7: 42, 30: 30, 90: 90 })[range];
  const end = Date.UTC(2026, 11, 10);
  const requestedTo = new Date(end).toISOString();
  const count = token ? tokenLimit : candle ? Math.ceil(durationSeconds / intervalSeconds) : Math.floor(durationSeconds / intervalSeconds) + 1;
  const window = { range, intervalSeconds, basis: token ? 'candle-start' : candle ? 'candle-end' : 'sample', requestedTo,
    requestedFrom: new Date(token ? end - (tokenLimit - 1) * intervalSeconds * 1000 : end - durationSeconds * 1000).toISOString() };
  const price = instrument.id === 'bitcoin' ? '64123.50' : '274.50';
  if (segments[5] === 'price') return mode === 'price-error' ? error('Price unavailable.') : { body: { ...envelope, snapshot: {
    snapshotId: crypto.randomUUID(), network: instrument.network, mint: instrument.mint, pool: null, freshnessStatus: 'not-evaluated', policyVersion: 'unapproved',
    sourceKind: instrument.sourcePattern, instrumentId: instrument.id, sourceId: `design-fixture:${instrument.id}`, currency: 'USD',
    decimalPrice: mode === 'malformed' ? 'NaN' : mode === 'long-decimal' ? `999999999999999999999999999999.${'12345678'.repeat(8)}` : price,
    unitBasis: instrument.unitBasis, unitBasisVersion: 'unvalidated', retrievedAt: '2026-12-10T10:15:00.000Z', providerUpdatedAt: null, lastTradeAt: null, validationStatus: 'unvalidated' } } };
  if (mode === 'history-error') return error('History unavailable.');
  if (mode === 'limited') return { status: 429, body: { code: 'RATE_LIMITED' } };
  const resultCount = mode === 'empty' ? 0 : mode === 'single' ? 1 : count;
  const points = Array.from({ length: resultCount }, (_, index) => {
    const close = Number(price) * (.94 + index / Math.max(1, resultCount) * .055 + Math.sin(index * 1.7) * .009);
    const open = close + Math.cos(index * 1.2) * Number(price) * .009;
    return { at: new Date(end - (resultCount - 1 - index) * intervalSeconds * 1000).toISOString(), price: close.toFixed(6),
      ...(candle ? { open: open.toFixed(6), high: (Math.max(close, open) + 2).toFixed(6), low: (Math.min(close, open) - 2).toFixed(6) } : {}),
      ...(token ? { volume: `${1000 + index}.123456789` } : {}) };
  });
  if (mode === 'malformed-history') points[1].at = points[0].at;
  if (mode === 'sparse') points.splice(2, points.length - 3);
  const sourceId = token ? 'coingecko:solana-most-liquid-pool-token-ohlcv' : candle ? 'coingecko:coin-ohlc' : 'coingecko:coin-market-chart';
  return { body: { ...envelope, history: { instrumentId: instrument.id, mint: instrument.mint, sourceId, sourceKind: instrument.sourcePattern, currency: 'USD',
    unitBasis: instrument.unitBasis, unitBasisVersion: 'unvalidated', window, retrievedAt: requestedTo, priceSourceCompatibility: 'needs-manual-verification',
    points, coverage: { from: points[0]?.at ?? null, to: points.at(-1)?.at ?? null, gaps: 'not-filled', complete: false } } } };
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const site = await preview({ configFile: false, root: path.join(root, 'apps/web'), preview: { host: '127.0.0.1', port: 5175, strictPort: true } });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce', hasTouch: true });
  context.setDefaultTimeout(6000);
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
    if (url.pathname === '/api/v1/auth/me') return route.fulfill({ status: 401, json: { code: 'AUTH_REQUIRED' } });
    if (route.request().method() === 'GET' && url.pathname === '/api/v1/learning/catalog') return route.fulfill({ json: learning.catalog });
    if (route.request().method() === 'GET' && url.pathname === '/api/v1/learning/course') return route.fulfill({ json: learning.getLearningCourse(url.searchParams.get('contentVersion') ?? undefined) });
    if (url.pathname === '/api/v1/replay/lesson') return route.fulfill({ status: 503, json: { code: 'PROVIDER_UNAVAILABLE' } });
    if (route.request().method() !== 'GET' || !/^\/api\/v1\/instruments(?:\/rows\?field=(?:price|history)&ids=[a-z,-]+|\/[^/]+\/(?:price|history(?:\?range=(?:15m|30m|1h|4h|12h|1|7|30|90|365)(?:&type=ohlc)?)?))?$/.test(url.pathname + url.search)) unexpectedRequests.push(url.pathname + url.search);
    if (mode === 'pending' && (url.search === '?range=30' || url.pathname.endsWith('ethereum/history'))) await new Promise(resolve => setTimeout(resolve, 700));
    if (mode === 'slow' && url.pathname.endsWith('/history')) await new Promise(resolve => setTimeout(resolve, 1000));
    if (mode === 'offline') return route.abort('internetdisconnected');
    const result = response(url.href);
    return route.fulfill({ status: result.status ?? 200, contentType: 'application/json', body: JSON.stringify(result.body) });
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  async function load(route = '/workspace') {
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
  const click = (name, region = page) => region.getByRole('button', { name, exact: true }).click();
  const periods = page.getByRole('group', { name: 'Chart period' });
  await check('Returned OHLCV renders daily candles and switches to line', async () => {
    await page.getByText(/30D · 1 day candle starts/).waitFor();
    assert.equal(await page.locator('.price-candle').count(), 30);
    assert.deepEqual(await periods.getByRole('button').allTextContents(), ['15m', '30m', '1H', '4H', '12H', '24H', '7D', '30D', '90D']);
    await click('15m', periods);
    await page.getByText(/15m · 1 min candle starts/).waitFor();
    assert.equal(await page.locator('.price-candle').count(), 15);
    assert.match(await page.locator('[data-plot]').getAttribute('aria-valuetext'), /1 min from/);
    await click('Line');
    assert.equal(await page.locator('.price-candle').count(), 0);
    assert.equal(await page.locator('[data-plot]').getAttribute('aria-valuemax'), '15');
    await click('Candles');
    for (const [label, interval, count] of [['30m', '1 min', 30], ['1H', '1 min', 60], ['4H', '5 min', 48], ['12H', '15 min', 48], ['24H', '1h', 24], ['30D', '1 day', 30]]) {
      await click(label, periods);
      await page.getByText(`${label} · ${interval} candle starts`).waitFor();
      assert.equal(await page.locator('.price-candle').count(), count);
    }
  });
  await check('OHLCV table preserves decimals, currency, UTC, and coverage', async () => {
    await mainMarket().locator('summary').filter({ hasText: 'View price data' }).click();
    const text = await page.getByRole('region', { name: 'Price history table' }).innerText();
    assert.match(text, /1,029\.123456789/); assert.match(text, /UTC/); assert.match(text, /Volume \(USD\)/);
  });
  await check('Provider time stays unavailable and retrieval time is distinct', async () => {
    await mainMarket().locator('summary').filter({ hasText: 'Source, timestamps' }).click();
    await mainMarket().getByText('Provider updated').waitFor();
    const text = await mainMarket().locator('.market-sources').innerText();
    assert.match(text, /Provider updated\s+Unavailable/); assert.match(text, /Price retrieved\s+Dec 10, 2026/);
  });
  await load('/explore/bitcoin');
  const firstPlot = page.locator('[data-plot]').first();
  await check('Coin samples and genuine OHLC are separate requests', async () => {
    assert.equal(await page.locator('.price-candle').count(), 0);
    await click('Candles');
    await page.locator('.price-candle').first().waitFor();
    assert.equal(await page.locator('.price-candle').count(), 42);
    assert.ok(requests.includes('/api/v1/instruments/bitcoin/history?range=7&type=ohlc'));
    assert.match(await firstPlot.getAttribute('aria-valuetext'), /4h ending.*Volume unavailable/);
    await click('Line'); await firstPlot.waitFor();
    assert.equal(await page.locator('.price-candle').count(), 0);
  });
  await check('Coin line filters use five-minute samples; candles start at supported four-hour range', async () => {
    assert.deepEqual(await periods.getByRole('button').allTextContents(), ['1H', '4H', '12H', '24H', '7D', '30D', '90D', '1Y']);
    await periods.getByRole('button', { name: '1H', exact: true }).press('Enter');
    await page.getByText(/1H · ~5 min samples/).waitFor();
    assert.equal(await firstPlot.getAttribute('aria-valuemax'), '13');
    await page.getByText('View price data · 13 observations').click();
    const table = page.getByRole('region', { name: 'Price history table' });
    await table.waitFor(); // The details toggle mounts the table asynchronously.
    assert.equal(await table.locator('tbody tr').count(), 13);
    await click('Candles');
    await page.getByText(/4H · 30 min candle ends/).waitFor();
    assert.deepEqual(await periods.getByRole('button').allTextContents(), ['4H', '12H', '24H', '7D', '30D', '90D', '1Y']);
    assert.equal(await page.locator('.price-candle').count(), 8);
  });
  await check('Hover, pin, clear, step, jump, focus and Tab without requests', async () => {
    await click('Line');
    await click('7D', periods);
    await page.getByText(/7D · ~1h samples/).waitFor();
    const count = requests.length;
    await firstPlot.hover({ position: { x: 12, y: 70 } });
    assert.equal(await firstPlot.locator('[data-cursor]').count(), 1);
    await firstPlot.click({ position: { x: 10, y: 50 } });
    await page.mouse.move(1, 1);
    assert.match(await firstPlot.getAttribute('aria-valuetext'), /Dec 3/);
    await firstPlot.press('End'); assert.equal(await firstPlot.getAttribute('aria-valuenow'), '169');
    await firstPlot.press('Shift+ArrowLeft'); assert.equal(await firstPlot.getAttribute('aria-valuenow'), '159');
    await firstPlot.press('Home'); await firstPlot.press('ArrowRight'); assert.equal(await firstPlot.getAttribute('aria-valuenow'), '2');
    assert.ok(await firstPlot.evaluate(el => getComputedStyle(el).outlineStyle !== 'none'));
    await firstPlot.press('Escape'); assert.equal(await firstPlot.locator('[data-cursor]').count(), 0);
    await firstPlot.press('Tab'); assert.ok(!await firstPlot.evaluate(el => el === document.activeElement));
    assert.equal(requests.length, count);
  });
  await check('Expanded chart size, period, modal focus, Escape and restoration', async () => {
    const size = await firstPlot.boundingBox();
    await click('Expand chart');
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    assert.ok((await dialog.locator('[data-plot]').boundingBox()).width > size.width);
    assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)));
    await click('12H', dialog); await dialog.getByText(/12H · ~5 min samples/).waitFor();
    assert.equal(await dialog.locator('[data-plot]').getAttribute('aria-valuemax'), '145');
    await click('90D', dialog); await dialog.getByText(/90D ·/).waitFor();
    await page.keyboard.press('Escape'); await dialog.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.activeElement?.textContent.toLowerCase() === 'expand chart');
    assert.equal(await page.getByRole('button', { name: '90D' }).getAttribute('aria-pressed'), 'true');
  });
  mode = 'pending';
  await check('Out-of-order ranges and bounded exact table', async () => {
    await click('30D'); await click('1Y'); await page.getByText(/1Y ·/).waitFor();
    await page.waitForLoadState('networkidle');
    await page.getByText(/View price data · 366/).click();
    assert.equal(await page.locator('tbody tr').count(), 25);
    await click('Older'); assert.match(await mainMarket().innerText(), /2 \/ 15/);
    assert.equal(await page.locator('[data-reference-price]').innerText(), '$64,123.50');
  });
  mode = 'price-error'; await load();
  await check('Failed price does not silently become a historical quote', async () => {
    assert.equal(await page.locator('[data-reference-price]').innerText(), 'Unavailable');
    assert.equal(await page.getByRole('button', { name: 'Retry price', exact: true }).count(), 1);
    assert.ok(await firstPlot.isVisible());
  });
  mode = 'normal';
  await check('Retry recovers only the failed price', async () => {
    await page.getByRole('button', { name: 'Retry price', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[data-reference-price]')?.textContent === '$64,123.50');
  });
  mode = 'history-error'; await load();
  await check('Failed history has no fabricated fallback', async () => { assert.match(await mainMarket().innerText(), /chart needs a moment/); assert.equal(await firstPlot.count(), 0); });
  mode = 'malformed'; await load();
  await check('Malformed prices are unavailable', async () => assert.equal(await page.locator('[data-reference-price]').innerText(), 'Unavailable'));
  for (const [state, message] of [['malformed-history', /chart needs a moment/], ['limited', /Too many requests/], ['sparse', /Breaks mark longer intervals/], ['offline', /Markets are taking a breather/]]) {
    mode = state; await load();
    await check(state, async () => assert.match(await page.locator('main').innerText(), message));
  }
  mode = 'empty'; await load();
  await check('Empty history shows an empty state', async () => assert.match(await mainMarket().innerText(), /No observations in this period/));
  mode = 'single'; await load('/explore/tesla-xstock');
  await check('One returned candle remains visible', async () => assert.equal(await page.locator('.price-candle').count(), 1));
  mode = 'catalog-empty'; await load();
  await check('Empty catalog stops loading', async () => assert.match(await page.locator('main').innerText(), /No assets are available/));
  mode = 'catalog-error'; await load();
  await check('Catalog error has no mock fallback', async () => assert.equal(await page.locator('[data-reference-price]').count(), 0));
  mode = 'normal';
  const registryStart = requests.length;
  await load('/explore');
  await check('Only nearby rows load; price and day sorts request distinct missing fields in small batches', async () => {
    const rows = field => requests.slice(registryStart).filter(path => path.startsWith(`/api/v1/instruments/rows?field=${field}&`))
      .flatMap(path => new URL(path, origin).searchParams.get('ids').split(','));
    assert.ok(rows('price').length > 0 && rows('price').length < instruments.length);
    assert.ok(rows('history').length > 0 && rows('history').length < instruments.length);
    const sort = page.getByRole('combobox', { name: /Order by/ });
    const allPrices = page.waitForResponse(r => r.url().includes('/rows?field=price&') && rows('price').length >= instruments.length);
    await sort.selectOption('price');
    await allPrices;
    assert.deepEqual(rows('price').sort(), instruments.map(i => i.id).sort());
    assert.ok(rows('history').length < instruments.length);
    const comparable = instruments.filter(i => i.classification !== 'tokenized-equity-exposure');
    const allChanges = page.waitForResponse(r => r.url().includes('/rows?field=history&') && comparable.every(i => rows('history').includes(i.id)));
    await sort.selectOption('day');
    await allChanges;
    const histories = rows('history');
    assert.equal(new Set(histories).size, histories.length);
    assert.ok(comparable.every(i => histories.includes(i.id)));
    assert.equal(rows('price').length, instruments.length);
    await sort.selectOption('catalog');
  });
  await check('Search and group filters still work', async () => {
    await page.getByRole('searchbox').fill(' BTC ');
    assert.equal(await page.locator('main li').count(), 1);
    await page.getByRole('searchbox').fill('unmatched');
    await page.getByRole('button', { name: 'Clear search and filters' }).click();
    await page.getByRole('button', { name: 'Equity exposure', exact: true }).click();
    assert.equal(await page.locator('main li').count(), instruments.filter(i => i.classification === 'tokenized-equity-exposure').length);
  });
  await check('Sorting, filtered detail and Back/Forward', async () => {
    await click('All assets'); await page.getByRole('combobox').selectOption('price');
    await page.waitForFunction(() => document.querySelector('[data-market-row]')?.dataset.marketRow === 'bitcoin');
    await page.getByRole('searchbox').fill('BTC');
    await page.getByRole('link', { name: 'View chart for Bitcoin' }).click();
    await firstPlot.waitFor(); await page.goBack();
    assert.equal(await page.getByRole('searchbox').inputValue(), 'BTC');
    assert.equal(await page.getByRole('combobox').inputValue(), 'price');
    await page.goForward(); await firstPlot.waitFor();
    assert.match(await firstPlot.getAttribute('aria-label'), /BTC/);
  });
  await check('Shared root asset links retain the selection without trapping Back', async () => {
    const previous = page.url();
    await load('/?asset=solana');
    assert.equal(page.url(), origin + '/workspace?asset=solana');
    await page.getByRole('region', { name: 'Solana market view' }).waitFor();
    await page.goBack();
    assert.equal(page.url(), previous);
    await page.goForward();
    await page.getByRole('region', { name: 'Solana market view' }).waitFor();
  });
  mode = 'slow';
  await check('Workspace is usable before history, with a bounded skeleton and no offscreen feed burst', async () => {
    await page.setViewportSize({ width: 1366, height: 768 });
    const start = requests.length;
    await page.goto(origin + '/workspace'); await page.locator('[data-reference-price]').waitFor();
    await page.getByText('Loading price history…').first().waitFor();
    assert.ok(await page.getByText('Practice portfolio', { exact: true }).first().isVisible());
    assert.ok((await mainMarket().boundingBox()).height < 850);
    await firstPlot.waitFor();
    assert.equal(requests.slice(start).filter(url => url.endsWith('/history')).length, 1);
  });
  await check('Sticky sidebar, natural tall fallback, containing section boundary', async () => {
    const sidebar = page.locator('#tour-portfolio');
    const initial = await sidebar.boundingBox(); assert.ok(initial.y > 50);
    await page.evaluate(() => scrollTo(0, 820));
    assert.equal(Math.round((await sidebar.boundingBox()).y), 20);
    await page.setViewportSize({ width: 1366, height: 510 });
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#tour-portfolio')).position === 'static');
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#tour-portfolio')).position === 'sticky');
    await page.locator('.market-scroll').evaluate(el => el.scrollIntoView());
    const end = await sidebar.boundingBox(); assert.ok(end.y + end.height < (await page.locator('.market-scroll').boundingBox()).y);
  });
  mode = 'pending';
  await check('Rapid workspace selection never shows an earlier asset', async () => {
    await page.getByRole('button', { name: 'Show Ethereum in your market view' }).click();
    await page.getByRole('button', { name: 'Show Solana in your market view' }).click();
    await page.waitForLoadState('networkidle');
    assert.match(await firstPlot.getAttribute('aria-label'), /SOL/);
    assert.ok((await mainMarket().boundingBox()).y >= 0);
    await page.goBack(); await page.getByRole('slider', { name: /ETH/ }).first().waitFor();
    await page.goForward(); await page.getByRole('slider', { name: /SOL/ }).first().waitFor();
  });
  mode = 'normal';
  await check('Touch inspection, horizontal drag, vertical scroll and interruption', async () => {
    await page.setViewportSize({ width: 320, height: 740 }); await load();
    const session = await context.newCDPSession(page);
    await firstPlot.evaluate(el => el.scrollIntoView({ block: 'center' }));
    const b = await firstPlot.boundingBox();
    const touch = (type, dx = 0, dy = 0) => session.send('Input.dispatchTouchEvent', { type,
      touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x: b.x + dx, y: b.y + 100 + dy }] });
    await page.touchscreen.tap(b.x + 8, b.y + 100);
    assert.equal(await firstPlot.getAttribute('aria-valuenow'), '1');
    await touch('touchStart', 10); await touch('touchMove', 60); await touch('touchMove', b.width - 5); await touch('touchEnd');
    assert.equal(await firstPlot.getAttribute('aria-valuenow'), '169');
    await touch('touchStart', 100); await touch('touchMove', 25); await touch('touchCancel');
    assert.equal(await firstPlot.getAttribute('aria-valuenow'), '169');
    const y = await page.evaluate(() => scrollY);
    await touch('touchStart', 65); await touch('touchMove', 65, -32); await touch('touchMove', 65, -90); await touch('touchEnd');
    await page.waitForFunction(old => scrollY > old + 10, y);
    await session.detach();
    await click('24H'); await page.getByText(/24H ·/).waitFor();
    await mainMarket().locator('summary').filter({ hasText: 'View price data' }).click();
    await page.getByRole('region', { name: 'Price history table' }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  });
  const routes = ['/workspace', '/explore', '/explore/tesla-xstock', '/explore/bitcoin', '/portfolio', '/learn', '/learn/practice-money', '/your-space', '/missing'];
  for (const route of routes) {
    await load(route);
    for (const width of [1920, 1440, 1366, 1280, 1024, 768, 640, 430, 390, 360, 320]) {
      await page.setViewportSize({ width, height: width === 1366 ? 768 : width === 1280 ? 720 : 1000 });
      const measured = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth, overflow: [...document.querySelectorAll('main *')].filter(element => element.getBoundingClientRect().right > innerWidth + 1 && !element.closest('[role="region"]')).slice(0, 4).map(element => element.className) }));
      layouts.push({ route, scale: 1, ...measured });
      if (measured.scroll > width + 1) failures.push(`Overflow ${route} at ${width}: ${measured.overflow}`);
    }
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
      const measured = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth, overflow: [...document.querySelectorAll('main *,header *,nav *')].filter(el => el.getBoundingClientRect().right > innerWidth + 1).slice(0, 5).map(el => el.className) }));
      layouts.push({ route, scale: 2, ...measured });
      if (measured.scroll > width + 1) failures.push(`Overflow ${route} at ${width}, 200% root text: ${measured.scroll} ${measured.overflow}`);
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
  await check('Reduced motion has no chart drawing animation', async () => assert.equal(await firstPlot.locator('path').first().evaluate(element => getComputedStyle(element).animationName), 'none'));
  await check('No uncaught browser exceptions', async () => assert.deepEqual(errors, []));
  await check('No provider requests or unsupported market query parameters', async () => assert.deepEqual(unexpectedRequests, []));
  const report = { checkedAt: new Date().toISOString(), fixture: 'Network-intercepted fictional market data. No provider, account, or trading requests.', layouts, checks, errors, unexpectedRequests, requests, failures };
  await writeFile(path.join(output, 'current-market-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ layouts: layouts.length, checks: checks.length, failures }, null, 2));
  if (failures.length) process.exitCode = 1;
  await context.close();
} finally { await browser.close(); await site.close(); }
