# Fledge round 2 — final report

Builds on [`AUDIT.md`](AUDIT.md) (round 1) and [`API_CAPABILITY.md`](API_CAPABILITY.md) (Phase 0, committed first). Commits on `feat/implementing-ui`: `4824dcf` (Phase 0) → `1cc7ff9` (Phase 1) → `a59f372` (Phase 2) → `1dbc98b` (Phase 3) → `b737512` (Phase 4) → `80cc991` (Phase 5) → fix commit for the Market watch grid. `pnpm build:web` passes and web tests pass (30/30) at every phase. No files under `apps/api`, `packages/contracts`, or `packages/simulation-core` were modified (Phase 0 observed the API against a local-only Postgres on 127.0.0.1:55432).

## 1. API capability summary

Full matrix, per-route status, samples, and both gap lists: [`API_CAPABILITY.md`](API_CAPABILITY.md) + [`api-capabilities.json`](api-capabilities.json) + [`api-samples/`](api-samples/). Headlines:

- **Works (observed live):** `/health/live`, `/health/ready`, `GET /api/v1/instruments` (real catalog), auth sign-up + `GET /auth/me` (throwaway local account), public replay lesson/preview/session-create.
- **Blocked:** price/history (503 `PROVIDER_NOT_CONFIGURED` — no CoinGecko Pro key in this env); **all trading** — `POST /api/v1/rounds` → 503 `LIVE_TRADING_DISABLED` because `TradingRuntime.policy()` throws unconditionally (`apps/api/src/modules/trading/runtime.ts:15`). Round creation, previews, confirms, and live portfolio valuation all sit behind that throw. Catalog `tradeEnabled:false`/`validationStatus:'unvalidated'` for all 8 instruments is a second, independent gate (`registry.ts:25-27`).
- **Order shape (contract):** USD amount string, buy/sell, buy requires `privateContent.reason`; Idempotency-Key required on create-round and confirm, not on preview; no fees modeled; fractional units computed server-side; **average cost is returned** on the live portfolio path (`trading.service.ts:260`); per-position unrealised PnL is **not** returned (gap M2).
- **Replay:** server replay is one fixed RAY guided lesson (public preview + token sessions), not a general replay API. Phase 3 shipped its public preview card on the RAY asset page; Phase 5's replay-and-guess is client-side over market history for any asset.
- **Lessons/reflections/XP:** no endpoints — stay browser-local (schema v2 this round).
- **Broken/blocked in API (suggested fixes recorded, not applied):** B1 stale git-ignored `dist/` breaks `--filter @fledge/api dev` with misleading layered compile errors (root `pnpm build` first avoids it; recommend a predev build step); B2 unapproved execution policy (fail-closed throw is correct); B3 missing CoinGecko key; B4 SMTP trio unset; B5 missing named response schemas; B6 unauthenticated replay session creation.
- **Missing in API for the UI:** policy-state field in catalog (M1), per-position unrealised PnL/value (M2), market cap/rank/supply/ATH/news/categories (M4 — none faked), general replay (M5), progress sync (M6, out of scope).

Web capability flags live in `apps/web/src/lib/capabilities.ts` and drive all Phase 3 enablement (`canTrade` derives from live catalog fields only).

## 2. Before/after numbers (targets from the brief)

| Target | Before (round-1 audit) | After | Verdict |
|---|---|---|---|
| Market card top @1440×900 | 378 px | **253 px** (target ≤270) | ✅ |
| Market card top @390×844 | 761 px | **325 px** (target ≤330) | ✅ (H1 is 36/40px below 640px instead of 48/52 — see deviations) |
| Header height @390 | 214 px | **70 px** (target ≤72) | ✅ |
| Coin slack (NVDAX, worst) | −0.9 px (overflow, 44px/12px) | **+6.8 px** (48px/11px; TSLAX +10.3, AAPLX +9.1) | ✅ |
| `<summary>` hit height | 19 px | **36 px** + `:focus-visible` ring | ✅ |
| CoinGecko link hit height | 18 px | **36 px** | ✅ |
| Range-pill transition | `0s` | **0.08s** | ✅ |
| Horizontal overflow (all routes/widths) | none | **none** | ✅ |
| Axe violations | 0 (1 incomplete contrast) | **0** (incomplete unchanged) | ✅ |
| Lighthouse desktop perf / a11y / CLS / LCP | 100 / 100 / 0.002 / 603ms | **87 / 100 / 0.248 / 599ms** | ⚠️ CLS regressed (see below) |
| Lighthouse mobile perf / a11y / CLS / LCP | 90 / 100 / 0.000 / 1739ms | **79 / 100 / 0.061 / 2528ms** | ⚠️ regressed |
| Total JS transferred | 112,986 B | **129,402 B** (+14.5%) | ⚠️ cost of ticket/Pip/features |

