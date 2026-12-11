# Fledge API capability report (Phase 0, round 2)

Generated 2026-12-11 against commit `2ca5b00` (+ uncommitted audit folder). Machine-readable twin: [`api-capabilities.json`](api-capabilities.json). Live samples: [`api-samples/`](api-samples/) (secrets redacted/omitted). Probe script: [`scripts/phase0-probe.mjs`](scripts/phase0-probe.mjs).

## How this was verified

- **Source reading:** every controller in `apps/api/src/modules/*` + `platform/*`, `bootstrap.ts`, `packages/contracts/src/index.ts` (144 lines, zod schemas are the contract), `packages/simulation-core/src/index.ts`.
- **Observed live:** local Postgres 18 (`pnpm db:start`, loopback 55432 only) + `db:migrate`, then `pnpm --filter @fledge/api dev` with `DATABASE_URL` pointing at that local DB and `ALLOWED_ORIGINS=http://127.0.0.1:4173,http://127.0.0.1:5173`. No CoinGecko key configured (no `.env` in repo root), no other hosts contacted by the probe.
- **Compile caveat (transparency):** on first launch the API failed to compile (`AccountRole` missing from `@fledge/contracts`) because `packages/contracts/dist` + `packages/simulation-core/dist` (git-ignored) were stale (2026-12-07) relative to 2026-12-11 source, and `--filter … dev` bypasses the root `pnpm build` (`tsc -b`) step. After `tsc -b apps/api` (exit 0), the server runs. This is recorded as gap B1 — it is **not** a source type error at HEAD. Behaviour below marked "observed" was seen after that rebuild.
- Global platform facts (all routes): CORS exact-origin allow-list + credentials (`bootstrap.ts:35-41`); rate limit **60 req/60 s/IP** (`bootstrap.ts:42-45`, `429 RATE_LIMITED`); body limit 32 KiB; Helmet. OwnerGuard routes add: session cookie (`fledge_session`, HttpOnly, SameSite=Lax), per-account limiter 120/min, and `BrowserMutationGuard` on writes (Origin allow-list + `Sec-Fetch-Site != cross-site` + JSON content-type, else 403 `CSRF_REJECTED`) — `platform/identity.ts`, `modules/auth/security.ts:13,24-41`. Idempotency-Key format: 8–128 chars `[A-Za-z0-9_.:-]+` (`contracts:67`), actor+operation scoped; reuse with different payload → `409 IDEMPOTENCY_CONFLICT`.

## 0.1/0.2 Route inventory with status

Status key: **works (observed)** = called live in this probe · **works (source only)** = read from code, not called · **blocked** = exists but cannot succeed today (reason given) · **broken** = fails wrongly.

### Platform + market (public)

| Method & path | Auth | Request → Response (schema) | Status |
|---|---|---|---|
| `GET /health/live` | none | — → `{status:'ok'}` inline (`health.controller.ts:12`) | **works (observed)** 200 |
| `GET /health/ready` | none | — → `{status,database,verifiedIdentity,liveReferenceFills,provider}` (`health.controller.ts:17-20`) | **works (observed)** 200, reports `provider:"not-configured"`, `liveReferenceFills:"disabled"` |
| `GET /api/v1/openapi.json` | none | — → Swagger doc, 47 paths (`bootstrap.ts:61`) | **works (observed)** 200 |
| `GET /api/v1/instruments` | none | `{}` query → `{contractVersion,instruments[],attribution}`; element `CandidateInstrument` (`registry.ts:3,26`) + `validationStatus,tradeEnabled,priceCoverage,historyCoverage,disabledReasons` | **works (observed)** 200, 8 instruments |
| `GET /api/v1/instruments/:id/price` | none | `instrumentId` enum (`contracts:9`) → `{snapshot:ReferenceSnapshot,tradeEnabled:false,disabledReasons,attribution}` (`market.service.ts:28`) | **blocked** — 503 `PROVIDER_NOT_CONFIGURED` observed (no CoinGecko Pro key). Code path exists via Pro API adapters (`adapters.ts`) |
| `GET /api/v1/instruments/:id/history` | none | → `{history:MarketHistory,tradeEnabled:false,…}` (`market.service.ts:33`; type `adapters.ts:37`) | **blocked** — same 503 observed |

### Auth + account (session cookie; out of UI scope this round, listed for completeness)

