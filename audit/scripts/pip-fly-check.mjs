import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

await mkdir('audit/pip-fly-check', { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: Number(process.env.PIP_W ?? 1280), height: 900 } });
const page = await context.newPage();
await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
// Dismiss the first-visit bubble if present, then wait out the 20s budget.
await page.getByRole('button', { name: "I'll explore" }).click({ timeout: 3000 }).catch(() => {});
await page.waitForTimeout(21000);

const before = await page.getByRole('button', { name: 'Pip, your guide' }).boundingBox();
console.log('dock at rest:', JSON.stringify(before));
await page.evaluate(() => window.dispatchEvent(new CustomEvent('pip:big-move', { detail: { day: 'Tuesday', asset: 'bitcoin' } })));
await page.waitForTimeout(2000);
const after = await page.getByRole('button', { name: 'Pip, your guide' }).boundingBox();
console.log('dock after big-move flight:', JSON.stringify(after));
await page.screenshot({ path: 'audit/pip-fly-check/fly-to-chart.png' });

// Return home by dismissing, then take the tour (Pip should fly to the chart outline).
await page.getByRole('button', { name: 'Dismiss Pip message' }).click().catch(() => {});
await page.waitForTimeout(1200);
const home = await page.getByRole('button', { name: 'Pip, your guide' }).boundingBox();
console.log('dock back home:', JSON.stringify(home));
await page.getByRole('button', { name: 'Pip, your guide' }).click();
await page.waitForTimeout(600);
await page.getByRole('button', { name: 'Take the tour' }).click();
await page.waitForTimeout(2500);
const tour = await page.getByRole('button', { name: 'Pip, your guide' }).boundingBox();
console.log('dock at tour step 1:', JSON.stringify(tour));
await page.screenshot({ path: 'audit/pip-fly-check/tour-step1.png' });
await browser.close();
