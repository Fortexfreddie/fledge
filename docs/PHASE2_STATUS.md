# Phase 2 secured solo slice — implementation status

Updated December 6, 2026 after the approved Supabase-to-NestJS authentication replacement. **Not full Phase 2/live-data or production release acceptance.** Native PostgreSQL/pgAdmin remain in use; no Docker, frontend, deployment or paid service provisioning was added.

## Implemented

- **Backend authentication:** `apps/api/src/modules/auth/`, `platform/identity.ts`, `account.controller.ts`. Sign-up/sign-in/sign-out, minimal account restoration, Argon2id passwords, PostgreSQL-backed random-token cookie sessions, absolute expiry and immediate revocation on subsequent checks. No Supabase/JWT/JWKS dependency or frontend token management. Public auth paths also have `/api/v1/auth/*` aliases.
- **Browser/security boundary:** HttpOnly cookies, production Secure/host-only cookie scope, SameSite=Lax, exact-origin credentialed CORS, mandatory Origin + JSON for mutations, cross-site/form rejection, duplicate-cookie denial, bounded password memory and shared PostgreSQL IP/email auth-attempt limits. Existing owner authorization/privacy projections remain unchanged.
- **Recovery:** generic forgot-password responses, bounded asynchronous TLS SMTP delivery, fixed frontend URL with a fragment token, hash-only reset storage, replacement/expiry/single-use links, atomic password replacement and all-session revocation. Concurrent reset consumption and stale-password sign-in races are tested. SMTP settings remain blank until configured; real delivery/frontend reset UI are not claimed.
- **Migration:** `0002_local_auth.sql` adds credentials, sessions, reset hashes and auth counters; legacy external identity columns become nullable without deleting records or changing ownership/history. Old external accounts are not silently linked to new emails. Schema readiness requires auth and lifecycle tables. Exact migrations run in isolated test schemas with no cross-public-schema foreign keys.
- **Solo lifecycle:** idempotent creation, bounded round/detail/history reads, prospective rule revisions, explicit pause/reviewed resume, complete/incomplete valuation observations, archive/reset, optimistic state versions and immutable idempotency receipts.
- **Preserved archives/accounting:** no liquidation, repricing, merged/top-up balances or invented older observations; reset creates a distinct chosen-cash round. Shared learner-first/round/preview/position locking and existing rollback/race/reconciliation tests remain active.
- **Private environment:** `.env.example` documents auth/session/mail settings. The explicit idempotent `scripts/update-auth-env.cjs` helper removed obsolete Supabase settings and added missing auth defaults in private `.env`, preserving unrelated lines/API-key values without opening or printing them in tool output. Existing auth overrides and earlier settings retain precedence. `.env` remains Git-ignored.
- **Market evidence preserved:** the earlier bounded authenticated CoinGecko probe is recorded in [MARKET_DATA_VALIDATION.md](MARKET_DATA_VALIDATION.md). No new provider call, key inspection or live-policy approval was made during the auth migration.

## Important behavior

The frontend uses ordinary JSON requests with `credentials: 'include'`, not an SDK, bearer token or localStorage credential. Use matching localhost/127.0.0.1 hostnames locally and a same-site HTTPS deployment in production. Missing/disallowed Origin denies mutations, including login/logout. Sign-out expects JSON `{}`. Recovery configuration requires `SMTP_URL`, `SMTP_FROM` and `AUTH_RESET_URL` together; without them recovery returns a safe 503, while sign-up/sign-in remain available with migrated PostgreSQL. See [AUTHENTICATION.md](AUTHENTICATION.md) for contracts, security semantics and limitations.

Authentication does not approve market, numeric, freshness or corporate-action policies. Live-reference fills remain disabled. Authorized owners can restore saved facts, read history, manually pause/archive without a feed. An unchanged breached threshold cannot resume; price recovery alone never resumes. A complete observation can latch a loss pause without changing money/units; missing data cannot create or clear one.

## Checks for the authentication replacement

| Check | Result |
| --- | --- |
| `pnpm test` | **107 passed**, 5 suites; actual Argon2id, fictional credentials, mocked mail/provider transport |
| `pnpm test:integration` | **69 passed**, 4 suites; real project-local PostgreSQL 18.1, random isolated schemas only |
| `pnpm typecheck` | Passed, including tests/scripts |
| `pnpm lint` | Passed |
| `pnpm build` | Passed through `typecheck`'s `tsc -b` |
| `pnpm install --frozen-lockfile` | Passed; lockfile and supply-chain checks passed |
| Native database startup | Passed; project-local cluster only, default/installed cluster untouched |
| `pnpm db:migrate` | Passed against the explicit project-local development database; existing records preserved |
| Compiled API TCP smoke | Passed: health/readiness/catalog/OpenAPI 200, private reads 401, Origin-less auth mutation 403; server closed cleanly |
| Environment cleanup | Completed without printing private values; fixture tests prove unrelated-line preservation and idempotence |
| Real SMTP / frontend browser deployment | **Not run**; mail not configured and frontend is not implemented |
| New live CoinGecko probe | **Not run**; no new live opt-in or key inspection |

PostgreSQL tests exercise the actual guards, cookie parsing, password hashing, session lookups, shared attempt counters and migrations. Only email delivery, simulation runtime/time and older explicitly labeled trading-only identity fixtures are overridden in tests. No real user account or email is used. Test cleanup removes only its own randomly generated schema and temporary migration files, never normal/public application data. The Node VM-module warning is expected.

## Remaining blockers

1. **Authentication release readiness:** SMTP delivery and browser/TLS/proxy configuration need real validation. Email verification, compromised-password/abuse policy, retention/deletion/expired-row housekeeping, recovery delivery reliability, security review and OPEN-06 remain release work. If legacy external-auth users exist, a reviewed proof-of-ownership migration is required; automatic email/account linking is deliberately absent.
2. **Live-data acceptance:** earlier selected endpoint coverage passed, but five Solana mint-price responses lacked provider/last-trade time. Cadence/freshness, source/unit compatibility and xStock corporate actions remain OPEN-01/02/03.
3. **Numeric/runtime policy:** OPEN-05 remains unresolved, including sub-cent dust/close treatment. Creating/resetting rounds and observations/rules/resume/trades that need an approved policy remain gated. Real-reference execution wiring still needs implementation/validation after approval, not an environment toggle.
4. **Later phases:** guardian pairing/permissions/exceptions (OPEN-04), guest migration, private sharing/recaps/reflections, frontend/device storage/accessibility, privacy/launch (OPEN-06), usability (OPEN-07), API continuity (OPEN-08). No full MVP or real-user deployment acceptance.

## Commands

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
```

Never overwrite an existing `.env`. The targeted auth cleanup was already run; new clones should copy `.env.example` only when `.env` does not exist. pgAdmin's project connection remains `127.0.0.1:55432`, maintenance DB `postgres`, role `fledge_local`; the intentionally public local-only credentials from the example must never be used for deployment. See [README](../README.md) for setup and [authentication](AUTHENTICATION.md) for API/recovery configuration.
