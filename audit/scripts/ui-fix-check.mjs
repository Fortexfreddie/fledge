import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

await mkdir('audit/ui-fix-check', { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();

// Bubble sizing on Workspace (first-visit bubble visible)
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' }).catch(() => {});
await page.waitForTimeout(2500);
const bubbleInfo = await page.evaluate(() => {
  const el = document.querySelector('[aria-live="polite"]');
  if (!el) return 'no aria-live el';
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  return { rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)], visibility: cs.visibility, opacity: cs.opacity, text: (el.textContent || '').slice(0, 60) };
});
console.log('bubble:', JSON.stringify(bubbleInfo));
await page.evaluate(() => window.dispatchEvent(new CustomEvent('pip:reflection-saved')));
await page.waitForTimeout(700);
const bubbleOpen = await page.evaluate(() => {
  const el = document.querySelector('[aria-live="polite"]');
  const r = el?.getBoundingClientRect();
  return r ? { rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)], visibility: getComputedStyle(el).visibility } : null;
});
console.log('bubble open:', JSON.stringify(bubbleOpen));
await page.screenshot({ path: 'audit/ui-fix-check/bubble-auto-height.png', clip: { x: 760, y: 480, width: 520, height: 420 } });
const bubbleBox = await page.locator('[aria-label="Pip, your guide"]').boundingBox().catch(() => null);
console.log('dock button box:', JSON.stringify(bubbleBox));

// Sign in (existing local account from earlier verification) -> Learn page spacing + Start card + avatar
await page.goto('http://localhost:5173/sign-in', { waitUntil: 'networkidle' }).catch(() => {});
await page.getByLabel('Email').fill('step3-check-1797256522100@example.invalid');
await page.getByLabel('Password').fill('Step3Check!2026xxxx');
await page.getByRole('button', { name: 'Sign in' }).first().click();
await page.waitForTimeout(2500);
console.log('signed in url:', page.url());
await page.screenshot({ path: 'audit/ui-fix-check/learn-daily.png', fullPage: false });
const avatar = await page.locator('header [title]').count().catch(() => 0);
console.log('header avatar title count:', avatar);
await browser.close();
