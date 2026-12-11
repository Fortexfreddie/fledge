#!/usr/bin/env node
/**
 * Extra measurements that support the "known suspicions" section.
 * Run after audit.mjs, against the same BASE_URL. Writes audit/extras.json.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const OUT = path.resolve(import.meta.dirname, '..');
const BASE_URL = (process.env.BASE_URL ?? 'http://127.0.0.1:4173').replace(/\/$/, '');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function open(browser, width, height) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC' });
  const page = await context.newPage();
  return { context, page };
}

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'msedge', headless: true });
const result = {};

// 1. Hero: where the subline wraps and how far Pip sits from the text.
{
  const { context, page } = await open(browser, 1440, 900);
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
  await sleep(600);
  result.hero = await page.evaluate(() => {
    const heading = document.querySelector('main h1');
    const subline = heading?.parentElement?.querySelector('p.text-body');
    const pitch = document.querySelector('main section svg[aria-label="Pip, the Fledge mascot"]');
    const paragraph = subline?.getBoundingClientRect();
    const svg = pitch?.getBoundingClientRect();
    const range = document.createRange();
    let lines = [];
    if (subline) {
      const textNode = subline.firstChild;
      const words = subline.textContent.split(' ');
      let cursor = 0;
      let currentTop = null;
      for (const word of words) {
        const start = subline.textContent.indexOf(word, cursor);
        range.setStart(textNode, start);
        range.setEnd(textNode, start + word.length);
        const rect = range.getBoundingClientRect();
        if (currentTop === null || Math.abs(rect.top - currentTop) > 2) {
          currentTop = rect.top;
          lines.push({ top: Math.round(rect.top), words: [word] });
        } else {
          lines.at(-1).words.push(word);
        }
        cursor = start + word.length;
      }
    }
    const lastLine = lines.at(-1);
    return {
      headingHeight: Math.round(heading.getBoundingClientRect().height),
      sublineWidth: paragraph ? Math.round(paragraph.width) : null,
      sublineHeight: paragraph ? Math.round(paragraph.height) : null,
      sublineLines: lines,
      lastLineWords: lastLine?.words,
      sublineRightEdge: paragraph ? Math.round(paragraph.right) : null,
      pipLeft: svg ? Math.round(svg.left) : null,
      pipWidth: svg ? Math.round(svg.width) : null,
      gapSublineToPip: paragraph && svg ? Math.round(svg.left - paragraph.right) : null
    };
  });
  await context.close();
}

// 1b. Same measurement at 390.
{
  const { context, page } = await open(browser, 390, 844);
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
  await sleep(500);
  result.hero390 = await page.evaluate(() => {
    const header = document.querySelector('header');
    const subline = document.querySelector('main h1 + p');
    const pip = [...document.querySelectorAll('main section svg[aria-label="Pip, the Fledge mascot"]')].find(svg => svg.getBoundingClientRect().width > 0);
    const button = document.querySelector('main .btn-primary');
    const h1 = document.querySelector('main h1');
    return {
      headerHeight: Math.round(header.getBoundingClientRect().height),
      h1Top: Math.round(h1.getBoundingClientRect().top + scrollY),
      h1Lines: Math.round(h1.getBoundingClientRect().height / parseFloat(getComputedStyle(h1).lineHeight)),
      sublineLines: subline ? Math.round(subline.getBoundingClientRect().height / parseFloat(getComputedStyle(subline).lineHeight)) : null,
      primaryButtonTop: button ? Math.round(button.getBoundingClientRect().top + scrollY) : null,
      pipLeft: pip ? Math.round(pip.getBoundingClientRect().left) : null,
      pipTop: pip ? Math.round(pip.getBoundingClientRect().top + scrollY) : null,
      pipSize: pip ? Math.round(pip.getBoundingClientRect().width) : null,
      navRows: [...document.querySelectorAll('header nav a')].map(a => Math.round(a.getBoundingClientRect().top))
    };
  });
  await context.close();
}

// 2. Ticker text width inside the coin badge.
{
  const { context, page } = await open(browser, 1440, 900);
  await page.goto(`${BASE_URL}/portfolio`, { waitUntil: 'networkidle' });
  await sleep(500);
  result.coin = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    const context2d = canvas.getContext('2d');
    const rows = [];
    for (const coin of document.querySelectorAll('.coin')) {
      const style = getComputedStyle(coin);
      const box = coin.getBoundingClientRect();
      context2d.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const textWidth = context2d.measureText(coin.textContent.trim()).width;
      rows.push({
        symbol: coin.textContent.trim(),
        circle: `${Math.round(box.width)}×${Math.round(box.height)}`,
        fontSize: style.fontSize,
        textWidth: Number(textWidth.toFixed(1)),
        slack: Number((box.width - textWidth).toFixed(1))
      });
    }
    return rows;
  });
  await context.close();
}

// 2b. Compact coin in the market watch table.
{
  const { context, page } = await open(browser, 1440, 900);
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
  await sleep(700);
  await page.locator('ol[aria-label="Market watch"]').scrollIntoViewIfNeeded();
  result.coinSm = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    const context2d = canvas.getContext('2d');
    return [...document.querySelectorAll('ol[aria-label="Market watch"] .coin')].slice(0, 3).map(coin => {
      const style = getComputedStyle(coin);
      const box = coin.getBoundingClientRect();
      context2d.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const textWidth = context2d.measureText(coin.textContent.trim()).width;
      return {
        symbol: coin.textContent.trim(),
        circle: `${Math.round(box.width)}×${Math.round(box.height)}`,
        fontSize: style.fontSize,
        textWidth: Number(textWidth.toFixed(1)),
        slack: Number((box.width - textWidth).toFixed(1))
      };
    });
  });
  await context.close();
}

// 3. Chart hover, keyboard and axis labels.
{
  const { context, page } = await open(browser, 1440, 900);
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
  await sleep(800);
  const chart = page.locator('svg[viewBox="0 0 800 300"]').first();
  await chart.scrollIntoViewIfNeeded();
  const box = await chart.boundingBox();
  const before = await page.evaluate(() => document.querySelector('main').innerText.length);
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5);
  await sleep(400);
  const during = await page.evaluate(() => ({
    text: document.querySelector('main').innerText.length,
    tooltips: document.querySelectorAll('[role="tooltip"], .tooltip').length,
    chartTextNodes: [...document.querySelectorAll('svg text')].map(node => node.textContent)
  }));
  result.chart = {
    chartBox: box && { width: Math.round(box.width), height: Math.round(box.height) },
    ariaLabel: await chart.getAttribute('aria-label'),
    tabIndex: await chart.getAttribute('tabindex'),
    textBeforeHover: before,
    textDuringHover: during.text,
    tooltipCount: during.tooltips,
    svgTextNodes: during.chartTextNodes,
    gridlineCount: await page.locator('svg[viewBox="0 0 800 300"] line').count(),
    pointMarkers: await page.locator('svg[viewBox="0 0 800 300"] circle').count()
  };
  // Axis: are there price labels anywhere near the chart?
  result.chart.priceLabelsVisible = await page.evaluate(() => {
    const card = [...document.querySelectorAll('section.card')].find(section => section.textContent.includes('Your market view'));
    return [...card.querySelectorAll('text, .num')].map(node => node.textContent.trim()).filter(Boolean).slice(0, 20);
  });
  // Range point counts, read from the disclosure text.
  result.chart.rangeObservations = {};
  for (const label of ['1D', '7D', '1M', '3M', '1Y']) {
    await page.locator('main .pill', { hasText: new RegExp(`^${label}$`) }).click();
    await sleep(500);
    const summary = await page.locator('summary').first().innerText();
    result.chart.rangeObservations[label] = summary.replace(/\s+/g, ' ');
  }
  await context.close();
}

// 4. Streak and reward surfaces in the DOM.
{
  const { context, page } = await open(browser, 1440, 900);
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
  const text = await page.evaluate(() => document.body.innerText);
  result.rewards = {
    mentionsStreak: /streak/i.test(text),
    headerChips: await page.evaluate(() => [...document.querySelectorAll('header .chip')].map(node => node.textContent.trim())),
    mentionsXp: /xp/i.test(text),
    streakTokensUsedInApp: await page.evaluate(() => [...document.getElementsByTagName('*')].some(node => /streak|ember/.test(node.className?.toString() ?? '')))
  };
  await context.close();
}

// 5. "?" icons, disabled trading, tooltips.
{
  const { context, page } = await open(browser, 1440, 900);
  await page.goto(`${BASE_URL}/explore/bitcoin`, { waitUntil: 'networkidle' });
  await sleep(700);
  result.deadAffordances = await page.evaluate(() => {
    const help = [...document.querySelectorAll('svg')].filter(svg => svg.querySelector('path') && svg.parentElement?.textContent?.includes('24h'));
    const disabled = document.querySelector('button[disabled]');
    const helpParents = [...document.querySelectorAll('p')].filter(p => p.querySelector('svg') && /24h|volume|range/i.test(p.textContent ?? '')).map(p => ({
      text: p.textContent.trim(),
      parentTag: p.parentElement.tagName.toLowerCase(),
      interactive: Boolean(p.closest('button, a, [role="button"]'))
    }));
    return {
      helpIconCount: help.length,
      statLabels: helpParents,
      disabledButton: disabled && { text: disabled.textContent.trim(), ariaDisabled: disabled.getAttribute('aria-disabled'), declared: disabled.hasAttribute('disabled') },
      tooltipElements: document.querySelectorAll('[role="tooltip"]').length
    };
  });
  // Click the disabled trading button and see if anything happens.
  const beforeUrl = page.url();
  await page.locator('button[disabled]').first().click({ force: true }).catch(() => {});
  await sleep(300);
  result.deadAffordances.afterDisabledClickUrl = page.url();
  await context.close();
}

// 6. Keyboard reach of the hidden disclosure and nav; axe incomplete rules.
{
  const { context, page } = await open(browser, 1440, 900);
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
  await sleep(600);
  const axePath = path.resolve(import.meta.dirname, '../..', 'node_modules/axe-core/axe.min.js');
  await page.addScriptTag({ path: axePath });
  const incomplete = await page.evaluate(async () => {
    const run = await window.axe.run(document, { runOnly: { type: 'rule', values: ['color-contrast'] } });
    return {
      incomplete: run.incomplete.map(item => ({ id: item.id, nodes: item.nodes.map(node => node.target) })),
      passes: run.passes.length,
      violations: run.violations.length
    };
  });
  result.contrastAudit = incomplete;
  // Fixed dock feasibility at 390: what sits in the bottom-right corner.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await sleep(400);
  result.dockSpace390 = await page.evaluate(() => {
    const zone = { left: 390 - 72, top: 844 - 72, right: 390, bottom: 844 };
    const hits = [];
    for (const element of document.querySelectorAll('footer *, main *')) {
      const box = element.getBoundingClientRect();
      if (box.width && box.height && box.right > zone.left && box.bottom > zone.top && box.top < zone.bottom && box.left < zone.right) {
        hits.push({ tag: element.tagName.toLowerCase(), text: element.textContent.trim().slice(0, 40), box: { left: Math.round(box.left), top: Math.round(box.top), width: Math.round(box.width), height: Math.round(box.height) } });
      }
    }
    return {
      zone,
      overlaps: hits.slice(0, 8),
      mainPaddingBottom: getComputedStyle(document.querySelector('main')).paddingBottom,
      footerHeight: Math.round(document.querySelector('footer').getBoundingClientRect().height),
      viewportBottomContent: hits.length
    };
  });
  await context.close();
}

// 7. Range pill size and pressed animation evidence.
{
  const { context, page } = await open(browser, 390, 844);
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
  await sleep(500);
  result.range24h = await page.evaluate(async () => {
    const response = await fetch('/api/v1/instruments/bitcoin/history');
    const body = await response.json();
    const points = body.history.points;
    const last = Date.parse(points.at(-1).at);
    const day = points.filter(point => Date.parse(point.at) >= last - 86400000);
    const card = [...document.querySelectorAll('section.card')].find(section => section.textContent.includes('24h range'));
    return {
      pointsInLast24h: day.length,
      sampledLow: Math.min(...day.map(point => Number(point.price))),
      sampledHigh: Math.max(...day.map(point => Number(point.price))),
      lastCandleHasHighLow: 'high' in points.at(-1),
      displayedText: card ? card.textContent.match(/24h range[^A-Z]*/)?.[0]?.slice(0, 80) : null
    };
  });
  result.pill = await page.evaluate(() => {
    const pill = document.querySelector('main .pill');
    const style = getComputedStyle(pill);
    const box = pill.getBoundingClientRect();
    return { width: Math.round(box.width), height: Math.round(box.height), fontSize: style.fontSize, transition: style.transitionDuration };
  });
  await context.close();
}

await browser.close();
await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, 'extras.json'), `${JSON.stringify(result, null, 2)}\n`, 'utf8');
console.log(JSON.stringify(result, null, 1).slice(0, 6000));
