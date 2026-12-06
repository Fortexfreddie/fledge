# Fledge — backend

Runnable **NestJS + Fastify + TypeScript**, PostgreSQL/Drizzle persistence, shared simulation/contracts, CoinGecko integration, Supabase bearer verification, and a tested solo round lifecycle. **No frontend or approved live-reference fill capability is claimed.** Actual Supabase-project sign-in still needs project configuration/validation. All trading is paper bookkeeping; virtual USD is not USDC or redeemable money.

The product documents under `docs/` are preserved: [SRS](docs/SRS.md), [architecture](docs/BACKEND_ARCHITECTURE.md), and [implementation prompt](docs/BACKEND_IMPLEMENTATION_PROMPT.md). See [Phase 2 status](docs/PHASE2_STATUS.md), [historical Phase 1 status](docs/IMPLEMENTATION_STATUS.md), and [authenticated market-data evidence](docs/MARKET_DATA_VALIDATION.md).

## Versions

- Node **24.21.0 LTS** (`.node-version`; supported runtime range 24.x from 24.21).
- pnpm **12.3.4** (`packageManager`; use Corepack or install this exact version).
- Nest **11.2.12**, Fastify **5.12.8**, Swagger **11.4.8**.
- TypeScript **6.0.3**, Drizzle ORM **0.45.4** / Kit **0.31.11**, pg **8.23.1**, decimal.js **10.6.0**, Zod **4.6.7**, Jest **30.5.2** / ts-jest **29.4.15**.
- jose **6.3.0** for verified Supabase asymmetric JWTs (native dynamic ESM import).
- Native PostgreSQL **18**; checks were run against the installed **18.1**. Use a supported, patched PostgreSQL version for any future deployment.

Stable versions and peer ranges were checked against registry metadata. Nest 11 is deliberately pinned for the CommonJS workspace; Nest 12 is ESM-only and is not a drop-in upgrade here. Drizzle's advertised 1.0 beta is **not** used. `pnpm-lock.yaml` is included. Jest needs its VM-module flag for a transitive ESM dependency; the test commands already include it (Node prints an experimental VM warning).

## Install and start — no Docker

Run from this directory in PowerShell:

```powershell
corepack pnpm --version
pnpm install --frozen-lockfile
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
pnpm db:start
pnpm build
pnpm db:migrate
pnpm dev
```

**Never overwrite an existing `.env` containing credentials.** On macOS/Linux, copy the example only if `.env` does not exist; the pnpm commands are the same. Install native PostgreSQL 18 first. If binaries are not on PATH/in a standard install, put their directory in the private `.env` as `PG_BIN` (for example `C:\Program Files\PostgreSQL\18\bin`). The helper also detects common Windows, Homebrew, and Linux PostgreSQL 18 locations. It does **not** download/install PostgreSQL or require a Windows service/admin account. Native `initdb` must run as a non-root OS user.

`pnpm db:start` creates and starts **only this project's** `.local/postgres/data` cluster, listens on `127.0.0.1:55432`, and creates `fledge` and `fledge_test`. It does not use or alter your installed/default cluster. It refuses an unrecognized data directory. Its deliberately public local-only role/password are in `.env.example`; never reuse them for deployment. Local data is ignored by Git and preserved on `pnpm db:stop`.

`pnpm dev` builds the shared packages and runs TypeScript through ts-node (restart after edits; no hot reload promise). For compiled execution, run `pnpm build` then `pnpm start`. Migrations are a separate command, not automatic startup behavior.

### Using pgAdmin

pgAdmin is a GUI **for PostgreSQL**, not a replacement database. You can register the project cluster in pgAdmin:

| Connection field | Local project value |
| --- | --- |
| Host | `127.0.0.1` |
| Port | `55432` |
| Maintenance database | `postgres` |
| Username | `fledge_local` |
| Password | the local-only value in `.env.example` |

Alternatively, use your **existing PostgreSQL server** through pgAdmin: create separate development and test databases, then set their private connection strings in `DATABASE_URL` and `TEST_DATABASE_URL`. Skip `pnpm db:start` in that case. Do not point tests at a production/shared application database; do not paste real credentials into source, issues, or chat. URL-encode special password characters.