| Method & path | Auth | Request → Response | Status |
|---|---|---|---|
| `POST /auth/sign-up` (+`/api/v1/auth/sign-up`) | BrowserMutationGuard only | `{email,password(15–128),role:'teen'|'parent'}` (`auth.controller.ts:13`) → 201 `AccountState` (`contracts:16-19`) + `Set-Cookie` | **works (observed)** 201 with throwaway local account |
| `POST …/auth/sign-in` | same | `{email,password}` → 200 `AccountState`, rotated cookie | works (source only) |
| `POST …/auth/sign-out` | same | `{}` → 204, clears cookie | works (source only) |
| `POST …/auth/forgot-password` | same | `{email}` → 202 `{message}`; SMTP must be configured or it errors | works (source only); **blocked in this env** (no SMTP env trio) |
| `POST …/auth/reset-password` | same | `{token,password}` → 204 | works (source only) |
| `GET …/auth/me` | OwnerGuard | — → `AccountState{contractVersion,accountId,activeRoundId,role}` | **works (observed)** 200 |
| `PATCH …/auth/me` | OwnerGuard | `{role}` (`contracts:15`) → `AccountState` | works (source only) |

DB-backed auth rate limits (sign-in IP 30/15 min, email 10/15 min; sign-up IP 10/h, email 3/h; `auth-limiter.ts:13-17`) on top of the global 60/min.

### Trading + rounds (all OwnerGuard; all blocked today)

| Method & path | Request → Response | Idempotency | Status |
|---|---|---|---|
| `POST /api/v1/rounds` | `createRoundSchema{contractVersion,startingCash:positiveDecimal,rules?}` (`contracts:34-38`) → commit envelope `{contractVersion,commandId,operation,committedAt,result:{round}}` (`rounds.service.ts:57-61,116`) | **Required** header | **blocked (observed)**: 503 `LIVE_TRADING_DISABLED` — service calls `TradingRuntime.policy()` which throws unconditionally (`runtime.ts:15`) |
| `GET /api/v1/rounds` | `roundListQuerySchema{limit,cursor?}` (`contracts:63-66`) → `{contractVersion,activeRoundId,rounds,nextCursor}` | — | blocked (same policy gate upstream for any usable data; unauthenticated → 401 `AUTH_REQUIRED` observed) |
| `GET /api/v1/rounds/:roundId` | `opaqueId` → `{contractVersion,round,positions,archiveSnapshot}` | — | blocked (no round can be created) |
| `GET /api/v1/rounds/:roundId/portfolio` | → `{startingCash,cash,status,paused,policyVersion,simulated:true,positions[{instrumentId,units,remainingBasisUsd,averageCostUsd(live path only),realizedPnlUsd,unitBasisVersion}],valuation}` (`trading.service.ts:242-262`) | — | **blocked**: non-archived path calls `runtime.policy()` first (`trading.service.ts:250`) → 503. Archived path returns shaped data with `valuation.*:null` but no round can become archived without being created |
| `GET /api/v1/rounds/:roundId/history` | `historyQuerySchema{limit,cursor?}` (`contracts:70-73`) → `{receipts:FinancialReceipt[],nextCursor}` | — | blocked (same upstream) |
| `GET /api/v1/receipts/:receiptId` | → `FinancialReceiptSchema` (`contracts:120-140`) | — | blocked (no fills can exist) |
| `POST /api/v1/rounds/:roundId/trade-previews` | `tradeCommandSchema` (`contracts:39-53`) → preview object (`trading.service.ts:115-125`); blocked → 409 | **none** (deliberately: preview is non-mutating) | **blocked**: `createPreview` requires `runtime.fetchSnapshots()` → `policy()` throws (`runtime.ts:16-17`) |
| `POST /api/v1/trade-previews/:previewId/confirm` | `confirmSchema{contractVersion}` (`contracts:54`; body parsed, ignored) → `FinancialReceipt` | **Required** (8–128 chars) | blocked (no preview can be created) |
| `POST /api/v1/rounds/:id/observe` `/pause` `/resume`, `PATCH …/rules`, `POST …/archive` `/reset` | `{contractVersion,expectedStateVersion,…}` (`contracts:56-62`) → commit envelope | **Required** on all | blocked by dependency (no round exists; resume/observe also need valuation policy) |

