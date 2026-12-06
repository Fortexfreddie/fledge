# Phase 2 secured solo slice — implementation status

Scope: secured solo work from `BACKEND_ARCHITECTURE.md` Phase 2. **Not full Phase 2/live-data acceptance.** Existing product requirements, architecture, prompt and proposal contents were not rewritten or moved by this implementation. Native PostgreSQL/pgAdmin remain in use; no Docker, frontend, paid provisioning or Git initialization.

## Implemented

- **Supabase bearer authentication:** `apps/api/src/platform/supabase-jwt.ts`, `identity.ts`, `accounts.service.ts`, `account.controller.ts`, `actor-limiter.ts`. jose 6.3.0 verifies ES256/RS256 signatures, fixed-project JWKS, issuer/audience, expiry/issued-at, signed-in credential class and UUID subject/session. Caller IDs/roles/metadata, service-role/anonymous tokens, cookies/query credentials, HS256/none, and unverified decoded claims grant no access. JWKS transport/cache behavior is bounded; errors disclose no token, SQL or credential.
- **Persistent minimal mapping:** unique issuer/subject to opaque internal account, atomically provisioned stable learner lock row. Concurrent first sign-ins do not duplicate accounts. No age/email/profile metadata copying. `GET /api/v1/auth/me` restores the selected-round state.
- **Solo lifecycle:** `apps/api/src/modules/rounds/` — idempotent creation, bounded round/detail/history reads, prospective rule revisions, explicit pause/reviewed resume, actual complete/incomplete valuation observations, archive and reset. Expected state versions prevent stale controls. `Idempotency-Key` binds each committed lifecycle result to actor/operation/canonical payload; retries return immutable command receipts rather than execute again.
- **Preserved archives:** reset archives before inserting a new round with chosen starting USD and its own baseline. Cash/units/basis/original fills are not sold, repriced, merged or topped up. Frozen archives contain only actually available historical observation coverage; missing coverage stays missing. Archived portfolio reads use no live policy/feed and manufacture no current totals/returns.
- **Database:** `apps/api/drizzle/0001_solo_lifecycle.sql`, `platform/schema.ts` — three additional tables (`rule_revisions`, `valuation_observations`, `round_commands`), pause reason/archive snapshot, and one-active-round-per-owner constraint. Existing Phase 1 loss latches are backfilled as loss pauses, never cleared. Missing older rule/valuation history is not invented. Schema readiness checks Phase 2 dependencies.
- **Locking:** `modules/rounds/locking.ts` and `new-round.ts` are shared with trading. Stable learner first, then existing round, preview where applicable, instrument-ordered positions; external data fetches precede transactions. Observations/rules/resume recheck state after fetching and waiting for locks. A changed holding set cannot silently reuse an old valuation set.
- **Configuration/privacy:** `.env.example` documents project URL/audience without secrets. With explicit permission, `scripts/append-local-env.cjs` appended non-secret local settings without reading `.env`; no credential line was inspected, printed or replaced. The labeled defaults block cannot override earlier user settings (`scripts/env.cjs`, tested with fictional strings). Supabase project origin was left blank in the appended block, rather than guessed. The backend needs no Supabase service-role key or shared JWT secret.
- **Authenticated CoinGecko evidence:** performed once using the configured key internally, without key inspection/output. All eight identity/price/requested-history checks passed; five Solana token timestamp checks failed. See [market validation](MARKET_DATA_VALIDATION.md). Aggregate timestamp/exit reporting was corrected; source/unit/freshness/numeric approvals were not fabricated.

## Important behavior

Manual pause/archive and financial/history reads need no market availability. Operations requiring unapproved numeric/freshness/source policies still fail closed; a real bearer or CoinGecko key is not policy approval. An unchanged breached loss threshold cannot be resumed. Recovery alone never resumes. Explicit threshold removal can permit resume with incomplete data, but buys still need complete valuation and eligible prices. A complete observation can latch a loss pause without a trade or money/unit changes. Missing data cannot newly latch or clear a pause.

This backend accepts bearer tokens, not passwords/refresh tokens; Supabase client sign-in/UI remains frontend work. JWKS is locally cached five minutes and can also be cached by Supabase's edge. Restarting the API clears its local cache. Offline signature verification does not claim instant logout/session-ban revocation: issued access tokens can remain valid until expiry. Browser token-storage/XSS, launch/privacy review and stricter revocation requirements remain release work.