### Configuration

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | Private PostgreSQL connection string; optional for public-only startup. Readiness is 503 until configured, reachable, and migrated. |
| `TEST_DATABASE_URL` | Explicit isolated integration target. Never inferred from `DATABASE_URL`. |
| `PG_BIN` | Optional native PostgreSQL binary directory for the local helper. |
| `HOST`, `PORT` | Defaults `127.0.0.1`, `3000`. |
| `NODE_ENV`, `LOG_LEVEL` | Validated enums; defaults development/info. |
| `ALLOWED_ORIGINS` | Comma-separated exact HTTP(S) origins. Empty means no browser origins. No wildcard, implicit credentials, or selected cookie session transport. |
| `COINGECKO_PRO_API_KEY` | Private Pro/Analyst key. Only sent in an upstream header. No automatic demo/keyless fallback. |
| `SUPABASE_URL` | Exact HTTPS Supabase project origin, no trailing slash, path or credentials. Empty/unset denies private HTTP access. |
| `SUPABASE_JWT_AUDIENCE` | Expected token audience, default `authenticated`. Signature/issuer/audience/expiry/algorithm/session claims are verified. |

No configuration flag enables fixture trading or impersonation. Missing Supabase configuration **always denies protected HTTP requests**. Authentication and approved trading policies are independent gates: a valid signed-in token or working CoinGecko key does not approve numeric, freshness, source or unit policies. The explicitly labeled append-only local-defaults block is loaded as a fallback; pre-existing settings retain precedence. No helper prints private configuration. `scripts/append-local-env.cjs` was used once with permission to append non-secret settings without reading `.env`; do not run it repeatedly.

### Supabase Auth (authentication only; keep local PostgreSQL/pgAdmin)

1. Use your Supabase project's exact HTTPS origin for `SUPABASE_URL` in private `.env`. No Supabase service-role key, shared JWT secret, database migration to Supabase, or paid provisioning is needed by this API.
2. Use Supabase's asymmetric **ES256 or RS256 signing keys**. Legacy HS256 and anonymous/service-role tokens are deliberately rejected. Browser sign-in and refresh tokens are managed by the future Supabase client, not custom password routes in this API.
3. Send the user's access token as `Authorization: Bearer <access_token>`. `GET /api/v1/auth/me` verifies it, maps issuer/subject to one minimal internal account and stable learner-state row, and returns only internal account/selected-round IDs. Email, age, DOB, user metadata, and global learner/guardian roles are not stored/imported by this mapping.
4. No auth cookies/query tokens are accepted or set. There is no cookie-session/CSRF bypass. Keep tokens out of URLs/logs and use HTTPS outside local development. The frontend and browser token-storage/XSS review remain separate work.

JWT verification derives the JWKS URL from the configured project, never token-supplied `jku`/`x5u`/issuer URLs. It checks signatures, algorithms, issuer/audience, required expiry/issued-at and UUID subject/session claims, plus signed-in/non-anonymous credential class. Supabase's `role` is not Fledge guidance authority. JWKS requests have a 2-second timeout, 32-KiB body bound, 5-minute local cache, 30-second refresh cooldown and coalescing. JWT clock tolerance is 5 seconds. Supabase's edge can additionally cache keys; restart the API to clear its local cache during urgent key revocation. Offline verification does **not** promise immediate logout/session-ban revocation: an issued token can remain valid until expiry. No real Supabase-project login has been claimed as tested.

## Checks

```powershell
pnpm build
pnpm typecheck
pnpm lint
pnpm test
pnpm test:integration
pnpm market:probe
```