CLS regression is real and recorded, not hidden: the late-loading WhatIf/Replay cards and Pip dock bubble shift content below the chart. LCP is stable on desktop, worse on mobile. This needs a follow-up pass (reserve space / render cards in skeleton height) — listed under decisions/bugs.

## 3. Verified against the real API vs fixtures only

| Feature | Real API (observed) | Fixture only |
|---|---|---|
| Catalog, health, openapi | ✅ real responses (`api-samples/`) | — |
| Price/history charts, Explore cards, scrubbing | ❌ price/history 503 here (no key) | ✅ contract-shaped fixture server used for all chart screenshots |
| Trade ticket disabled state + reasons | ✅ reasons are the server's real `disabledReasons[]` codes from the real catalog | Rendered against fixture catalog with identical codes |
| Ticket → review → confirm flow | ❌ round creation itself 503s live | ✅ in-page route interception + unit tests (26→30 web tests); **never presented as real** — screenshots named `ticket__enabled-fixture__*` |
| AuthGate | ✅ `/auth/me` 401/200 semantics observed live | Signed-in branch untested live (no sign-in UI by design) |
| Server replay preview card (RAY) | ✅ public preview endpoint observed 200 and consumed as-is | Error/loading branches via code paths only |
| Portfolio page | ✅ static example (client constants, unchanged) | Server portfolio UI intentionally not built — rounds cannot be created (policy) |
| Pip, lessons, glossary, what-if, replay-guess, resurfacing, weekly dots | Client-local by design; lesson/reflection persistence verified in-browser | — |

## 4. Screenshots — `audit/screens-v2/` (24 files)

`workspace__loaded__1440.png`, `workspace__loaded__1440__full.png`, `workspace__loaded__390.png`, `workspace__loaded__390__full.png`, `bottom-tab-bar__390.png`, `chart__scrub-tooltip__1440.png`, `chart__scrub-keyboard__1440.png`, `chart__guide-on__1440.png`, `what-if-card__1440.png`, `glossary__popover__1440.png`, `ticket__disabled-reasons__1440.png`, `ticket__disabled-reasons__390.png`, `ticket__enabled-fixture__1440.png`, `ticket__review-step__1440.png`, `ticket__result__1440.png`, `portfolio__1440.png`, `portfolio__1440__full.png`, `lesson__pip-show-me-where__1440.png`, `pip__mood-idle__1440.png`, `pip__mood-happy__1440.png`, `pip__mood-curious__1440.png`, `pip__mood-thinking__1440.png`, `pip__mood-sleepy__1440.png`, `pip__mood-explain__1440.png`.
Regenerate with `node audit/scripts/audit-v2.mjs` (preview + API fixture running; see script header). Note: mood stills differ mainly by bubble text/pose — hop/blink motion is not visible in stills.

## 5. Decisions needed from you

