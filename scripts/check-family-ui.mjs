// Run after pnpm build, separately from the other PostgreSQL suites. Each
// journey gets its own test schema, loopback API, and Chrome contexts.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { loadEnvironment } from './env.cjs';

const root = join(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const api = createRequire(join(root, 'apps/api/package.json'));
const web = createRequire(join(root, 'apps/web/package.json'));
const { preview } = await import(pathToFileURL(web.resolve('vite')));
loadEnvironment();
api('reflect-metadata');
require('ts-node').register({ project: join(root, 'tsconfig.test.json'), compilerOptions: { rootDir: root }, transpileOnly: true });
const { Test } = require('@nestjs/testing');
const { isolatedPostgres } = api('./test/support/postgres.ts');
const { configureApp, createAdapter } = api('./src/bootstrap.ts');
const { AppModule } = api('./src/app.module.ts');
const { AppConfig, parseConfig } = api('./src/platform/config.ts');
const { Clock } = api('./src/modules/trading/runtime.ts');
const origin = 'http://127.0.0.1:4175';
const output = join(root, '.local/family-review');
const trigger = p => p.locator('button[aria-controls="account-options"]');
const button = (p, name) => p.getByRole('button', { name });
const click = (p, name) => button(p, name).click();
const see = (p, text) => p.getByText(text).first().waitFor();
const credentials = () => ({ email: `review-${crypto.randomUUID()}@example.invalid`, password: crypto.randomUUID() });

async function capture(p, name, widths = [1440, 390, 320]) {
  const original = p.viewportSize();
  const position = await p.evaluate(() => window.scrollY);
  for (const width of widths) {
    await p.setViewportSize({ width, height: width > 800 ? 920 : 844 });
    await p.evaluate(() => document.fonts.ready);
    await p.evaluate(() => window.scrollTo(0, 0));
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    if (name === 'parent-menu' && width >= 390) {
      assert.ok((await p.locator('header').first().boundingBox()).height < 80);
    }
    // Redact the elements themselves. Full-page screenshots at nonzero scroll
    // can shift coordinate-based masks relative to their original targets.
    await p.screenshot({ path: join(output, `${name}-${width}.png`), fullPage: true, animations: 'disabled',
      style: `[data-contact], [data-contact] *, textarea, input:not([inputmode]):not([type=radio]), select {
        -webkit-text-fill-color: transparent !important; color: transparent !important; text-shadow:none !important;
        background-color: #dfe5e0 !important; caret-color:transparent !important; }` });
  }
  await p.setViewportSize(original);
  await p.evaluate(y => window.scrollTo(0, y), position);
  if (!await p.evaluate(() => !!window.axe)) await p.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
  const violations = await p.evaluate(async () => (await window.axe.run(document, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] }
  })).violations.map(({ id, nodes }) => [id, nodes.map(n => n.target)]));
  if (violations.length) console.log(name, 'axe:', JSON.stringify(violations));
  assert.equal(violations.length, 0);
}

async function menuLink(p, name) {
  await trigger(p).click();
  await p.locator('#account-options').getByRole('link', { name }).click();
}

async function login(p, user, signup = true, parent = false) {
  await p.locator('#email').fill(user.email);
  await p.locator('#password').fill(user.password);
  if (signup && parent) await p.getByRole('radio', { name: 'Parent' }).check();
  await p.locator('main button[type=submit]').click();
  await p.waitForURL(origin + (parent ? '/parent' : '/account'));
  await see(p.locator('main'), parent ? /Invite a learner/i : /No parent linked|Parent linked/i);
}

async function logout(p) {
  await trigger(p).click();
  await click(p.locator('#account-options'), /Sign out/i);
  await p.getByRole('button', { name: /Account: Guest/i }).waitFor();
}

async function invite(p, limit = '25') {
  await p.getByLabel('Maximum in RAY (%)').fill(limit);
  await click(p, /Create invitation/i);
  const code = await p.getByLabel('One-use invitation code').inputValue();
  assert.ok(code.length === 43);
  assert.ok(await p.evaluate(value => ![location.href, JSON.stringify(localStorage), JSON.stringify(sessionStorage)].some(s => s.includes(value)), code));
  return code;
}