- `pnpm test`: deterministic accounting/contracts, mocked provider/cache/quota, Supabase signature/claim/JWKS verification with fictional keys, and Fastify HTTP tests. No external provider requests or database required.
- `pnpm test:integration`: **real PostgreSQL**, migrations/upgrades, transaction/race/rollback/lifecycle tests and signed-JWT HTTP tests. New auth tests override only JWKS HTTP transport, not identity verification. Creates a random `fledge_test_<uuid>` schema and a migration journal **inside it**; excludes `public` from its search path; drops only that invocation's schema. No truncation/reset of the normal/public schema. Without `TEST_DATABASE_URL`, exits 2 with **BLOCKED**, not success.
- `pnpm db:generate`: generate the next Drizzle migration after a schema change. Review SQL before applying; keep test namespaces isolated. The initial migration deliberately uses search-path-relative FK references, allowing the exact checked-in SQL to run in the isolated schema.
- `pnpm db:migrate`: apply checked-in SQL and insert missing candidate records as unvalidated/not trade-enabled. Safe to repeat. No account or fixture-price seeding in the normal database.

Test identity and market/numeric/freshness overrides exist only under `test/`. They are excluded from the API build and are not configurable production modes. The persisted slice is demonstrated through those tests, not a public demo-trading endpoint.

## HTTP surface

Default address: `http://127.0.0.1:3000`.

| Route | Behavior |
| --- | --- |
| `GET /health/live` | Process liveness only. |
| `GET /health/ready` | Checks Phase 2 schema dependencies; separately reports identity configuration, disabled fills, and provider configuration. Not an authenticated upstream-health or product-readiness claim. |
| `GET /api/v1/openapi.json` | Generated OpenAPI document. No UI/static frontend is installed. |
| `GET /api/v1/instruments` | All eight SRS candidates, precise IDs/mints/classifications, unvalidated capabilities, and attribution. |
| `GET /api/v1/instruments/:id/price` | Bounded, cached real provider observation when configured; otherwise honest 503. Not trade-enabled. |
| `GET /api/v1/instruments/:id/history` | Actual available source history, unfilled gaps, coverage, and unresolved compatibility. |
| `GET /api/v1/auth/me` | Verified Supabase bearer only; minimal persistent account mapping. |
| `POST /api/v1/rounds`, `GET /api/v1/rounds` | Owner-only creation/list. Create requires `Idempotency-Key` and approved numeric policy; list uses bounded `limit` and UUID `cursor`. |
| `GET /api/v1/rounds/:roundId` | Owner's round/state/rules/units/basis and frozen archive facts; available without live prices. |
| `GET /api/v1/rounds/:roundId/portfolio`, `.../history` | Explicit owner projections; history has bounded `limit` and opaque sequence `cursor`. |
| `POST /api/v1/rounds/:roundId/trade-previews` | Protected preview; no economic mutation. |
| `POST /api/v1/trade-previews/:previewId/confirm` | Protected accepted-term confirmation with `Idempotency-Key`. |
| `GET /api/v1/receipts/:receiptId` | Protected financial receipt; private reasons/notes excluded. |
| `POST /api/v1/rounds/:roundId/observe` | Explicitly persist an actual complete/incomplete observation; latch newly reached loss pause atomically. |
| `GET /api/v1/rounds/:roundId/observations` | Cursor-paginated actual saved observations, timestamps and reference facts. No invented history. |
| `PATCH /api/v1/rounds/:roundId/rules`, `GET .../rule-history` | Versioned prospective solo rules and actually recorded revisions only. |
| `POST /api/v1/rounds/:roundId/pause`, `.../resume` | Explicit manual pause/reviewed resume. An unchanged still-breached loss threshold cannot be cleared. |
| `POST /api/v1/rounds/:roundId/archive`, `.../reset` | Explicit confirmation; preserve old holdings/history without liquidation. Reset creates distinct chosen cash/baseline. |

Amounts/units/prices are **decimal strings**, timestamps are UTC ISO instants, requests include `contractVersion: "1"`, and schemas reject extra command fields. Buys require separate private reason content. Fill confirmation accepts only the confirmation body, not price/amount/owner overrides. New lifecycle mutations require `Idempotency-Key` plus integer `expectedStateVersion` from round detail; pause/resume/archive/reset also require `confirmed: true`. Rules/resume require a complete `rules` object; reset requires positive decimal-string `startingCash`. Mutations return immutable command receipts `{ contractVersion, commandId, operation, committedAt, result }`; **round creation now returns the round under `result.round`**, not the old Phase 1 flat response. A replay is its original committed result, not a promise of current state—refresh detail afterward. No private content appears in financial results.

