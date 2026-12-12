#!/usr/bin/env node
/**
 * Fledge audit harness.
 *
 * Usage (from the repo root, with the app and API already running):
 *   node audit/scripts/audit.mjs
 *
 * Environment:
 *   BASE_URL     app origin to audit             (default http://127.0.0.1:4173)
 *   API_URL      API origin for samples/metrics  (default http://127.0.0.1:3000)
 *   PW_CHANNEL   Playwright browser channel      (default msedge)
 *   CHROME_PATH  Chrome/Edge binary for Lighthouse
 *   SKIP_LH=1    skip the Lighthouse pass
 *
 * It writes: audit/screens/*.png, audit/samples/*.json, audit/axe/*.json,
 * audit/metrics.json, audit/facts.json, audit/console.md, audit/tab-order.md.
 */
import { createRequire } from 'node:module';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..', '..');
const OUT = path.resolve(import.meta.dirname, '..');
const SCREENS = path.join(OUT, 'screens');
const SAMPLES = path.join(OUT, 'samples');
const AXE_DIR = path.join(OUT, 'axe');

const BASE_URL = (process.env.BASE_URL ?? 'http://127.0.0.1:4173').replace(/\/$/, '');
const API_URL = (process.env.API_URL ?? 'http://127.0.0.1:3000').replace(/\/$/, '');
const CHANNEL = process.env.PW_CHANNEL ?? 'msedge';
const WIDTHS = [1440, 1024, 768, 390];
const HEIGHTS = { 390: 844, default: 900 };
const DSF = { 390: 2, default: 1 };

const routes = [
  { name: 'workspace', path: '/', ready: 'main h1' },
  { name: 'explore', path: '/explore', ready: 'main h1' },
  { name: 'asset', path: '/explore/bitcoin', ready: 'main h1' },
  { name: 'portfolio', path: '/portfolio', ready: 'main h1' },
  { name: 'learn', path: '/learn', ready: 'main h1' },
  { name: 'lesson', path: '/learn/portfolio-mix', ready: 'main h1' },
  { name: 'notebook', path: '/your-space', ready: 'main h1', empty: true },
  { name: 'notfound', path: '/does-not-exist', ready: 'main h1' }
];

const log = (...args) => console.log('[audit]', ...args);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function json(url) {
  const started = performance.now();
  const response = await fetch(url, { headers: { accept: 'application/json' } });
  const ms = performance.now() - started;
  const body = await response.json();
  return { status: response.status, ms, body };
}