async function review(p, code, accepted = true) {
  await p.getByLabel('Invitation code', { exact: true }).fill(code);
  await click(p, /Review invitation/i);
  if (!accepted) return;
  await see(p, /Invitation reviewed/i);
  await click(p, /Accept invitation/i);
  await see(p, /Linked · Learner/i);
}

async function refresh(p) {
  await click(p, /Refresh family/i);
  await button(p, /Refresh family/i).waitFor();
}

async function ask(p) {
  await click(p, /Preview guided buy/i);
  await p.getByLabel(/Message shared with parent/i).fill('Can we discuss this?');
  await click(p, /Request exception/i);
  await see(p, /Request pending/i);
}

async function decisions({ register }) {
  const { page: parent, user } = await register(true);
  await see(parent.locator('main'), /No learners linked/i);
  await capture(parent, 'empty');
  const code = await invite(parent);
  await capture(parent, 'invitation');
  await click(parent, /Copy code/i);
  await see(parent, /Code copied|Copy the selected code/i);
  const { page: teen, user: learner } = await register();
  await menuLink(teen, /Family & invitations/i);
  await review(teen, code, false);
  await see(teen, /Invitation reviewed/i);
  const terms = await teen.locator('main').innerText();
  assert.ok(terms.includes(user.email) && terms.includes(learner.email) && terms.includes('25%') && terms.includes('Private'));
  await capture(teen, 'review');
  await refresh(parent);
  await see(parent.locator('main'), /No learners linked/i);
  await click(teen, /Accept invitation/i);
  await see(teen, /Linked · Learner/i);
  await capture(teen, 'linked');
  await ask(teen);
  await refresh(parent);
  await click(parent, /Review request/i);
  await see(parent, /Can we discuss this/i);
  await capture(parent, 'pending');
  await click(parent, /Approve once/i);
  await see(parent, /Approval hasn’t spent/i);
  assert.equal(await button(parent, /Confirm guided buy|Keep cash|Preview guided buy/i).count(), 0);
  await refresh(teen);
  await see(teen, /Request approved/i);
  await see(teen, '$80.00');
  assert.equal(await button(teen, /Confirm guided buy/i).count(), 0);
  await click(teen, /Preview guided buy/i);
  await teen.getByLabel('Private buy reason').selectOption('learn');
  const note = `Private ${crypto.randomUUID()}`;
  await teen.getByLabel(/Private note/i).fill(note);
  await capture(teen, 'confirmation');
  await click(teen, /Confirm guided buy/i);
  await see(teen, /Lesson complete/i);
  await see(teen, '$75.00');
  await refresh(parent);
  await see(parent, /Lesson complete/i);
  assert.ok(!(await parent.content()).includes(note));
  await capture(parent, 'receipt');
}

async function decline({ register }) {
  const { page: parent } = await register(true);
  const { page: teen, user } = await register();
  await menuLink(teen, /Family & invitations/i);
  const code = await invite(parent);
  await review(teen, code, false);
  await click(teen, /Leave unaccepted/i);
  await see(teen, /No parent linked/i);
  await review(teen, code);
  await teen.reload();
  await see(teen, /Linked · Learner/i);
  await ask(teen);
  await refresh(parent);
  await click(parent, /Review request/i);
  await click(parent, /Decline/i);
  await see(parent, /Request declined/i);
  await refresh(teen);
  await see(teen, /Request declined/i);
  await see(teen, '$80.00');
  await click(teen, /Keep cash/i);
  await click(teen, /Confirm keep cash/i);
  await see(teen, /Lesson complete/i);
  await logout(teen);
  await menuLink(teen, /Sign in/i);
  await login(teen, user, false);
  await menuLink(teen, /My guided lesson/i);
  await see(teen, /Lesson complete/i);
}