### Replay (public preview; token-scoped sessions)

| Method & path | Auth | Request → Response | Status |
|---|---|---|---|
| `GET /api/v1/replay/lesson` | none | `{}` → `replayLessonResponse` (fixed RAY lesson "How much more RAY fits?", terms $100/$20/25%, recorded GeckoTerminal candles) (`replay-responses.ts:42-49`) | **works (observed)** 200 |
| `GET /api/v1/replay/preview` | none | `{date:'2026-12-05'|'2026-12-06', amountUsd}` (`ray-market.ts:24`) → `{priceUsd,before,after,unitsBought,allowed,reason,maxAllowedBuyUsd,…}` | **works (observed)** 200 (400 without `date`) |
| `POST /api/v1/replay/sessions` | **none** (no BrowserMutationGuard on this controller) | `{}` → 201 `{session,learnerToken,guardianToken}` (tokens redacted in sample) | **works (observed)** 201 |
| `GET /api/v1/replay/sessions/:id` | `Authorization: Bearer <role-token>` | → learner/guardian session view | works (source only) |
| `POST /api/v1/replay/sessions/:id/actions` | Bearer role token; optimistic `expectedVersion`+digest replay instead of Idempotency-Key | `replayActionSchema` (`replay-workflow.ts:14-24`) → session view | works (source only) |

### Family/guardian + guided lesson (OwnerGuard; account boundary — no UI this round)

`GET /api/v1/family`, `POST /family/invitations` (parent role required in service), `…/invitations/preview|accept|:id/cancel`, `POST /family/links/:id/unlink`, `GET /api/v1/parent/dashboard`, `GET /api/v1/family/links/:id/lesson`, `…/lesson/preview`, `…/lesson/actions` (guardian-only `decide`, learner-only others). Schemas are local zod in `family.controller.ts:14-42` / `guided-lesson.controller.ts:14`; responses local (`replay-responses.ts`). Status: **works (source only)** — not called live (needs parent+teen accounts, i.e. personal-data flows that are out of scope). No Idempotency-Key anywhere in family module.

## 0.3 Web coverage

The web app today calls **only** the 3 market GETs (`apps/web/src/lib/market.ts:181-183`). Everything else is uncalled. End-user-facing but uncalled: all trading/rounds routes (Phase 3 ticket + portfolio, gated), replay preview/session (Phase 3.6 decision), `GET /auth/me` (session probe for `AuthGate` — still no sign-in UI). Internal/admin or out-of-scope, no UI: family/guardian CRUD, guided-lesson actions, parent dashboard, account role PATCH, password reset, openapi.json. Lessons/reflections/XP/progress: **no endpoints exist** (grep: no controller references lessons/reflections/XP) — they stay browser-local, as today.

## 0.4 The practice-trading questions