async function writeJson(file, value) {
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

/* ------------------------------------------------------------------ */
/* 1. API samples + latency + trend direction                          */
/* ------------------------------------------------------------------ */

function trimmedHistory(body, keep = 3) {
  const history = body.history;
  return {
    ...body,
    history: {
      ...history,
      coverage: history.coverage,
      points: [...history.points.slice(0, keep), `… ${history.points.length - keep} more points`]
    }
  };
}

async function collectSamples() {
  await mkdir(SAMPLES, { recursive: true });
  const latency = {};
  const measure = async (key, endpoint) => {
    const runs = [];
    let last;
    for (let index = 0; index < 5; index += 1) {
      const result = await json(`${API_URL}${endpoint}`);
      runs.push({ status: result.status, ms: Number(result.ms.toFixed(1)) });
      last = result;
    }
    latency[key] = { endpoint, runs, medianMs: [...runs.map(r => r.ms)].sort((a, b) => a - b)[2] };
    return last.body;
  };

  const catalog = await measure('catalog', '/api/v1/instruments');
  await writeJson(path.join(SAMPLES, 'instruments.json'), catalog);

  const targets = [
    ['bitcoin', 'coin'],
    ['tesla-xstock', 'token'],
    ['raydium', 'token']
  ];
  for (const [id] of targets) {
    const price = await measure(`${id}-price`, `/api/v1/instruments/${id}/price`);
    await writeJson(path.join(SAMPLES, `${id}-price.json`), price);
    const history = await measure(`${id}-history`, `/api/v1/instruments/${id}/history`);
    await writeJson(path.join(SAMPLES, `${id}-history.json`), trimmedHistory(history));
  }

  // 7-day direction per instrument, for the up/down colour check.
  const trend = [];
  for (const instrument of catalog.instruments) {
    try {
      const result = await json(`${API_URL}/api/v1/instruments/${instrument.id}/history`);
      const points = result.body.history.points;
      const last = Date.parse(points.at(-1).at);
      const window = points.filter(point => Date.parse(point.at) >= last - 7 * 86400000);
      const change = ((Number(window.at(-1).price) - Number(window[0].price)) / Number(window[0].price)) * 100;
      trend.push({ id: instrument.id, symbol: instrument.symbol, points: points.length, weekChangePercent: Number(change.toFixed(2)) });
    } catch (error) {
      trend.push({ id: instrument.id, error: String(error.message) });
    }
  }
  return { catalog, latency, trend };
}

/* ------------------------------------------------------------------ */
/* 2. Browser helpers                                                  */
/* ------------------------------------------------------------------ */

function selectorFor(element) {
  const parts = [];
  let node = element;
  while (node && node.nodeType === 1 && parts.length < 5) {
    const tag = node.tagName.toLowerCase();
    const classes = [...node.classList].slice(0, 2).join('.');
    const index = node.parentElement ? [...node.parentElement.children].indexOf(node) + 1 : 1;
    parts.unshift(`${tag}${classes ? `.${classes}` : ''}:nth-child(${index})`);
    node = node.parentElement;
  }
  return parts.join(' > ');
}

const inPageHelpers = () => {
  window.__audit = {
    selectorFor(element) {
      const parts = [];
      let node = element;
      while (node && node.nodeType === 1 && parts.length < 5) {
        const tag = node.tagName.toLowerCase();
        const classes = [...node.classList].slice(0, 2).join('.');
        const index = node.parentElement ? [...node.parentElement.children].indexOf(node) + 1 : 1;
        parts.unshift(`${tag}${classes ? `.${classes}` : ''}:nth-child(${index})`);
        node = node.parentElement;
      }
      return parts.join(' > ');
    },
    label(element) {
      return (element.getAttribute('aria-label') || element.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80);
    }
  };
};

async function newPage(browser, width) {
  const context = await browser.newContext({
    viewport: { width, height: HEIGHTS[width] ?? HEIGHTS.default },
    deviceScaleFactor: DSF[width] ?? DSF.default,
    locale: 'en-US',
    timezoneId: 'UTC'
  });
  await context.addInitScript(inPageHelpers);
  const page = await context.newPage();
  return { context, page };
}

async function shot(page, routeName, state, width, fullPage = false) {
  const file = `${routeName}__${state}__${width}${fullPage ? '__full' : ''}.png`;
  await page.screenshot({ path: path.join(SCREENS, file), fullPage, animations: 'disabled' });
  return file;
}

async function goto(page, path_, ready = 'main h1') {
  await page.goto(`${BASE_URL}${path_}`, { waitUntil: 'networkidle', timeout: 45000 });
  await page.waitForSelector(ready, { timeout: 15000 });
  await sleep(700);
}

/* ------------------------------------------------------------------ */
/* 3. Measurements                                                     */
/* ------------------------------------------------------------------ */

async function measureLayout(page) {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const viewportWidth = doc.clientWidth;
    const viewportHeight = window.innerHeight;

    const scrollContainers = [...document.querySelectorAll('.market-scroll, [role="region"], .overflow-auto')];
    const insideScroller = element => scrollContainers.some(box => box !== element && box.contains(element));

    const overflowing = [];
    for (const element of document.querySelectorAll('body *')) {
      const style = getComputedStyle(element);
      if (style.position === 'fixed' || style.visibility === 'hidden' || style.display === 'none') continue;
      const box = element.getBoundingClientRect();
      if (box.width === 0 && box.height === 0) continue;
      if (box.right > viewportWidth + 1 || box.left < -1) {
        if (insideScroller(element)) continue;
        overflowing.push({
          selector: window.__audit.selectorFor(element),
          tag: element.tagName.toLowerCase(),
          right: Math.round(box.right),
          left: Math.round(box.left),
          text: window.__audit.label(element).slice(0, 60)
        });
      }
    }

    const clipped = [];
    const overflowingText = [];
    for (const element of document.querySelectorAll('main *, header *, footer *')) {
      const ownText = [...element.childNodes].filter(node => node.nodeType === 3).map(node => node.textContent).join('').trim();
      if (!ownText) continue;
      const style = getComputedStyle(element);
      if (style.visibility === 'hidden' || style.display === 'none') continue;
      if (element.closest('.sr-only') || element.clientWidth <= 1 || element.clientHeight <= 0) continue;
      if (element.scrollWidth > element.clientWidth + 1) {
        if (style.overflowX !== 'visible' || style.textOverflow === 'ellipsis' || style.whiteSpace === 'nowrap') {
          clipped.push({
            selector: window.__audit.selectorFor(element),
            text: ownText.slice(0, 70),
            clientWidth: element.clientWidth,
            scrollWidth: element.scrollWidth,
            overflowX: style.overflowX,
            textOverflow: style.textOverflow,
            whiteSpace: style.whiteSpace
          });
        } else {
          overflowingText.push({
            selector: window.__audit.selectorFor(element),
            text: ownText.slice(0, 70),
            clientWidth: element.clientWidth,
            scrollWidth: element.scrollWidth
          });
        }
      }
    }

    const smallTargets = [];
    const seen = new Set();
    for (const element of document.querySelectorAll('a[href], button, input, select, textarea, summary, [role="button"], [tabindex="0"]')) {
      const style = getComputedStyle(element);
      if (style.visibility === 'hidden' || style.display === 'none' || style.pointerEvents === 'none') continue;
      const box = element.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      if (box.width < 44 || box.height < 44) {
        const selector = window.__audit.selectorFor(element);
        const key = `${selector}|${Math.round(box.width)}x${Math.round(box.height)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        smallTargets.push({
          selector,
          tag: element.tagName.toLowerCase(),
          width: Math.round(box.width),
          height: Math.round(box.height),
          text: window.__audit.label(element).slice(0, 50)
        });
      }
    }

    const firstViewport = [...document.querySelectorAll('main > *')].map(element => {
      const box = element.getBoundingClientRect();
      const heading = element.querySelector('h1, h2, h3');
      return {
        tag: element.tagName.toLowerCase(),
        className: element.className.toString().slice(0, 60),
        top: Math.round(box.top + window.scrollY),
        height: Math.round(box.height),
        heading: heading ? heading.textContent.trim().replace(/\s+/g, ' ').slice(0, 60) : ''
      };
    });

    return {
      horizontalOverflow: doc.scrollWidth > viewportWidth + 1,
      scrollWidth: doc.scrollWidth,
      clientWidth: viewportWidth,
      overflowCandidates: overflowing.slice(0, 10),
      clipped: clipped.slice(0, 25),
      overflowingText: overflowingText.slice(0, 25),
      smallTargets: smallTargets.slice(0, 40),
      smallTargetCount: smallTargets.length,
      firstViewport,
      pageHeight: doc.scrollHeight,
      viewportHeight,
      scrollScreens: Number((doc.scrollHeight / viewportHeight).toFixed(2))
    };
  });
}

async function runAxe(page) {
  const axePath = require.resolve('axe-core/axe.min.js');
  await page.addScriptTag({ path: axePath });
  const results = await page.evaluate(async () =>
    window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice'] },
      resultTypes: ['violations']
    })
  );
  return {
    meta: {
      version: await page.evaluate(() => window.axe.version),
      passes: results.passes.length,
      incomplete: results.incomplete.length,
      inapplicable: results.inapplicable.length,
      rulesRun: results.passes.length + results.violations.length + results.incomplete.length + results.inapplicable.length
    },
    violations: results.violations.map(violation => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      count: violation.nodes.length,
      nodes: violation.nodes.slice(0, 6).map(node => ({
        target: node.target,
        html: node.html.slice(0, 200),
        summary: node.failureSummary?.slice(0, 300)
      }))
    })),
    raw: results.violations
  };
}

/* ------------------------------------------------------------------ */
/* 4. States                                                           */
/* ------------------------------------------------------------------ */

async function captureLoaded(browser, route, width, store) {
  const { context, page } = await newPage(browser, width);
  const consoleMessages = [];
  page.on('console', message => {
    if (['warning', 'error'].includes(message.type())) consoleMessages.push({ type: message.type(), text: message.text() });
  });
  page.on('pageerror', error => consoleMessages.push({ type: 'pageerror', text: error.message }));
  await goto(page, route.path, route.ready);
  const files = [await shot(page, route.name, 'loaded', width)];
  const full = await shot(page, route.name, 'loaded', width, true);
  files.push(full);
  const layout = await measureLayout(page);
  const axe = await runAxe(page);
  await writeJson(path.join(AXE_DIR, `${route.name}__${width}.json`), {
    meta: axe.meta,
    violations: axe.violations,
    counts: Object.fromEntries(axe.violations.map(v => [v.id, v.count]))
  });
  store.push({
    route: route.name,
    path: route.path,
    width,
    layout,
    axeMeta: axe.meta,
    axe: axe.violations.map(v => ({ id: v.id, impact: v.impact, count: v.count, help: v.help })),
    contrast: axe.violations.filter(v => v.id === 'color-contrast').flatMap(v => v.nodes),
    console: consoleMessages,
    files
  });
  await context.close();
  return { layout, files, consoleMessages };
}

async function captureLoading(browser, route, width) {
  const { context, page } = await newPage(browser, width);
  await page.route('**/api/**', async routeHandler => {
    await sleep(30000);
    await routeHandler.abort();
  });
  await page.goto(`${BASE_URL}${route.path}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector(route.ready, { timeout: 15000 });
  await sleep(900);
  const file = await shot(page, route.name, 'loading', width);
  await context.close();
  return file;
}

async function captureError(browser, route, width) {
  const { context, page } = await newPage(browser, width);
  await page.route('**/api/**', routeHandler => routeHandler.abort('failed'));
  await goto(page, route.path, route.ready);
  await sleep(500);
  const file = await shot(page, route.name, 'error', width);
  await context.close();
  return file;
}

async function captureExploreSearch(browser) {
  const files = [];
  const { context, page } = await newPage(browser, 1440);
  await goto(page, '/explore');
  await page.locator('input[type="search"]').fill('zzzz');
  await sleep(400);
  files.push(await shot(page, 'explore', 'search-no-match', 1440));
  await page.locator('input[type="search"]').fill('');
  await page.getByRole('button', { name: 'Equity exposure' }).click();
  await sleep(400);
  files.push(await shot(page, 'explore', 'filter-equity', 1440));
  await page.setViewportSize({ width: 390, height: 844 });
  await sleep(300);
  files.push(await shot(page, 'explore', 'filter-equity', 390));
  await context.close();
  return files;
}

async function captureWrongAnswer(browser) {
  const files = [];
  const { context, page } = await newPage(browser, 1440);
  await context.addInitScript(() => window.localStorage.clear());
  await goto(page, '/learn/portfolio-mix');
  await page.getByRole('radio', { name: /Only the 70/i }).check();
  await page.getByRole('button', { name: /check my understanding/i }).click();
  await sleep(400);
  files.push(await shot(page, 'lesson', 'quiz-incorrect', 1440));
  await context.close();
  return files;
}

async function captureEmpty(browser, route, width) {
  const { context, page } = await newPage(browser, width);
  await context.addInitScript(() => window.localStorage.clear());
  await goto(page, route.path, route.ready);
  const file = await shot(page, route.name, 'empty', width);
  await context.close();
  return file;
}

/* ------------------------------------------------------------------ */
/* 5. Interaction states                                               */
/* ------------------------------------------------------------------ */

async function captureInteractions(browser, store) {
  const files = [];
  const { context, page } = await newPage(browser, 1440);
  await goto(page, '/');

  const states = [
    { label: 'primary-button-hover', selector: 'main .btn-primary' },
    { label: 'primary-button-focus', selector: 'main .btn-primary', focus: true },
    { label: 'nav-tab-focus', selector: 'header nav a:nth-child(2)', focus: true },
    { label: 'range-pill-focus', selector: 'main .pill:nth-of-type(2)', focus: true },
    { label: 'table-row-hover', selector: 'ol[aria-label="Market watch"] li:first-child' },
    { label: 'form-field-focus', selector: 'main textarea', focus: true }
  ];
  for (const state of states) {
    const target = page.locator(state.selector).first();
    if (!(await target.count())) {
      store.interactionMissing = [...(store.interactionMissing ?? []), state.label];
      continue;
    }
    await target.scrollIntoViewIfNeeded();
    if (state.focus) await target.focus();
    else await target.hover();
    await sleep(250);
    files.push(await shot(page, 'workspace', state.label, 1440));
  }

  const primary = page.locator('main .btn-primary').first();
  await page.evaluate(() => window.scrollTo(0, 0));
  await primary.scrollIntoViewIfNeeded();
  await primary.hover();
  await page.mouse.down();
  await sleep(120);
  files.push(await shot(page, 'workspace', 'primary-button-pressed', 1440));
  await page.mouse.up();
  await sleep(300);
  const navigatedAfterPress = page.url();

  // The pressed link navigates; return to the workspace for the disclosure test.
  await goto(page, '/');

  // Open the only disclosure in the product: the price data table.
  const summary = page.locator('summary').first();
  if (await summary.count()) {
    await summary.scrollIntoViewIfNeeded();
    await summary.click();
    await sleep(400);
    files.push(await shot(page, 'workspace', 'price-table-open', 1440));
  }

  // Focus ring visibility sample.
  const ring = await page.evaluate(() => {
    const button = document.querySelector('main .btn-primary');
    if (!button) return null;
    button.focus();
    const style = getComputedStyle(button);
    return {
      outlineWidth: style.outlineWidth,
      outlineStyle: style.outlineStyle,
      outlineColor: style.outlineColor,
      outlineOffset: style.outlineOffset,
      boxShadow: style.boxShadow
    };
  });

  await context.close();
  return { files, ring, navigatedAfterPress };
}

async function captureRanges(browser) {
  const files = [];
  const { context, page } = await newPage(browser, 1440);
  await goto(page, '/');
  for (const label of ['Available', '1D', '7D', '30D', '1M', '3M', '1Y']) {
    const pill = page.locator('main .pill', { hasText: label }).first();
    if ((await pill.count()) === 0) continue;
    await pill.click();
    await sleep(900);
    files.push(await shot(page, 'workspace', `range-${label}`, 1440));
  }
  await context.close();
  return files;
}

async function captureTrendStates(browser) {
  // The fixture source re-walks its series on every request, so read the
  // rendered chip instead of trusting an earlier fetch, and keep the first
  // asset that shows each direction.
  const files = [];
  const found = {};
  const { context, page } = await newPage(browser, 1440);
  await goto(page, '/');
  const slugs = await page.evaluate(() =>
    [...document.querySelectorAll('ol[aria-label="Market watch"] li a[href^="/explore/"]')].map(link => link.getAttribute('href'))
  );
  await context.close();

  for (const href of slugs.slice(0, 8)) {
    if (found.up && found.down) break;
    for (const width of [1440]) {
      const session = await newPage(browser, width);
      await goto(session.page, href);
      await sleep(900);
      const chip = (await session.page.locator('main .chip').first().innerText()).trim();
      const direction = chip.includes('▲') ? 'up' : chip.includes('▼') ? 'down' : null;
      const symbol = href.split('/').pop();
      if (!direction || found[direction]) {
        await session.context.close();
        continue;
      }
      found[direction] = { href, chip };
      files.push(await shot(session.page, 'asset', `${direction}-${symbol}`, width));
      files.push(await shot(session.page, 'asset', `${direction}-${symbol}`, width, true));
      await session.page.setViewportSize({ width: 390, height: 844 });
      await sleep(400);
      files.push(await shot(session.page, 'asset', `${direction}-${symbol}`, 390));
      await session.context.close();
    }
  }
  return { files, found };
}

async function captureReflectionFlow(browser) {
  const files = [];
  const notes = {};
  for (const width of [1440, 390]) {
    const { context, page } = await newPage(browser, width);
    await context.addInitScript(() => window.localStorage.clear());
    await goto(page, '/your-space');
    files.push(await shot(page, 'notebook', 'empty-state', width));

    await goto(page, '/');
    const field = page.locator('main textarea').first();
    const text = 'Why does a token price fall when more of it is sold?';
    await field.click();
    await field.type(text, { delay: 12 });
    files.push(await shot(page, 'workspace', 'reflection-typing', width));

    const long = 'I want to understand how price and demand connect. '.repeat(20).slice(0, 1000);
    await page.evaluate(value => {
      const area = document.querySelector('main textarea');
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      setter.call(area, value);
      area.dispatchEvent(new Event('input', { bubbles: true }));
      area.focus();
    }, long);
    await sleep(300);
    const counter = await page.locator('main textarea').first().evaluate(area => ({
      length: area.value.length,
      maxLength: area.maxLength,
      counterText: area.parentElement?.querySelector('.num')?.textContent ?? null
    }));
    notes[`limit-${width}`] = counter;
    files.push(await shot(page, 'workspace', 'reflection-limit', width));

    await page.locator('main').getByRole('button', { name: /save reflection/i }).first().click();
    await sleep(600);
    notes[`after-save-toast-${width}`] = (await page.locator('[role="status"]').allTextContents()).join(' | ');
    files.push(await shot(page, 'workspace', 'reflection-saved', width));

    await goto(page, '/your-space');
    notes[`stored-${width}`] = await page.evaluate(() => window.localStorage.getItem('fledge.example-learning.v1'));
    files.push(await shot(page, 'notebook', 'after-saving', width));

    await page.reload({ waitUntil: 'networkidle' });
    await sleep(500);
    notes[`persisted-after-reload-${width}`] = (await page.locator('#saved-reflections-heading').locator('..').textContent()).slice(0, 200);
    files.push(await shot(page, 'notebook', 'after-reload', width));
    await context.close();
  }
  return { files, notes };
}

async function captureLessonCompletion(browser) {
  const files = [];
  const { context, page } = await newPage(browser, 1440);
  await context.addInitScript(() => window.localStorage.clear());
  await goto(page, '/learn/portfolio-mix');
  files.push(await shot(page, 'lesson', 'quiz-idle', 1440));
  await page.getByRole('radio', { name: /Both cash and holdings/i }).check();
  await sleep(200);
  files.push(await shot(page, 'lesson', 'quiz-answered', 1440));
  await page.getByRole('button', { name: /check my understanding/i }).click();
  await sleep(700);
  files.push(await shot(page, 'lesson', 'quiz-correct', 1440));
  files.push(await shot(page, 'lesson', 'quiz-correct', 1440, true));
  const xp = await page.evaluate(() => document.querySelector('header .chip')?.textContent?.trim() ?? null);
  const stored = await page.evaluate(() => window.localStorage.getItem('fledge.example-learning.v1'));
  await context.close();
  return { files, xp, stored };
}

async function captureNavigation(browser) {
  const files = [];
  const { context, page } = await newPage(browser, 1440);
  await goto(page, '/');
  for (const [name, selector] of [
    ['markets', 'header nav a[href="/explore"]'],
    ['portfolio', 'header nav a[href="/portfolio"]'],
    ['learn', 'header nav a[href="/learn"]'],
    ['notebook', 'header a[href="/your-space"]']
  ]) {
    if (!(await page.locator(selector).count())) continue;
    await page.locator(selector).click();
    await page.waitForLoadState('networkidle');
    await sleep(400);
    files.push(await shot(page, 'nav', `to-${name}`, 1440));
  }
  await context.close();
  return files;
}

async function captureTabOrder(browser) {
  const { context, page } = await newPage(browser, 1440);
  await goto(page, '/');
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    document.body.focus();
  });
  const order = [];
  const seen = new Set();
  for (let index = 0; index < 70; index += 1) {
    await page.keyboard.press('Tab');
    const item = await page.evaluate(() => {
      const element = document.activeElement;
      if (!element || element === document.body) return null;
      const style = getComputedStyle(element);
      const role =
        element.getAttribute('role') ||
        { A: 'link', BUTTON: 'button', TEXTAREA: 'textbox', SELECT: 'combobox', SUMMARY: 'summary', INPUT: element.type === 'search' ? 'searchbox' : element.type === 'radio' ? 'radio' : 'textbox' }[element.tagName] ||
        element.tagName.toLowerCase();
      const name =
        element.getAttribute('aria-label') ||
        (element.getAttribute('aria-labelledby') && document.getElementById(element.getAttribute('aria-labelledby'))?.textContent) ||
        element.textContent?.trim().replace(/\s+/g, ' ') ||
        element.getAttribute('placeholder') ||
        '';
      const box = element.getBoundingClientRect();
      return {
        role,
        name: String(name).slice(0, 70),
        tag: element.tagName.toLowerCase(),
        top: Math.round(box.top),
        width: Math.round(box.width),
        height: Math.round(box.height),
        inViewport: box.top < window.innerHeight && box.bottom > 0,
        outline: `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`,
        outlineVisible: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0,
        selector: element.id ? `#${element.id}` : element.className?.toString().slice(0, 60) || element.tagName.toLowerCase()
      };
    });
    if (!item) break;
    const key = `${item.role}|${item.name}|${item.tag}|${item.top}`;
    if (seen.has(key)) break;
    seen.add(key);
    order.push(item);
    if (index === 0) await shot(page, 'a11y', 'focus-skip-link', 1440);
  }
  // A focus ring that may clip: near the right edge.
  const clipped = await page.evaluate(() => {
    const items = [...document.querySelectorAll('button, a[href]')];
    return items
      .map(element => {
        element.focus();
        const box = element.getBoundingClientRect();
        return { box: { left: Math.round(box.left), right: Math.round(box.right) }, text: element.textContent?.trim().slice(0, 40) };
      })
      .filter(item => item.box.right > window.innerWidth - 4 || item.box.left < 4)
      .slice(0, 8);
  });
  await context.close();
  return { order, clipped };
}

/* ------------------------------------------------------------------ */
/* 6. Lighthouse                                                       */
/* ------------------------------------------------------------------ */

async function runLighthouse() {
  if (process.env.SKIP_LH === '1') return { skipped: 'SKIP_LH=1' };
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'
  ].filter(Boolean);
  let chromePath;
  for (const candidate of candidates) {
    try {
      await readFile(candidate);
      chromePath = candidate;
      break;
    } catch {
      /* keep looking */
    }
  }
  if (!chromePath) return { skipped: 'No Chrome or Edge binary found. Set CHROME_PATH.' };

  try {
    const [{ default: lighthouse }, chromeLauncher] = await Promise.all([import('lighthouse'), import('chrome-launcher')]);
    const output = {};
    for (const [label, formFactor] of [['desktop', 'desktop'], ['mobile', 'mobile']]) {
      const chrome = await chromeLauncher.launch({
        chromePath,
        chromeFlags: ['--headless=new', '--no-sandbox', '--disable-gpu'],
        logLevel: 'error'
      });
      try {
        const result = await lighthouse(
          `${BASE_URL}/`,
          {
            port: chrome.port,
            output: 'json',
            logLevel: 'error',
            formFactor,
            screenEmulation: formFactor === 'desktop' ? { disabled: true } : undefined,
            throttling:
              formFactor === 'desktop'
                ? { rttMs: 40, throughputKbps: 10240, cpuSlowdownMultiplier: 1, requestLatencyMs: 0, downloadThroughputKbps: 0, uploadThroughputKbps: 0 }
                : undefined
          },
          undefined
        );
        const lhr = result.lhr;
        const audits = lhr.audits;
        const item = {
          performance: Math.round((lhr.categories.performance?.score ?? 0) * 100),
          accessibility: Math.round((lhr.categories.accessibility?.score ?? 0) * 100),
          bestPractices: Math.round((lhr.categories['best-practices']?.score ?? 0) * 100),
          seo: Math.round((lhr.categories.seo?.score ?? 0) * 100),
          lcpMs: audits['largest-contentful-paint']?.numericValue,
          cls: audits['cumulative-layout-shift']?.numericValue,
          tbtMs: audits['total-blocking-time']?.numericValue,
          totalJsBytes: audits['network-requests']?.details?.items
            ?.filter(row => /javascript/i.test(row.mimeType ?? '') || row.resourceType === 'Script')
            ?.reduce((sum, row) => sum + (row.transferSize ?? 0), 0),
          totalBytes: audits['total-byte-weight']?.numericValue
        };
        output[label] = item;
        await writeJson(path.join(OUT, `lighthouse-${label}.json`), lhr);
      } finally {
        await chrome.kill();
      }
    }
    return output;
  } catch (error) {
    return { skipped: `Lighthouse failed: ${error.message}` };
  }
}

