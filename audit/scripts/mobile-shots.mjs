import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

await mkdir('audit/mobile-check', { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 900 } });
const page = await context.newPage();

// Workspace: stat tile + what-if card widths
await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2800);
await page.getByText('What if you had practised').scrollIntoViewIfNeeded().catch(() => {});
await page.waitForTimeout(600);
await page.screenshot({ path: 'audit/mobile-check/workspace-390.png' });

// Portfolio: allocation button single-line check
await page.goto('http://localhost:5173/portfolio', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1800);
const alloc = page.getByRole('link', { name: /Understand your allocation/i });
console.log('allocation btn height:', await alloc.evaluate(el => Math.round(el.getBoundingClientRect().height)).catch(() => 'n/a'));
await alloc.scrollIntoViewIfNeeded().catch(() => {});
await page.waitForTimeout(400);
await page.screenshot({ path: 'audit/mobile-check/portfolio-390.png' });

// Learn signed-in: challenges stacking (best effort; sign-in may be rate-limited)
await page.goto('http://localhost:5173/sign-in', { waitUntil: 'domcontentloaded' });
await page.getByLabel('Email').fill('step3-check-1797256522100@example.invalid');
await page.getByLabel('Password').fill('Step3Check!2026xxxx');
await page.getByRole('button', { name: 'Sign in' }).first().click();
await page.waitForTimeout(2200);
const signedIn = (await page.getByRole('button', { name: /Sign out/ }).count()) > 0;
console.log('signed in:', signedIn);
if (signedIn) {
  await page.goto('http://localhost:5173/learn', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  const ch = page.getByText('Which pair was busiest?');
  console.log('challenge visible:', await ch.count());
  if (await ch.count()) {
    await ch.scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'audit/mobile-check/challenges-390.png' });
  }
}
await browser.close();
