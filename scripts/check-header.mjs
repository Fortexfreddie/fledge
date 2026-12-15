#!/usr/bin/env node
/**
 * Signed-in navbar regression check.
 *
 * Regression: switching origin (127.0.0.1 -> localhost) restored a signed-in
 * teen session, and the two-line account trigger ("Signed in · Teen" /
 * "No parent linked", 149px wide) left only ~49px before the flex header
 * wrapped the nav onto a second row — plus XP rendered as "— XP" when the
 * backend contracts dist was stale relative to the frontend parser.
 *
 * Asserts, for guest, session-unavailable, and a freshly provisioned
 * signed-in teen account:
 *  - account trigger is one line and <= 120px wide in EVERY state (full
 *    status stays in the dropdown and the button's aria-label) — the wide
 *    "Status unavailable" label (160px) is what pushed controls to a second row
 *  - at >=1024px (lg) the nav shares the brand row with >= 24px clearance
 *    and the header stays a single 70px row, in every account state
 *  - signed-in XP chip shows a number, not "—" (guest/unavailable may dash)
 * Exit: 0 pass, 1 assertion failure, 2 blocked (sign-up rate-limited).
 * Env: BASE_URL (default http://localhost:5173).
 */
import { chromium } from 'playwright';

const BASE = (process.env.BASE_URL ?? 'http://localhost:5173').replace(/\/$/, '');
const browser = await chromium.launch({ channel: 'msedge', headless: true });

async function measure(page, label) {
  const m = await page.evaluate(() => {
    const r = (el) => (el ? el.getBoundingClientRect() : null);
    const header = document.querySelector('header');
    const brand = document.querySelector('a[aria-label="Fledge home"]');
    const nav = document.querySelector('header nav[aria-label="Main navigation"]');
    const account = document.querySelector('header button[aria-label^="Account:"]');
    const notebook = document.querySelector('header a[href="/your-space"]');
    const chip = document.querySelector('header .num');
    const container = header?.firstElementChild;
    const B = r(brand), N = r(nav), A = r(account), NB = r(notebook), C = r(container?.children?.[1]);
    return {
      innerW: window.innerWidth,
      headerH: Math.round(r(header)?.height ?? 0),
      sameRow: B && N ? Math.abs(N.top - B.top) < 6 : null,
      midGap: N && C ? Math.round(C.left - N.right) : null,
      account: account ? { w: Math.round(A.width), h: Math.round(A.height), text: account.innerText.trim() } : null,
      notebookH: NB ? Math.round(NB.height) : null,
      xp: chip ? chip.textContent.trim() : null,
      scrollW: document.documentElement.scrollWidth,
    };
  });
  console.log(label, JSON.stringify(m));
  return m;
}

let failures = 0;
const check = (label, m, { allowXpDash = false } = {}) => {
  if (m.account?.h > 48) { console.log(`RED [account-height] ${label}: ${m.account.h}px`); failures++; }
  if (m.account && m.account.text.includes('\n')) { console.log(`RED [account-multiline] ${label}: ${JSON.stringify(m.account.text)}`); failures++; }
  if (m.account && m.account.w > 120) { console.log(`RED [account-too-wide] ${label}: ${m.account.w}px`); failures++; }
  if (m.innerW >= 1024 && m.sameRow === false) { console.log(`RED [nav-second-row] ${label}`); failures++; }
  if (m.innerW >= 1024 && m.sameRow && m.midGap !== null && m.midGap < 24) { console.log(`RED [nav-wrap-fragile] ${label}: only ${m.midGap}px between nav and account controls`); failures++; }
  if (m.innerW >= 1024 && m.headerH > 76) { console.log(`RED [header-two-rows] ${label}: header is ${m.headerH}px tall`); failures++; }
  if (!allowXpDash && m.xp && !/^\d+ XP/.test(m.xp)) { console.log(`RED [xp-dash] ${label}: "${m.xp}"`); failures++; }
  if (m.scrollW > m.innerW + 1) { console.log(`RED [overflow] ${label}`); failures++; }
};

const WORKSPACE = `${BASE}/workspace`;

// Guest at 1440 and 1024
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  for (const width of [1440, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(WORKSPACE, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(3000);
    check(`guest@${width}`, await measure(page, `guest@${width}`), { allowXpDash: true });
  }
  await ctx.close();
}

// Session-unavailable (backend unreachable): widest trigger label state.
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.route('**/api/v1/auth/me', r => r.abort());
  for (const width of [1440, 1280, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(WORKSPACE, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(3000);
    check(`unavailable@${width}`, await measure(page, `unavailable@${width}`), { allowXpDash: true });
  }
  await ctx.close();
}

// Signed-in teen: fresh account via same-origin API (sets cookie in this context), then resize.
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(WORKSPACE, { waitUntil: 'domcontentloaded' });
  const email = `header-check-${Date.now()}@example.invalid`;
  const res = await page.evaluate(async (email) => {
    const r = await fetch('/api/v1/auth/sign-up', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: 'HeaderProbe!2026xxxx', role: 'teen' }),
    });
    return r.status;
  }, email);
  if (res !== 201) { console.log(`BLOCKED: sign-up returned ${res} (rate limit?) — retry in a few minutes`); await browser.close(); process.exit(2); }
  for (const width of [1920, 1440, 1280, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(WORKSPACE, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(3000);
    // Home/XP fetch can transiently lose to the global rate limiter after
    // the market calls above; one reload distinguishes that from a parser dash.
    let xp = await page.evaluate(() => document.querySelector('header .num')?.textContent ?? '');
    if (!/^\d+ XP/.test(xp)) {
      await page.goto(WORKSPACE, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(3500);
      xp = await page.evaluate(() => document.querySelector('header .num')?.textContent ?? '');
      console.log(`signed@${width} xp after retry: "${xp.trim()}"`);
    }
    check(`signed@${width}`, await measure(page, `signed@${width}`));
  }
  await ctx.close();
}

await browser.close();
console.log(failures ? `RESULT: RED (${failures} failures)` : 'RESULT: GREEN');
process.exit(failures ? 1 : 0);