- **Can a user place a practice order today? No.** Observed: `POST /api/v1/rounds` (the prerequisite for everything) → 503 `LIVE_TRADING_DISABLED`. Root cause chain: `TradingRuntime.policy()` throws unconditionally (`apps/api/src/modules/trading/runtime.ts:15`); round creation, preview creation (`fetchSnapshots` → `policy()`), and live portfolio valuation (`trading.service.ts:250`) all call it. The comment at `runtime.ts:10-14` states approved live policies are "still unresolved" and no env var/credential enables them — flipping `tradeEnabled` in the catalog alone would **not** unblock trading.
- **Per-instrument flags:** all 8 instruments return `tradeEnabled:false`, `validationStatus:'unvalidated'`, `disabledReasons:['OPEN-01_SOURCE_COVERAGE','OPEN-02_UNIT_VALIDATION','OPEN-03_FRESHNESS_POLICY','OPEN-05_NUMERIC_POLICY']`, `priceCoverage/historyCoverage:'not-checked'` (`registry.ts:25-27`). The web parser requires exactly these literals (`lib/market.ts:101`).
- **What an order needs:** a signed-in account (OwnerGuard session cookie) — *no guardian approval is required for solo rounds* (guardian gates exist only in the family/replay-guided flows); **funding = the round's `startingCash`** (`createRoundSchema`, any positive decimal string — there is **no $25/$50/$100 choice constraint** server-side; UI chips would be presentation only); an **Idempotency-Key is required** for round creation and for confirm (8–128 chars), **not** for preview creation; buys additionally require `privateContent{reason:'learn'|'understand-business'|'diversify'|'other', note?≤1000}` (`contracts:29-32,49`) — a learner-stated reason, stored server-side as private learning content, never exposed in financial projections (`contracts:118-119`).
- **Order shape:** `{contractVersion:'1', instrumentId, action:'buy'|'sell', amountUsd:positiveDecimal, closePosition:boolean=false, privateContent?(buy only)}` (`contracts:39-53`). **Amount is USD-denominated, not units**; units are computed server-side (`calculateTrade`, `simulation-core`). No order types beyond immediate simulated fills at the accepted snapshot price; fractional units are the norm (USD→units division under the numeric policy). Rounding: residual tracked as `roundingResidualUsd` on the receipt; close-out sell amount must equal held notional rounded **down** to cents (`contracts:44-46`). Fees/slippage: **none modeled** — receipts carry `modeledFeesAndSlippage:false` literal (`contracts:138`). Minimums: none in schema beyond `positiveDecimal` (under the eventual numeric policy, `validateAmount` in simulation-core). Staleness: enforced inside `snapshotEligibility`/`requireSnapshot` (simulation-core) against the (currently unapproved) freshness policy — exact thresholds **unknown** until a policy is approved; snapshot itself carries `providerUpdatedAt/lastTradeAt/retrievedAt/freshnessStatus`.
- **Portfolio rendering fields (server):** round cash + startingCash, positions `{instrumentId, units, remainingBasisUsd, averageCostUsd, realizedPnlUsd, unitBasisVersion}`, valuation `{status,totalValue,roundPnlUsd,returnPercent,…}` (`trading.service.ts:258-262`), fills ledger via `/history` + receipts (`FinancialReceipt`: units, acceptedPrice, basisRemovedUsd, realizedPnlUsd, resultingCash, snapshot, filledAt). **Average cost exists server-side** (`averageCost()` simulation-core:206; exposed on the live portfolio path only). Unrealised gain per position is **not** a returned field — it is derivable only as `units × currentPrice − remainingBasisUsd`, i.e. money maths the brief forbids presenting as authoritative; total/round PnL *is* returned in `valuation`. Trade history exists (`/history`, receipts).
- **Replay/simulation:** two distinct things. (a) **Guided RAY replay** (above): fixed recorded candles, public lesson/preview, token sessions with learner/guardian roles — a real learner experience, single-asset. (b) `replay:verify`/`replay:demo` root scripts are developer verification/demo harnesses over the same module (not HTTP routes). No general "replay any asset/week" API exists.
- **Lessons/reflections/XP endpoints:** none (see 0.3).
- **Auth mechanism:** HttpOnly session cookie (`fledge_session` dev / `__Host-fledge_session` prod), SameSite=Lax, Secure in prod (`security.ts:13,24-28`); no bearer tokens for account routes (replay sessions use Bearer role tokens instead). CORS: exact-origin allow-list, credentials enabled. CSRF: `BrowserMutationGuard` (Origin + Sec-Fetch-Site + JSON content-type). Web dev implication: Vite proxy already forwards `/api` to :3000 (`vite.config.ts`), so cookies flow same-origin in dev; production would need `ALLOWED_ORIGINS` to include the web origin exactly. **The web app must not build sign-in (brief constraint)** — Phase 3 ships an `AuthGate` placeholder; trading UI stays disabled until both auth *and* policy exist.

## 0.5 Browser-safety of workspace packages

- `@fledge/contracts`: imports only `zod` (`index.ts:1`). Browser-safe JS. **But** its `package.json` points `main/types` at `dist/`, which is git-ignored — a fresh checkout has no `dist`, and a stale one misleads (gap B1). Importing it from the web app therefore couples `pnpm build:web` to a prior `tsc -b` of the packages.
- `@fledge/simulation-core`: imports `decimal.js` + `@fledge/contracts` only (`index.ts:1-5`). No `node:` imports. Same `dist/` caveat.
- **Decision:** the web app will **not** import either package at runtime (it already mirrors the market contract locally in `lib/market.ts`). Decimal-string handling stays with the existing exact-string formatters; no browser-computed money is ever submitted as authoritative (estimates labelled as such). Revisit only if a future phase needs `calculateTrade` in-browser — and then only behind the root build ordering.