## Checks

Tests use fictional signed tokens/public keys. New auth HTTP integration tests run the real verifier/guard/account mapping against real PostgreSQL; only JWKS HTTP transport and simulation runtime are overridden. No real user credentials or uncontrolled provider calls are part of ordinary tests. PostgreSQL tests create/drop only random per-run schemas and their own temporary migration metadata; no normal/public schema is cleaned up.

| Check | Latest completed result |
| --- | --- |
| `pnpm test` | **119 passed**, 5 suites, no live provider calls |
| `pnpm test:integration` | **55 passed**, 4 suites, real native PostgreSQL 18.1 |
| `pnpm lint` | Passed |
| `pnpm typecheck` | Passed, including tests/scripts and the upgrade fixture |
| `pnpm build` | Passed |
| `pnpm install --frozen-lockfile` | Passed; lockfile up to date and supply-chain checks passed |
| `pnpm db:migrate` | Passed on the project-local development database |
| Native database startup | Passed; no Docker, existing/default cluster untouched |
| Compiled API TCP smoke | Passed: liveness/readiness/catalog/OpenAPI 200; unauthenticated account/round routes 401; all eight instruments disabled; server closed cleanly |
| Authenticated CoinGecko probe | Performed; selected endpoint coverage passed, five price timestamp checks failed, remaining gates need review |

The 55 PostgreSQL tests include actual Phase 1-to-2 upgrade preservation, concurrent account provisioning, signed-JWT HTTP/owner isolation/restoration, lifecycle idempotency, observe-versus-holding changes, confirm-versus-reset/rules races, reset rollback after a forced opening-journal failure, unchanged-breached-threshold rejection, incomplete data and persistent pauses, frozen archives and independent new-round returns. Unit tests include wrong signature/issuer/audience/expiry/session/role, algorithm and JWKS URL abuse, bounded/coalesced key fetching, safe errors, config/default precedence and all prior accounting/provider/privacy tests. A header-array test typing issue was fixed; Node's experimental VM-module warning is expected, not a test failure.

## Remaining blockers

1. **Supabase project/actual login:** configure the exact project origin in `SUPABASE_URL`, asymmetric signing keys and expected audience. No real-project JWT/JWKS handshake has been validated and no service was provisioned. Missing/blank configuration denies production private access.
2. **Live data acceptance:** selected authenticated coverage passed, but five mint-price responses lacked provider/last-trade time. Cadence/freshness needs validation/approval, without substituting retrieval time. Source/unit compatibility and xStock corporate actions remain OPEN-01/02/03.
3. **Numeric policy and live runtime integration:** OPEN-05 remains unresolved, including sub-cent dust and close treatment. `TradingRuntime` has no approved live policy; fixture values stay test-only. Creating/resetting rounds and observations/rules/resume/trades that require it remain gated in production even after authentication is configured. Real-reference execution wiring is still deliberately absent behind that gate: completing Phase 2 requires approved policies plus follow-up implementation/validation, not just adding environment variables.
4. **Later phases:** guardian pairing/permissions/exceptions and OPEN-04; guest migration, private learning/sharing/recaps/reflections; frontend/local storage/accessibility; privacy/retention/deletion/launch review (OPEN-06), usability/need (OPEN-07), API continuity (OPEN-08). No full MVP or real-user deployment acceptance.

## Commands

Do not overwrite an existing private `.env`. Use the native cluster or separate PostgreSQL development/test databases:

```powershell
pnpm install --frozen-lockfile
pnpm db:start
pnpm build
pnpm db:migrate
pnpm dev
```

```powershell
pnpm typecheck
pnpm lint
pnpm test
pnpm test:integration
# Optional, quota-consuming authenticated validation; never prints the key:
pnpm market:probe --live
```

pgAdmin's project connection remains `127.0.0.1:55432`, maintenance DB `postgres`, local role `fledge_local`; local-only credentials from `.env.example` apply only to the helper-created cluster. Existing user settings retain precedence. See [README](../README.md) for full setup, auth semantics, routes and limits.
