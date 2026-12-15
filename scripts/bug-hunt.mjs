#!/usr/bin/env node
/**
 * Bug-hunt feedback loop (diagnosing-bugs Phase 1).
 * Loads every route at 1440 + 390 against the dev server, collecting:
 * page errors, console errors, failed API requests, horizontal overflow.
 * Plus two targeted probes:
 *  - scroll hijack: a returning user (first-visit seeded as seen) must
 *    still land at scrollY=0 even though the big-move hint fires/flys.
 *  - signed-in header at 390 must not overflow (streak chip + avatar).
 * Exit code 1 if any assertion fails. Env: BASE_URL (default http://localhost:5173),
 * STEP3_EMAIL/STEP3_PASSWORD for the signed-in header probe (optional).
 */
import { chromium } from 'playwright';

const BASE = (process.env.BASE_URL ?? 'http://localhost:5173').replace(/\/$/, '');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const failures = [];
const notes = [];

async function probeRoutes() {
  const routes = ['/', '/explore', '/explore/bitcoin', '/explore/tesla-xstock', '/portfolio', '/learn', '/learn/portfolio-mix', '/your-space', '/sign-in', '/does-not-exist'];
  for (const width of [1440, 390]) {
    for (const route of routes) {
      const context = await browser.newContext({ viewport: { width, height: 900 } });
      const page = await context.newPage();
      const errors = [];
      const failed = [];
      page.on('pageerror', e => errors.push(String(e.message).slice(0, 160)));
      page.on('console', m => {
        if (m.type() !== 'error') return;
        const text = m.text();
        // Expected: signed-out session probe returns 401 from /auth/me.
        if (/status of 401/.test(text)) return;
        errors.push(text.slice(0, 160));
      });
      page.on('response', r => {
        const url = r.url();
        if (!url.includes('/api/')) return;
        if (r.status() >= 400) {
          // Expected: signed-out session probe.
          if (url.includes('/auth/me') && r.status() === 401) return;
          failed.push(`${r.status()} ${url.split('/5173')[1] || url}`);
        }
      });
      await page.goto(`${BASE}${route}`, { waitUntil: 'domcontentloaded' }).catch(() => {});
      await page.waitForTimeout(2600);
      const overflow = await page.evaluate(() => {
        const vw = window.innerWidth;
        return [...document.querySelectorAll('body *')]
          .filter(el => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.right > vw + 1 && !el.closest('[role="region"]');
          })
          .slice(0, 4)
          .map(el => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 50)}`);
      });
      if (errors.length) failures.push(`[console/pageerror] ${route} @${width}: ${errors.slice(0, 3).join(' | ')}`);
      if (overflow.length) failures.push(`[overflow] ${route} @${width}: ${overflow.join(' ; ')}`);
      if (failed.length) notes.push(`[http] ${route} @${width}: ${[...new Set(failed)].slice(0, 4).join(' | ')}`);
      await context.close();
    }
  }
}

async function probeScrollHijack() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript(() => {
    try {
      // Returning user: first-visit greeting already seen, so the big-move
      // hint is the session's first unprompted message and will fly.
      window.localStorage.setItem('fledge.pip.v1', JSON.stringify({ muted: false, tourDone: true, seen: ['first-visit'] }));
      window.localStorage.setItem('fledge.example-learning.v1', JSON.stringify({
        version: 2,
        completedLessonIds: ['practice-money'],
        completedAt: { 'practice-money': new Date().toISOString() },
        reflections: [],
        predictionsMade: 0
      }));
    } catch {}
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4500);
  const scrollY = await page.evaluate(() => window.scrollY);
  console.log('scroll-hijack probe scrollY after load:', scrollY);
  if (scrollY > 50) failures.push(`[scroll-hijack] returning user landed at scrollY=${Math.round(scrollY)} instead of top — Pip flight scrolled the page`);
  await context.close();
}

async function probeSignedInHeader() {
  const email = process.env.STEP3_EMAIL;
  if (!email) {
    notes.push('[header] STEP3_EMAIL not set — signed-in 390px header not probed');
    return;
  }
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto(`${BASE}/sign-in`, { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(process.env.STEP3_PASSWORD ?? 'Step3Check!2026xxxx');
  await page.getByRole('button', { name: 'Sign in' }).first().click();
  await page.waitForTimeout(2200);
  const signedIn = (await page.getByRole('button', { name: /Sign out/ }).count()) > 0;
  if (!signedIn) {
    notes.push('[header] sign-in probe could not sign in (rate limit or credentials)');
  } else {
    const info = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
      headerH: Math.round(document.querySelector('header')?.getBoundingClientRect().height ?? 0)
    }));
    console.log('signed-in header @390:', JSON.stringify(info));
    if (info.scrollW > info.innerW + 1) failures.push(`[header-overflow] signed-in header @390 scrollW=${info.scrollW} > ${info.innerW}`);
    if (info.headerH > 110) failures.push(`[header-height] signed-in header @390 is ${info.headerH}px tall (mobile target ≤72 + streak row)`);
  }
  await context.close();
}

await probeRoutes();
await probeScrollHijack();
await probeSignedInHeader();
await browser.close();

console.log('\n--- NOTES (non-failing) ---');
for (const n of notes) console.log(n);
console.log('\n--- FAILURES ---');
for (const f of failures) console.log(f);
console.log(failures.length ? `\nRESULT: RED (${failures.length} failures)` : '\nRESULT: GREEN');
process.exit(failures.length ? 1 : 0);