## 0.6 Gaps and change requests (not applied — API is read-only this round)

### (a) Broken or blocked in the API

| # | Item | Evidence | Suggested smallest fix |
|---|---|---|---|
| B1 | Stale `dist/` breaks `--filter @fledge/api dev` with misleading errors (layered: contracts `AccountRole`, then simulation-core replay types) | `packages/contracts/package.json` main→`dist`; dist dated 2026-12-07 vs source 2026-12-11; root `package.json` `dev` builds first but filter scripts don't | Add a `predev`/`prepare`-style step to api (and package) scripts: build workspace deps first (`tsc -b ../../packages/contracts ../../packages/simulation-core`), or document "run root `pnpm dev`, never `--filter … dev` on a stale tree" |
| B2 | All live trading blocked unconditionally | `runtime.ts:15` `policy()` throws `LIVE_TRADING_DISABLED`; observed 503 on round creation | Approve + inject a real `ExecutionPolicy` (numeric/freshness) via a test/prod provider; until then keep the throw (correct fail-closed behaviour) |
| B3 | Price/history need a CoinGecko Pro key; none configured in this env | Observed 503 `PROVIDER_NOT_CONFIGURED` (`provider-client.ts:42`) | Configure `COINGECKO_PRO_API_KEY` in the deployment env (never in repo) |
| B4 | `forgot-password` needs SMTP trio (`SMTP_URL/FROM/AUTH_RESET_URL`) | `config.ts:26-28`, `.env.example` | Configure or accept 503 on that route; not needed by web UI this round |
| B5 | No named response schemas for health/market wrappers, round mutations, trade-preview creation, portfolio | Controllers return inline objects (see inventory) | Add zod response schemas in contracts (documentation + client codegen safety); smallest: type the service returns |
| B6 | Replay session creation is unauthenticated and unguarded (`POST /replay/sessions`, no BrowserMutationGuard, no idempotency) | `replay.controller.ts:32,60` | Acceptable for a demo-token flow, but note abuse/rate surface is global-60/min only; consider BrowserMutationGuard parity |

### (b) Needed by the UI but missing from the API

| # | UI need | Why | Smallest API change |
|---|---|---|---|
| M1 | A way to know trading is enabled without attempting a trade | Ticket must render correct disabled/enabled state from catalog alone | Expose policy state in catalog responses (e.g. `tradingPolicy: 'disabled'\|'enabled'`) or flip `tradeEnabled` server-side only when policy exists (already the intent) — document that `tradeEnabled:true` *implies* policy approved |
| M2 | Per-position unrealised gain/loss and current value | Portfolio screen wants ▲/▼ chips per holding; only totals are returned (`valuation`) | Add `unrealizedPnlUsd` + `currentValueUsd` per position in `portfolioResult` (server-side, from the same snapshots it already fetches) |
| M3 | Available-cash/exposure hints for the ticket (max buy, holdings for sell) | Ticket shows "available cash" and sellable units | Round/portfolio responses already carry cash/positions once reachable; a `GET /rounds/:id` positions payload exists — no new route needed, just unblock B2 |
| M4 | Market cap / rank / supply / ATH / news / categories | Richer asset pages (prior audit §2/§10) | New provider calls + contract fields; explicitly out of scope to fake — listed so the UI doesn't promise them |
| M5 | A general replay endpoint (any asset, any past week) | 5.2 replay-and-guess currently client-side over market history | Expose recorded-candle replay for all instruments (the adapters already fetch OHLCV; replay snapshots exist as a type, `contracts:98-114`) |
| M6 | Lesson/reflection/XP sync | Progress is browser-local today; multi-device would need it | New module + storage; explicitly out of scope this round (brief) |
| M7 | `GET /auth/me` is enough for AuthGate, but no endpoint tells the web app *which* auth methods are configured | AuthGate placeholder only | Optional: include `methods:['cookie']` in a future session-config response |

## 0.6 (capability flags shipped)

`apps/web/src/lib/capabilities.ts` exports typed `capabilities` + `canTrade(instrument)` derived from real catalog fields (`tradeEnabled===true && validationStatus==='validated'` — false for all 8 today), presence flags for portfolio/ledger/replay, `requiresAuthForTrading:true`, and `tradingPolicyEnabled:false` (source-derived from `runtime.ts:15`). All Phase 3 UI reads these.