1. **Auth boundary (blocking trading UI):** trading needs a session cookie, and this round deliberately built no sign-in. Decide: build sign-in next round, or keep `AuthGate` placeholder? Also decide the account model for teens (who creates accounts, parental consent flow via the existing family module?).
2. **Streak:** none exists and none was built (copy says "No streak to maintain"). Weekly dots shipped instead. Confirm we keep it that way — a real streak would need completion timestamps (now stored in v2) plus a product decision.
3. **API fixes (not applied, per constraints):** approve an execution policy or keep `LIVE_TRADING_DISABLED`? Configure a CoinGecko Pro key so price/history work live? Add the dev-build step (B1) so `--filter … dev` stops producing misleading stale-dist errors? Add per-position unrealised PnL (M2) and a catalog policy-state field (M1)?
4. **CLS regression** (desktop 0.002 → 0.248): approve a follow-up fix pass (reserved heights for WhatIf/Replay cards, dock bubble that doesn't shift layout)?
5. **Prediction XP cap** (5 finishes credited): keep, remove, or change?
6. **Tour placement:** Pip's dock stays fixed; tour uses outline + bubble rather than Pip physically moving beside each target. Acceptable, or invest in anchored tour bubbles?

## 6. New strings for copy review + unused deps + bugs not fixed

**New strings (single list):**
- Pip: "Hi, I'm Pip. This is practice money, so you can't break anything. Want a quick look around?" · "Show me" / "I'll explore" · "Saved. Good question." / "Nice noticing." / "That's now in your notebook." · "Something moved on {day}. I can't see the news, but you can write down what you think." · "Add a thought" · "Markets are taking a breather. Your practice portfolio is safe." · "Try again" · "I can't save anything in this browser right now, so notes will vanish when you close the tab." · "Nothing here yet. A thought can be as small as “I wonder why…”" · "Tip: drag across the chart to see the price at any moment." · "{Asset}. Tap any ? to ask what a number means." · "You can buy a small piece of something. That's called a fractional unit." · "Your first practice buy. I'll keep track of your average cost." · "What's average cost?" · "Your average cost is now {avg}, a blend of both buys." · "What am I looking at?" · "Take the tour" · "Quiet Pip" / "Unmute Pip" · "Pip, your guide" · "Dismiss Pip message" · tour steps ×4 (chart/portfolio/notebook/trade wordings in `PipProvider.tsx`).
- Lessons: "This one takes about {n} minutes." · "Pip, explain this" · "Good try — the idea is in the lesson. Want me to show you where?" · "Show me where" · "Still tricky? I can show you the exact section that teaches this." · "Show me the answer" · "Stuck? I can explain this section more simply." + per-section `simpler`, per-option `whyNot`, `recap`, `starters` in `lib/content.ts` (3 existing lessons extended; 2 new lessons "One price from two buys" and "Gains, losses and what they mean", both marked "Drafted by agent — needs human review.").
- Glossary (10 terms, one-liners in `lib/glossary.ts`): 24h volume, 24h range, price change, allocation, available cash, holdings, units/fractional units, average cost, gain/loss, virtual USD. No market-cap term (no data).
- Ticket/errors: "Practice {SYMBOL}" · "Practice money only. Nothing here uses real money." · disabled-reason sentences for `OPEN-01/02/03/05` (`lib/trading.ts`) · "How this price works" · "Sign in to practice trading" + AuthGate body · "Amount in practice dollars" · "Why are you practising this buy?" · "Review practice trade" · review sentence template · "Confirm practice trade" · error copy for LIVE_TRADING_DISABLED / RATE_LIMITED / AUTH_REQUIRED / INSUFFICIENT_CASH / INSUFFICIENT_UNITS / PRICE_STALE / PROVIDER_* / IDEMPOTENCY_CONFLICT / REFRESH_REQUIRED / network.
- Learning features: "What if you had practised with $10?" · "Practice maths on past prices. Not advice, not a forecast." · "Replay and guess" · "Higher or lower than where it stops?" · "Prices are hard to predict, even for experts…" · "A thought from {date}" · "Add a follow-up thought" · "This week" (weekly dots) · chart guide legend (1 line / 2 dashed / 3 dot + gap sentence) · replay-preview card copy on the RAY page.

**Unused dependencies (pre-existing, not removed — no-new-deps rule cuts both ways):** `framer-motion` and `@fontsource-variable/geist(-mono)` are installed in `apps/web` but have zero imports in `src` (motion is CSS only this round). Recommend removing in a cleanup commit.

**Bugs found but not fixed:**
1. **Stale-`dist` dev trap (B1)** — `--filter @fledge/api dev` fails with layered misleading TS errors on a tree whose ignored `dist/` predates source. Root `pnpm dev` (build-first) works.
2. **Lighthouse CLS regression** (above).
3. **Pip tour** does not physically move beside targets (fixed dock + outline + bubble instead); mood poses are subtle in stills.
4. **Weekly-dots** day matching uses both UTC and local date keys — near-midnight timezone edge cases may fill the adjacent dot. Cosmetic only.
5. **Drawer Trade button** originally overflowed its table column; widened to 216px in the fix commit (table internal min-width now 1072px, still contained).
6. **Replay session creation is unauthenticated** server-side (B6) — recorded, not ours to fix under read-only API constraint.
7. Mobile H1 uses 36/40px below 640px to meet the ≤330px market-card target (48/52px at ≥640px) — deliberate trade-off between two brief targets, flagged here.
