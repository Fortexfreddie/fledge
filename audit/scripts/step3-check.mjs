#!/usr/bin/env node
/** Step 3 live check (real API via dev server on http://localhost:5173):
 * sign-up -> timezone save -> start today's story -> answer -> practice
 * from a course card -> account notebook. Screenshots to audit/auth-check/. */
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

await mkdir('audit/auth-check', { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
const page = await context.newPage();
page.on('response', r => {
  const u = r.url();
  if (u.includes('/learning/attempts') || u.includes('/learning/preferences')) console.log('RESP', r.status(), r.request().method(), u.split('/5173')[1] || u);
});
const email = process.env.STEP3_EMAIL ?? `step3-check-${Date.now()}@example.invalid`;
const password = 'Step3Check!2026xxxx';
if (process.env.STEP3_EMAIL) {
  await page.goto('http://localhost:5173/sign-in', { waitUntil: 'networkidle' }).catch(() => {});
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).first().click();
} else {
  await page.goto('http://localhost:5173/sign-up', { waitUntil: 'networkidle' }).catch(() => {});
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
}
await page.waitForTimeout(2500);
console.log('url after signup:', page.url());
await page.screenshot({ path: 'audit/auth-check/step3-daily-home.png' });

const tzBtn = page.getByRole('button', { name: 'Save time zone' });
console.log('tz picker visible:', await tzBtn.count());
if (await tzBtn.count()) {
  await tzBtn.click();
  await page.waitForTimeout(1500);
  console.log('tz saved, picker gone:', (await page.getByRole('button', { name: 'Save time zone' }).count()) === 0);
}

const todayBtn = page.getByRole('button', { name: 'Today’s story' });
console.log('today story btn:', await todayBtn.count());
if (await todayBtn.count()) {
  await todayBtn.click();
  await page.waitForTimeout(2500);
  console.log('runner visible:', await page.getByText('Your lesson').count());
  const radios = page.locator('input[name="attempt-answer"]');
  console.log('choices:', await radios.count());
  if (await radios.count()) {
    await radios.first().click();
    await page.getByRole('button', { name: 'Check answer' }).first().click();
    await page.waitForTimeout(2000);
    const fb = await page.locator('[role=status]').first().innerText().catch(() => '');
    console.log('feedback:', fb.replace(/\s+/g, ' ').slice(0, 240));
  }
  console.log('AFTER START banner:', (await page.locator('[role=alert]').first().innerText().catch(() => 'none')).replace(/\s+/g, ' ').slice(0, 220));
  await page.screenshot({ path: 'audit/auth-check/step3-attempt-runner.png' });
  await page.getByRole('button', { name: 'Pause here' }).click().catch(() => {});
  await page.waitForTimeout(1200);
}

await page.goto('http://localhost:5173/learn', { waitUntil: 'networkidle' }).catch(() => {});
await page.waitForTimeout(4500);
const practice = page.locator('a[href*="practice="]').first();
console.log('practice links:', await practice.count());
if (await practice.count()) {
  await practice.click();
  await page.waitForTimeout(2500);
  console.log('practice runner:', await page.getByText('Your lesson').count(), 'url:', page.url());
  await page.screenshot({ path: 'audit/auth-check/step3-practice.png' });
}

await page.goto('http://localhost:5173/your-space', { waitUntil: 'networkidle' }).catch(() => {});
await page.waitForTimeout(2000);
console.log('account notebook heading:', await page.getByText('Saved from your course cards.').count());
await page.screenshot({ path: 'audit/auth-check/step3-notebook.png' });
const hdr = (await page.getByRole('banner').innerText()).replace(/\s+/g, ' ');
console.log('header:', hdr.slice(0, 180));

await browser.close();