async function siblings({ register }) {
  const { page: parent } = await register(true);
  const { page: a, user: first } = await register();
  const { page: b, user: second } = await register();
  await menuLink(a, /Family & invitations/i);
  await menuLink(b, /Family & invitations/i);
  const code = await invite(parent);
  await review(a, code);
  await refresh(parent);
  await review(b, await invite(parent, '28'));
  await ask(a);
  await click(b, /Preview guided buy/i);
  await see(b, /Within the 28% limit/i);
  await refresh(parent);
  const older = parent.locator('section').filter({ hasText: first.email });
  const newer = parent.locator('section').filter({ hasText: second.email });
  await see(older, /25% limit · Request pending/i);
  await see(newer, /28% limit · Awaiting learner/i);
  assert.ok(!(await b.content()).includes(first.email) && !(await a.content()).includes(second.email));
  await capture(parent, 'siblings');
  await click(older, /Review request/i);
  await see(older, /Can we discuss/i);
  await click(newer, /View lesson/i);
  await see(newer, /Linked · Parent/i);
  assert.equal(await newer.getByText(/Can we discuss/i).count(), 0);
  await click(a, /End family link/i);
  await click(a, /Confirm unlink/i);
  await click(a, /Read archive/i);
  await see(a, /Request cancelled/i);
  await capture(a, 'archive');
  await refresh(parent);
  await see(parent, /A link ended/i);
  assert.equal(await older.count(), 0);
  await see(newer, /28% limit/i);
}

async function revocation({ register }) {
  const { page: parent } = await register(true);
  const { page: teen } = await register();
  await menuLink(teen, /Family & invitations/i);
  const code = await invite(parent);
  await review(teen, code);
  await ask(teen);
  await refresh(parent);
  await click(parent, /Review request/i);
  await click(parent, /Approve once/i);
  await see(parent, /Approval hasn’t spent/i);
  await refresh(teen);
  await see(teen, /Request approved/i);
  await click(teen, /Preview guided buy/i);
  await teen.getByLabel('Private buy reason').selectOption('learn');
  await click(parent, /End family link/i);
  await click(parent, /Confirm unlink/i);
  await see(parent, /A link ended/i);
  await click(teen, /Confirm guided buy/i);
  await click(teen, /Read archive/i);
  await see(teen, /Request cancelled/i);
  await see(teen, '$80.00');
  await review(teen, code, false);
  await see(teen, /already used/i);
}

async function unavailable({ register, advance }) {
  const { page: parent } = await register(true);
  const { page: teen } = await register();
  await menuLink(teen, /Family & invitations/i);
  await review(teen, 'x'.repeat(43), false);
  await see(teen, /already used/i);
  const code = await invite(parent);
  await review(teen, code, false);
  await see(teen, /Invitation reviewed/i);
  await click(parent, /Cancel invitation/i);
  await click(parent, /Confirm cancellation/i);
  await see(parent, /Open invitations \(0\)/i);
  await refresh(teen);
  await see(teen, /already used/i);
  assert.equal(await button(teen, /Accept invitation/i).count(), 0);
  const expired = await invite(parent);
  advance(73);
  await review(teen, expired, false);
  await see(teen, /already used/i);
  await refresh(parent);
  await see(parent, /Open invitations \(0\)/i);
  const profile = '**/api/v1/auth/profile';
  await teen.route(profile, route => route.abort());
  await click(teen, /Refresh family/i);
  await see(teen, /Family status is unavailable/i);
  assert.ok((await trigger(teen).innerText()).includes('Links unavailable'));
  assert.equal(await teen.getByText(/No parent linked/i).count(), 0);
  await teen.unroute(profile);
  await click(teen, /Try again/i);
  await see(teen, /No parent linked/i);
  advance(100);
  await click(teen, /Refresh family/i);
  await see(teen, /Your session ended/i);
  assert.equal(await teen.locator('[data-contact]').count(), 0);
  await teen.route('**/api/v1/auth/me', route => route.abort());
  await teen.reload();
  await see(teen, /Status unavailable/i);
  assert.ok(!(await trigger(teen).innerText()).includes('Guest'));
  await capture(teen, 'unavailable', [390]);
}