GET portfolio for an archived round never reprices it or calls a live feed: current totals/returns are null and the frozen archive separately exposes actually available last-known observation coverage. Archived holdings are not marked as sold or worth zero. Rules history predating recorded revisions is not reconstructed. Explicitly disabling a loss threshold can permit resume with incomplete data, but buys still require complete valuation and eligible prices.

Errors have safe stable codes and a generated request ID. There is a 60 requests/minute/IP instance-wide bound and an additional 120 requests/minute/account bound with bounded storage. Requests are limited to 32 KiB; timeouts are bounded and forwarded proxies are not trusted. Configure a deliberate trusted-proxy strategy before deploying behind one.

## CoinGecko / Solana integration

Official endpoint documentation was consulted for:

- [`/simple/price`](https://docs.coingecko.com/reference/simple-price) and [`/coins/{id}/market_chart`](https://docs.coingecko.com/reference/coins-id-market-chart) for BTC, ETH, and an explicitly labeled native-SOL coin reference (not wrapped SOL).
- [`/onchain/simple/networks/solana/token_price/{mint}`](https://docs.coingecko.com/reference/onchain-simple-price) for the three xStocks, JUP, and RAY using the exact SRS mints. This is a **provider-routed token source**, not an invented fixed pool.
- [`/onchain/networks/solana/tokens/{mint}/ohlcv/day`](https://docs.coingecko.com/reference/token-ohlcv-token-address) for actual token history from the provider-selected most liquid pool. Empty intervals are explicitly not filled. Price/history pool/unit compatibility remains unverified.

All data responses carry CoinGecko attribution. Clients must render it wherever data is shown, following the [attribution guide](https://brand.coingecko.com/resources/attribution-guide). Tokenized equity exposure is not direct share ownership. Nothing here sends a Solana transaction or connects a wallet. No screenshots/UI/demo or organizer acceptance is claimed in this backend-only phase.

The provider boundary has two concurrent requests, a bounded queue, 5-second timeouts, a 512-KiB response bound, one bounded retry, and shared 429 cooldown handling. Its 32-entry LRU cache coalesces refreshes and retains the **original** retrieval/provider times. The 10-second cache scheduling interval is **not** an approved freshness policy. Numeric JSON lexemes are parsed losslessly into strings.

### Optional authenticated probe

```powershell
pnpm market:probe
# Only after privately configuring a real key, explicitly opt in:
pnpm market:probe --live
```

Without **both** `--live` and a key, all eight authenticated checks are **not checked**, with no requests. With them, the probe makes at most three sequential endpoint checks per candidate (identity/price/history), each subject to the bounded client retry. It reports passed/failed/not checked/needs manual verification, never prints keys or response bodies, and never enables trading. One returned price cannot validate corporate actions, future quotas, source update cadence, or API continuity.

An authenticated probe was performed December 6: all eight identity/price/requested-history checks passed; five Solana token-price responses lacked both provider-update and last-trade timestamps. See the [validation record](docs/MARKET_DATA_VALIDATION.md). Timestamp failures now affect aggregate status/exit code; successful coverage cannot hide them.

## Policies and next phase

All deterministic fixture policy values are centralized in [`packages/simulation-core/test/fixture-policy.ts`](packages/simulation-core/test/fixture-policy.ts). **They do not resolve OPEN-03/05.** There are no invented live defaults for freshness, precision, invitation expiry, approval lifetime, or corporate actions.

The secured Phase 2 slice is implemented; **full Phase 2 acceptance remains blocked** on actual Supabase-project configuration/validation, reviewed numeric/reconciliation policies and source/unit/corporate-action/freshness approval. No live numeric policy is supplied: creation/reset, rules/resume, observations and live-reference trading remain gated where they require it. Verified owners can still restore facts, read history, manually pause and archive without live prices. Guardian flows, migration, private sharing, recaps, and release/privacy review remain later phases. No real-user release until OPEN-06 is resolved.
