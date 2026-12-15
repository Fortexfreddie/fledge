// Local pilot only. Real API + isolated browser profiles, no persisted credentials.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const origin = `http://localhost:${Number(process.env.FLEDGE_WEB_PORT ?? 5173)}`;
const output = resolve(import.meta.dirname, '../.local/pilot');
await mkdir(output, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'msedge' }));
const require = createRequire(import.meta.url);
const errors = [];
const issues = [];
const screens = [320, 390, 768, 1366, 1440];
const page = async () => {
  const p = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
  p.setDefaultTimeout(15000);
  p.on('pageerror', e => errors.push(e.name));
  return p;
};
const go = (p, path) => p.goto(origin + path, { waitUntil: 'domcontentloaded' });
const button = (p, name) => p.getByRole('button', { name });
const link = (p, name) => p.getByRole('link', { name }).first();
const see = (p, text) => p.locator('main').getByText(text).first().waitFor();
const submit = p => button(p, /check answer/i).click();
const select = (p, name) => p.getByRole('radio', { name }).check();
const numeric = (p, value) => p.getByLabel(/your answer/i).fill(value);
async function inspect(p, name) {
  const original = p.viewportSize();
  const position = await p.evaluate(() => scrollY);
  for (const width of screens) {
    await p.setViewportSize({ width, height: width < 500 ? 844 : 768 });
    for (const size of [100, 200]) {
      const overflow = await p.evaluate(async percent => {
        document.documentElement.style.fontSize = `${percent}%`;
        await document.fonts.ready;
        await new Promise(requestAnimationFrame);
        if (document.documentElement.scrollWidth <= innerWidth + 1) return [];
        return Array.from(document.querySelectorAll('main *')).filter(n => n.getBoundingClientRect().right > innerWidth + 1).slice(0, 3).map(n => n.tagName + ':' + n.className.toString().slice(0, 35));
      }, size);
      if (overflow.length) issues.push([name, width, size, overflow]);
      if (size === 100 && [390,1366].includes(width)) {
        await p.evaluate(() => scrollTo(0,0));
        await p.screenshot({ path: `${output}/${name}-${width}.png`, fullPage: true, animations: 'disabled' });
      }
    }
    await p.evaluate(() => document.documentElement.style.removeProperty('font-size'));
  }
  await p.setViewportSize(original);
  await p.evaluate(y => scrollTo(0, y), position);
  if (!await p.evaluate(() => !!window.axe)) await p.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
  const violations = await p.evaluate(async () => (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21aa'] } })).violations.map(v => [v.id, v.nodes.map(n => n.target)]));
  if (violations.length) issues.push([name, 'axe', violations]);
  console.log('Inspected', name, JSON.stringify(issues.filter(i => i[0] === name)));
}

async function guest() {
  const p = await page();
  await go(p, '/workspace');
  await link(p, /^Learn$/i).click();
  await see(p, /Choose a course/i);
  await inspect(p, 'landing');
  await link(p, /^Start here/i).press('Enter');
  await see(p, /Cash is only part/i);
  await inspect(p, 'intro');
  await select(p, /50 in cash/i);
  await submit(p);
  await see(p, /sell it to spend/i);
  await select(p, /40 in cash/i);
  assert.equal(await p.getByText(/sell it to spend/i).count(), 0);
  await submit(p);
  await see(p, /You spent \$10/i);
  await button(p, /next question/i).click();
  await numeric(p, '55.00');
  await submit(p);
  await see(p, /Mission complete/i);
  await link(p, /Try the \$3/i).click();
  await button(p, /See what changed/i).click();
  await see(p, /23\.31/);
  assert.doesNotMatch(await p.locator('main').innerText(), /2\.51|3\.54|25\.468/);
  await inspect(p, 'decision');
  await select(p, /Both portfolios/i);
  await submit(p);
  await see(p, /25\.4680/);
  await see(p, /24\.4611/);
  await select(p, /JUP only/i);
  await submit(p);
  await see(p, /Try a different example/i);
  await inspect(p, 'reveal');
  await p.getByLabel(/Try another amount/i).fill('2.51');
  await button(p, /^Compare$/i).click();
  await see(p, /Showing \$2.51/);
  assert.equal(await p.getByText(/\$2.51 · Fits/).count(), 2);
  await button(p, /Try a different example/i).click();
  await numeric(p, '64');
  await submit(p);
  await see(p, /whole holding/i);
  await numeric(p, '4');
  await submit(p);
  await see(p, /Mission complete/i);
  await button(p, /Save this idea/i).last().click();
  await see(p, /Saved in this browser\./);
  await link(p, /Open notebook/i).click();
  await see(p, /Cash tells you what/i);
  await go(p, '/learn/daily');
  await see(p, /Completed daily closes|matching completed days/i);
  if (await p.getByRole('radio').count()) {
    await inspect(p, 'daily');
    await p.getByRole('radio').first().check();
    await submit(p);
    await see(p, /percentage|divide the price difference/i);
    await see(p, /what comes next/i);
  }
  await go(p, '/replay');
  await link(p, /Explore a historical market/i).click();
  await see(p, /Two separate choices/i);
  const second = p.getByLabel('Compare with');
  const id = await second.inputValue();
  await button(p, /Next replay date/i).click();
  await see(p, /Two separate choices/i);
  assert.notEqual(await second.inputValue(), id);
  await button(p, /Previous replay date/i).click();
  await see(p, /Two separate choices/i);
  assert.equal(await second.inputValue(), id);
  await inspect(p, 'replay');
  await button(p, /^Keep cash$/i).click();
  await see(p, /You kept your cash/i);
  await p.close();
  console.log('Guest intro, retries, transfer, notebook and real replay passed');
}

async function account() {
  const p = await page();
  const counts = new Map();
  p.on('response', r => {
    const path = new URL(r.url()).pathname;
    if (!path.startsWith('/api/')) return;
    const key = path.replace(/[0-9a-f-]{36}/g, ':id');
    counts.set(key, (counts.get(key) ?? 0) + 1);
    if (r.status() >= 400 && r.status() !== 401) {
      console.log('API error', key, r.status(), Object.fromEntries(counts));
      errors.push(['API status', key, r.status()]);
    }
  });
  const email = `pilot-${crypto.randomUUID()}@example.invalid`, password = crypto.randomUUID();
  async function signIn(path) {
    if (path === '/sign-up') await go(p, path);
    else {
      await p.locator('button[aria-controls="account-options"]').click();
      await link(p.locator('#account-options'), /^Sign in$/i).click();
    }
    await p.locator('#email').fill(email);
    await p.locator('#password').fill(password);
    await p.locator('main button[type=submit]').click();
    await p.waitForURL(origin + '/account');
  }
  await signIn('/sign-up');
  await link(p, /^Learn$/i).click();
  await link(p, /^Start here/i).click();
  await button(p, /Start mission/i).click();
  await button(p, /^Hint$/i).click();
  await see(p, /spend straight away/i);
  await select(p, /40 in cash/i);
  await submit(p);
  await see(p, /\+10 XP/);
  await button(p, /Save to notebook/i).click();
  await p.getByRole('textbox', { name: /Your note/i }).fill('My cash is separate from my holding.');
  await button(p, /^Save note$/i).click();
  await see(p, /Saved to your account\./i);
  await link(p, /^Learn$/i).click();
  await link(p, /Resume activity/i).click();
  await see(p, /Same amount owned/i);
  await p.reload({ waitUntil: 'domcontentloaded' });
  await numeric(p, '55');
  await submit(p);
  await see(p, /20 XP total/i);
  await p.locator('button[aria-controls="account-options"]').click();
  await button(p.locator('#account-options'), /Sign out/i).click();
  await button(p, /Account: Guest/i).waitFor();
  await signIn('/sign-in');
  await link(p, /Your notebook/i).click();
  await see(p, /Your course notes/i);
  await see(p, /My cash is separate/i);
  console.log('Private note restored after sign-in');
  await link(p, /^Learn$/i).click();
  await see(p, /1 of \d+ missions complete overall/i);
  await link(p, /Try the challenge/i).click();
  await button(p, /Start mission/i).click();
  await button(p, /See what changed/i).click();
  await select(p, /JUP only/i);
  await submit(p);
  await see(p, /25\.4680/);
  await button(p, /Try a different example/i).click();
  await numeric(p, '4');
  await submit(p);
  await see(p, /40 XP total/i);
  await p.reload({ waitUntil: 'domcontentloaded' });
  await see(p, /40 XP total/i);
  await see(p, /24\.4611/);
  await p.close();
  console.log('Account read/write counts', Object.fromEntries(counts));
  console.log('Private hints, notebook, resume, session restoration and 40 XP passed');
}

try {
  if (process.argv[2] !== 'account') await guest();
  if (process.argv[2] !== 'guest') await account();
  assert.deepEqual(errors, []);
  assert.deepEqual(issues, []);
} finally { await browser.close(); }