async function guest({ page }) {
  const p = await page('/');
  await p.getByRole('button', { name: /Account: Guest/i }).waitFor();
  await trigger(p).focus();
  await p.keyboard.press('Enter');
  await p.keyboard.press('Tab');
  assert.ok(await p.evaluate(() => document.activeElement.matches('#account-options a[href="/sign-in"]') && getComputedStyle(document.activeElement).outlineStyle !== 'none'));
  await p.keyboard.press('Escape');
  assert.ok(await trigger(p).evaluate(el => document.activeElement === el && el.getAttribute('aria-expanded') === 'false'));
  await menuLink(p, /Sign in/i);
  await p.locator('#email').waitFor();
  await p.goBack();
  await p.goto(origin + '/learn');
  await p.locator('main h1').waitFor();
  await p.goto(origin + '/your-space');
  await see(p, /Guest rounds stay in this browser/i);
  await menuLink(p, /Create account/i);
  await p.locator('#email').waitFor();
}

async function startingView({ register }) {
  const { page: p } = await register(true);
  await p.setViewportSize({ width: 1440, height: 920 });
  await p.goto(origin + '/portfolio');
  await see(p, /Choose your starting balance/i);
  await p.getByRole('button', { name: /Signed in · Parent view. No learners linked/i }).waitFor();
  await trigger(p).click();
  await see(p, /Markets and Portfolio are yours/i);
  await capture(p, 'parent-menu');
  await p.locator('#account-options').getByRole('link', { name: /Parent dashboard/i }).click();
  await see(p.locator('main'), /No learners linked/i);
  await see(p, /Guide learners here/i);
  await logout(p);
}

async function localRecords({ page }) {
  const p = await page('/portfolio');
  await see(p, /Saved only in this browser/i);
  await click(p, /^\$25$/);
  await click(p, /Start practice round/i);
  await see(p, /started with \$25.00/i);
  await p.goto(origin + '/');
  const thought = `Only on this device ${crypto.randomUUID()}`;
  await p.locator('textarea[name=reflection]').fill(thought);
  await click(p, /Save reflection/i);
  await see(p, /Reflection saved in this browser/i);
  await menuLink(p, /Create account/i);
  await login(p, credentials());
  await p.goto(origin + '/your-space');
  await see(p, /Guest rounds stay separate/i);
  assert.ok(!(await p.content()).includes(thought));
  await p.goto(origin + '/portfolio');
  await see(p, /Choose your starting balance/i);
  assert.equal(await p.getByText(/started with \$25.00/i).count(), 0);
  await logout(p);
  await see(p, /started with \$25.00/i);
  await p.goto(origin + '/your-space');
  await see(p, thought);
}

async function privacy({ register }) {
  const { page: parent } = await register(true);
  const { page: teen } = await register();
  await menuLink(teen, /Family & invitations/i);
  await review(teen, await invite(parent));
  await teen.goto(origin + '/learn/crypto');
  await button(teen, /Start mission/i).first().click();
  await button(teen, /Save to notebook/i).first().click();
  const note = `Course note ${crypto.randomUUID()}`;
  await teen.getByLabel(/Your note \(optional\)/i).fill(note);
  await click(teen, /Save note/i);
  await see(teen, note);
  await teen.locator('input[value=bmoney]').check();
  await click(teen, /Check answer/i);
  await see(teen, /\+10 XP/i);
  await refresh(parent);
  await click(parent, /View lesson/i);
  await see(parent, /Linked · Parent/i);
  assert.ok(!(await parent.content()).includes(note));
  await parent.goto(origin + '/your-space');
  await see(parent, /Guest rounds stay separate/i);
  await see(parent, /0 XP/i);
  assert.ok(!(await parent.content()).includes(note));
  await parent.goto(origin + '/learn/crypto');
  await see(parent, /0 of 6 missions|0 of \d+ missions/i);
  assert.equal(await parent.getByText(/Resume mission/i).count(), 0);
}

