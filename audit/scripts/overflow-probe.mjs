import { chromium } from 'playwright';

const browser = await chromium.launch({ channel: 'msedge', headless: true });
for (const w of [640, 320]) {
  for (const route of ['/', '/learn', '/explore/tesla-xstock']) {
    const context = await browser.newContext({ viewport: { width: w, height: 900 } });
    const page = await context.newPage();
    await page.goto(`http://localhost:5173${route}`, { waitUntil: 'domcontentloaded' }).catch(() => {});
    await page.waitForTimeout(2600);
    const out = await page.evaluate(() => {
      const vw = window.innerWidth;
      const hits = [...document.querySelectorAll('body *')]
        .filter(el => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.right > vw + 1 && !el.closest('[role="region"]');
        })
        .slice(0, 5)
        .map(el => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 45)} right=${Math.round(el.getBoundingClientRect().right)} w=${Math.round(el.getBoundingClientRect().width)}`);
      return { scrollW: document.documentElement.scrollWidth, hits };
    });
    console.log(w, route, JSON.stringify(out));
    await context.close();
  }
}
await browser.close();