/* ------------------------------------------------------------------ */
/* 7. Main                                                             */
/* ------------------------------------------------------------------ */

async function main() {
  const startedAt = new Date();
  for (const folder of [SCREENS, SAMPLES, AXE_DIR]) {
    await rm(folder, { recursive: true, force: true });
    await mkdir(folder, { recursive: true });
  }

  let commit = process.env.GIT_COMMIT ?? null;
  try {
    const { execSync } = await import('node:child_process');
    commit = execSync('git rev-parse HEAD', { cwd: ROOT }).toString().trim();
  } catch {
    /* not a git checkout */
  }

  const facts = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));
  const webPackage = JSON.parse(await readFile(path.join(ROOT, 'apps/web/package.json'), 'utf8'));
  const apiPackage = JSON.parse(await readFile(path.join(ROOT, 'apps/api/package.json'), 'utf8'));

  log('collecting API samples from', API_URL);
  const { catalog, latency, trend } = await collectSamples();
  log('trend', trend.map(item => `${item.symbol}:${item.weekChangePercent}%`).join(' '));

  const browser = await chromium.launch({ channel: CHANNEL, headless: true });
  const version = browser.version();
  const measurements = [];
  const screens = {};

  for (const route of routes) {
    for (const width of WIDTHS) {
      log('loaded', route.name, width);
      const { files } = await captureLoaded(browser, route, width, measurements);
      screens[`${route.name}__${width}`] = { loaded: files };
    }
  }

  log('states');
  for (const route of routes) {
    for (const width of WIDTHS) {
      screens[`${route.name}__${width}`] = {
        ...screens[`${route.name}__${width}`],
        loading: [await captureLoading(browser, route, width)],
        error: [await captureError(browser, route, width)]
      };
    }
    if (route.empty) {
      for (const width of WIDTHS) {
        screens[`${route.name}__${width}`].empty = [await captureEmpty(browser, route, width)];
      }
    }
  }

  // Partial failure: catalog loads, chart endpoints fail.
  {
    const { context, page } = await newPage(browser, 1440);
    await page.route('**/api/v1/instruments/**', routeHandler => routeHandler.abort('failed'));
    await goto(page, '/');
    await sleep(500);
    screens.workspace__1440['error-chart'] = [await shot(page, 'workspace', 'error-chart', 1440)];
    await context.close();
  }

  log('interactions');
  const interactions = await captureInteractions(browser, {});
  log('ranges');
  const rangeFiles = await captureRanges(browser);
  log('trend states');
  const trendFiles = await captureTrendStates(browser);
  log('reflection flow');
  const reflections = await captureReflectionFlow(browser);
  log('lesson');
  const lesson = await captureLessonCompletion(browser);
  log('navigation');
  const navigation = await captureNavigation(browser);
  log('extras');
  const extras = [...(await captureExploreSearch(browser)), ...(await captureWrongAnswer(browser))];
  log('tab order');
  const tab = await captureTabOrder(browser);
  await browser.close();

  log('lighthouse');
  const lighthouse = await runLighthouse();

  const screenshotFiles = (await import('node:fs')).readdirSync(SCREENS).sort();

  await writeFile(
    path.join(OUT, 'console.md'),
    [
      '# Console output on load',
      '',
      'Captured at every route and each width (1440, 1024, 768, 390).',
      ''
    ].join('\n') +
      WIDTHS.flatMap(width =>
        routes.map(route => {
          const record = measurements.find(item => item.route === route.name && item.width === width);
          const lines = record?.console ?? [];
          return `\n## ${route.name} (${route.path}) at ${width}\n\n${
            lines.length ? lines.map(line => `- [${line.type}] ${line.text}`).join('\n') : '- none'
          }\n`;
        })
      ).join('\n'),
    'utf8'
  );

  await writeFile(
    path.join(OUT, 'tab-order.md'),
    [
      '# Workspace keyboard tab order (1440, fresh load)',
      '',
      `| # | role | accessible name | size | ring |`,
      `| --- | --- | --- | --- | --- |`,
      ...tab.order.map(
        (item, index) =>
          `| ${index + 1} | ${item.role} | ${item.name.replace(/\|/g, '\\|') || '(no name)'} | ${item.width}×${item.height} | ${
            item.outlineVisible ? item.outline : 'none'
          } |`
      ),
      '',
      '## Elements whose focus outline can clip at the viewport edge',
      '',
      ...(tab.clipped.length ? tab.clipped.map(item => `- ${item.text || '(icon)'} — left ${item.box.left}, right ${item.box.right}`) : ['- none found']),
      ''
    ].join('\n'),
    'utf8'
  );

  await writeJson(path.join(OUT, 'metrics.json'), {
    generatedAt: startedAt.toISOString(),
    baseUrl: BASE_URL,
    apiUrl: API_URL,
    browser: { channel: CHANNEL, version },
    measurements,
    interactions,
    reflections,
    lesson,
    navigation,
    extras,
    ranges: rangeFiles,
    trendStates: trendFiles,
    tabOrder: tab,
    screens
  });

  await writeJson(path.join(OUT, 'facts.json'), {
    generatedAt: startedAt.toISOString(),
    commit,
    node: process.version,
    browser: { channel: CHANNEL, version },
    baseUrl: BASE_URL,
    apiUrl: API_URL,
    stack: {
      workspace: { name: facts.name, packageManager: facts.packageManager, engines: facts.engines },
      web: {
        name: webPackage.name,
        scripts: webPackage.scripts,
        dependencies: webPackage.dependencies,
        devDependencies: webPackage.devDependencies
      },
      api: { name: apiPackage.name, scripts: apiPackage.scripts, dependencies: apiPackage.dependencies },
      rootScripts: facts.scripts,
      rootDependencies: facts.dependencies,
      rootDevDependencies: facts.devDependencies
    },
    endpoints: [
      { method: 'GET', path: '/api/v1/instruments', purpose: 'Asset catalog', latency: latency.catalog },
      { method: 'GET', path: '/api/v1/instruments/:id/price', purpose: 'Current price', latency: latency['bitcoin-price'] },
      { method: 'GET', path: '/api/v1/instruments/:id/history', purpose: 'Price history', latency: latency['bitcoin-history'] }
    ],
    catalogSourceIds: [...new Set(catalog.instruments.map(instrument => instrument.id))],
    trend,
    lighthouse,
    screenshots: screenshotFiles
  });

  log(`done: ${screenshotFiles.length} screenshots`);
  console.log(`\nScreenshots: ${screenshotFiles.length}`);
}

await main();
