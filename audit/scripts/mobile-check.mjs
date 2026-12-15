import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const BASE = (process.env.BASE_URL ?? 'http://localhost:5173').replace(/\/$/, '');
await mkdir('audit/mobile-check', { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const routes = ['/', '/learn', '/explore/bitcoin', '/portfolio', '/your-space', '/sign-up'];
let failures = 0;
for (const w of [320, 360, 390, 430]) {
  for (const route of routes) {
    const context = await browser.newContext({ viewport: { width: w, height: 900 } });
    const page = await context.newPage();
    await page.goto(`${BASE}${route}`, { waitUntil: 'domcontentloaded' }).catch(() => {});
    await page.waitForTimeout(2400);
    const out = await page.evaluate(() => {
      const vw = window.innerWidth;
      const hits = [...document.querySelectorAll('body *')]
        .filter(el => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.right > vw + 1 && !el.closest('[role="region"]');
        })
        .slice(0, 4)
        .map(el => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 45)}`);
      // Squeezed-text detection: elements whose scrollWidth exceeds clientWidth noticeably (text clipped/squeezed columns)
      const squeezed = [...document.querySelectorAll('main h1, main h2, main h3, main p')]
        .filter(el => el.scrollWidth > el.clientWidth + 24 && el.clientWidth > 0 && el.clientWidth < 110)
        .slice(0, 3)
        .map(el => `${el.tagName.toLowerCase()} w=${el.clientWidth} "${(el.textContent || '').slice(0, 40)}"`);
      return { scrollW: document.documentElement.scrollWidth, hits, squeezed };
    });
    const bad = out.scrollW > w + 1 || out.hits.length > 0;
    if (bad) failures += 1;
    console.log(w, route, JSON.stringify(out));
    await context.close();
  }
}
// Notebook card screenshots at mobile widths
for (const w of [320, 360, 390, 430]) {
  const context = await browser.newContext({ viewport: { width: w, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2200);
  const card = page.locator('#tour-notebook');
  await card.scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForTimeout(500);
  await card.screenshot({ path: `audit/mobile-check/notebook-${w}.png` }).catch(() => {});
  await context.close();
}
await browser.close();
console.log(failures ? `RED: ${failures} route/width overflows` : 'GREEN: no mobile overflows');
process.exit(failures ? 1 : 0);