async function sessions({ page }) {
  const p = await page('/sign-up');
  const teen = credentials();
  await login(p, teen);
  await p.reload();
  await see(p, /No parent linked/i);
  await capture(p, 'teen');
  const other = await p.context().newPage();
  await other.goto(origin + '/account');
  await see(other, teen.email);
  await p.getByRole('radio', { name: 'Parent' }).check();
  await click(p, /Save starting view/i);
  await see(p, /Starting view saved/i);
  await see(other.locator('main'), /No learners linked/i);
  await menuLink(p, /Parent dashboard/i);
  await see(p, /No learners linked/i);
  await logout(p);
  await other.waitForURL(origin + '/sign-in');
  assert.ok(!(await other.content()).includes(teen.email));
  await p.goBack();
  await p.waitForURL(origin + '/sign-in');
  assert.ok(!(await p.content()).includes(teen.email));
  await other.close();
  await login(p, teen, false, true);
  await menuLink(p, /Your account/i);
  await see(p, teen.email);
  await p.goto(origin + '/learn');
  await p.getByRole('button', { name: /Account: Signed in · Parent/i }).waitFor();
  await logout(p);
  await menuLink(p, /Create account/i);
  const next = credentials();
  await login(p, next);
  await see(p, next.email);
  assert.ok(!(await p.content()).includes(teen.email));
}

async function run(browser, test) {
  const pg = await isolatedPostgres();
  let app, site, hours = 0, errors = 0;
  const statuses = {};
  const contexts = [];
  try {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AppConfig).useValue({ value: parseConfig({ NODE_ENV: 'test', DATABASE_URL: pg.config.value.DATABASE_URL, ALLOWED_ORIGINS: origin }) })
      .overrideProvider(Clock).useValue({ now: () => new Date(Date.now() + hours * 3600000) }).compile();
    app = module.createNestApplication(createAdapter(), { logger: false });
    await configureApp(app);
    await app.listen(0, '127.0.0.1');
    site = await preview({ configFile: false, root: join(root, 'apps/web'), preview: {
      host: '127.0.0.1', port: 4175, strictPort: true, proxy: { '/api': { target: await app.getUrl() } }
    } });
    async function page(path) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
      contexts.push(context);
      context.setDefaultTimeout(7000);
      context.on('page', p => p.on('pageerror', () => errors++));
      context.on('response', r => {
        // The test API has no live market provider. Workspace shows unavailable prices.
        const unavailablePrice = r.status() === 503 && new URL(r.url()).pathname.startsWith('/api/v1/instruments/');
        if (r.status() === 429 || (r.status() >= 500 && !unavailablePrice)) errors++;
        if (new URL(r.url()).pathname.startsWith('/api/')) statuses[r.status()] = (statuses[r.status()] || 0) + 1;
      });
      const p = await context.newPage();
      await p.goto(origin + path);
      return p;
    }
    async function register(parent = false) {
      const p = await page('/sign-up');
      const user = credentials();
      await login(p, user, true, parent);
      return { page: p, user };
    }
    await test({ page, register, advance: n => { hours += n; } });
    assert.equal(errors, 0);
    console.log('PASS', test.name);
  } finally {
    console.log(test.name, 'HTTP counts', statuses);
    await Promise.all(contexts.map(c => c.close()));
    await site?.close();
    await app?.close();
    await pg.close();
  }
}

const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const test of [guest, localRecords, sessions, startingView, decisions, decline, siblings, privacy, revocation, unavailable]) {
    if (process.argv.length > 2 && !process.argv.slice(2).includes(test.name)) continue;
    try { await run(browser, test); }
    catch (err) {
      // Never log Playwright traces, form contents, contacts or invitation codes.
      const lines = Array.from(err.stack?.matchAll(/check-family-ui\.mjs:(\d+)/g) || [], m => m[1]);
      console.error(`FAIL ${test.name} at lines ${lines.join(',')}: ${err.name}`);
      process.exitCode = 1;
    }
  }
} finally { await browser.close(); }
