# Fledge — Backend Implementation Prompt

Use this prompt in a coding session opened at the Fledge workspace root. It authorizes backend implementation when submitted as an instruction; documenting this prompt does not itself mean implementation has started.

**Historical Phase 1 prompt:** the foundation and secured solo slice now exist. The separately approved December 6 authentication change supersedes this prompt's original managed-auth deferral: see [AUTHENTICATION.md](AUTHENTICATION.md), [PHASE2_STATUS.md](PHASE2_STATUS.md) and the current architecture. Do not reintroduce Supabase or remove the implemented password/cookie flow by replaying old Phase 1 instructions.

---

Start implementing the Fledge backend. **Build Phase 1 of `BACKEND_ARCHITECTURE.md`, not the entire MVP in one pass.** Do not stop after producing a plan: implement, test, and report the result.

## Read first

Read applicable `AGENTS.md` instructions, then:

1. `SRS.md` — authoritative product behavior, exclusions, open gates, and acceptance scenarios.
2. `BACKEND_ARCHITECTURE.md` — backend architecture, transaction protocol, privacy boundaries, and delivery phases.
3. `PROJECT_PROPOSAL.md` — earlier context only; the SRS supersedes conflicting details.

Inspect the existing workspace before scaffolding. Preserve all existing and unrelated work. You are authorized to create backend source, configuration, migrations, tests, and setup documentation required for this phase. Do not rewrite the product documents to make an implementation shortcut appear compliant. Do not initialize a Git repository, commit, deploy, provision paid services, or implement a frontend without a separate request. Do not delegate to subagents unless separately authorized.

## Stack and structure

Use:

- TypeScript with strict checking and a supported compatible Node.js LTS.
- NestJS with `@nestjs/platform-fastify`; use compatible Fastify integrations, not unverified Express middleware.
- PostgreSQL with Drizzle ORM and the `pg` driver.
- decimal.js for accounting; PostgreSQL `NUMERIC` and JSON decimal strings for stored/transmitted money and quantities.
- Zod for runtime boundary schemas, with a small Nest validation integration rather than another application framework.
- REST under `/api/v1` with OpenAPI documentation.
- Jest, Fastify injection for HTTP tests, and real PostgreSQL integration tests.
- pnpm workspaces unless the inspected project already establishes a different package manager.

Verify stable package/version compatibility rather than guessing current major versions or choosing a beta. Record the runtime/package-manager versions and commit-ready lockfile. Start with `apps/api`, `packages/simulation-core`, and `packages/contracts` as specified in the architecture. Do not add Nx, Turborepo, Redis, queues, microservices, websockets, or frontend dependencies merely for future use.

## Implement in this phase

### A. Runnable foundation

- Set up the workspace, build/typecheck/lint/test scripts, and runnable Nest/Fastify API.
- Validate configuration and provide a safe `.env.example`; ignore real environment files, build output, and local secret material.
- Add minimal liveness/readiness routes, request IDs, safe structured logging, bounded requests, safe errors, and explicit allowed-origin configuration.
- Add PostgreSQL connection lifecycle, Drizzle schema/migrations, and reproducible local database setup, such as a small Docker Compose service.
- Include a verified-identity interface and deny-by-default protection for private operations. The original Phase 1 deferred auth selection; the approved current implementation uses backend-owned passwords and PostgreSQL cookie sessions. Never add a production development-auth bypass.
- Inject test actors only through test bootstrap/provider overrides. Never trust an arbitrary actor/role header or caller-supplied owner ID as authentication.

### B. Shared simulation and contracts

Implement pure, browser-compatible calculations with injected clock/policy inputs and no Nest, network, database, or Node-only infrastructure dependencies:

- Positive starting cash, valid decimal buy/sell amounts, cash/holding sufficiency, and fractional-unit calculations.
- Weighted-average cost, proportional basis removal, realized/unrealized results, total value, and round return against starting cash.
- Starter rule evaluation: enabled asset allowlist, maximum buy amount, post-buy allocation including cash, and optional loss threshold.
- Distinct complete/incomplete valuation outcomes; missing prices are never zero or an invented loss.
- Buy-only rule/pause handling: otherwise valid sells remain possible.
- Versioned runtime schemas and response DTOs, with separate financial records and private buy reason/note content.

Use an explicitly named **test-only fixture numeric/freshness policy** to exercise calculations until OPEN-03/05 are agreed. Keep all fixture values in one documented place and test reconciliation, tiny fractional amounts, rounding boundaries, and complete position close-out. Do not describe fixture precision as an approved product policy or expose a live fill path using it. Unscaled `NUMERIC` can be used initially as described in the architecture, with finite-value checks and application input bounds; do not quietly lock in arbitrary SQL scales.

### C. Market-data boundary and validation probe

- Implement the candidate registry using the exact identities/classifications from SRS Section 4. Seed candidates as unvalidated and not trade-enabled.
- Implement a normalized snapshot contract and small CoinGecko adapters for the selected coin-reference/token-source patterns, verified against official API documentation.
- Preserve source/unit identity and provider timestamps separately from retrieval time. Do not invent a timestamp, pool identity, adjusted price, or source fallback.
- Provide bounded anonymous catalog/market endpoints for eventual guest practice. Missing credentials or data must produce honest unavailable/disabled results, not fake prices.
- Add a bounded in-process cache, deduplicated simultaneous refreshes, request timeout, and bounded quota-aware retry handling.
- Add an opt-in CLI probe for all eight candidates. Report identity, price/history coverage, timestamps, unit/source questions, and plan/access results as passed, failed, not checked, or needs manual verification.
- Read keys only from private environment configuration; use header authentication and redact secrets. Without credentials, report that authenticated validation was not run and continue with deterministic tests. Do not make live provider calls part of ordinary tests.

A price response alone does not close corporate-action/unit validation. Keep affected instruments disabled until the applicable SRS gates pass. Do not add an alternative asset or change the stock-focused scope without approval.

### D. Persisted solo-trading application slice

Implement the application services and only the schema needed to test:

1. A solo learner/round with selected starting cash and stable learner-state row.
2. Creation of an immutable trade preview using a labeled test snapshot and policy.
3. Confirmation at the accepted preview terms, with private reason choice required for buys.
4. Atomic original fill, cash-journal, position/cost-basis, preview-consumption, and durable result persistence.
5. Cash, holdings, trade-history, and portfolio-result queries using explicit response projections.
6. Safe retries, same-preview protection, and concurrent submissions.

Follow the architecture's common locking protocol: lock learner state first, then affected rounds in deterministic order, then dependent records consistently. Reload and recheck state inside the transaction. Every implemented operation changing relevant authority/state must follow that protocol.

Use database uniqueness/check constraints, not just application conditionals. Scope idempotency by verified actor and operation; bind the key to a canonical request digest. Return the committed result for the same key/request, reject a changed request using that key, and prevent the same preview from filling again under another key. Authorize receipt access before returning an existing result. Do not call CoinGecko or another external service while holding transaction locks.

Check preview validity again after lock waits. Never silently replace its accepted price. If round state changed and the fetched valuation no longer covers current holdings, return refresh-required rather than fetching externally under the lock.

A valid newly observed loss threshold must persist its latched pause even when the buy is blocked; do not roll it back by throwing out of the transaction. The blocked buy must not create a fill, change money/units, or consume permission. Missing/incomplete valuation must not trigger the latch. Sells with valid own-price/accounting can proceed when another holding's price is missing.

The slice can be exercised through service/integration tests and HTTP tests using a test-only identity override. Production private routes must deny access until real identity verification is configured. Live fills must stay disabled until approved policies and source validation exist. Do not add fake guardian approvals, a public fixture-trading mode, or placeholder routes returning success for unimplemented behavior.

## Explicitly defer

- In the original Phase 1, authentication selection was deferred. That decision is now resolved separately by the backend-owned password/cookie implementation; retain its identity integration boundary and security tests.
- Guardian pairing, invitations, approvals, guided round lifecycle, and their full database model until Phase 3. Shared rule calculations and future-safe authority boundaries belong in this phase; fake working guidance does not.
- The proposed 72-hour invitation expiry, 24-hour exception expiry, and approval invalidation on rule revision remain OPEN-04 proposals, not approved defaults.
- Guest import implementation, browser-local storage, recaps/reflection/sharing endpoints, and the remaining MVP workflows until their documented phases.
- Real-user deployment/research until OPEN-06 is resolved. Use fictional test profiles.
- All real funds, wallets, blockchain transactions, USDC balances, borrowing, fees/slippage, top-ups, automatic execution, scheduled recap/product email and push, and other SRS exclusions. Separately approved transactional password-recovery email is not a recap/notification feature.

Deferring these is delivery sequencing, not removing them from the MVP. Do not scaffold dozens of empty services/controllers or claim full backend completion.

## Required tests

Use the SRS acceptance scenarios as fixtures, including:

1. **AC-03:** $100 start, $10 buy at $5 produces 2 units and $90 cash; repeated confirmation is not another fill.
2. **AC-04:** insufficient cash/units rejects without economic mutation.
3. **AC-05:** two buys and a partial sale produce the specified weighted-average basis, realized/unrealized result, and $102 total.
4. **AC-06:** a $20 position in a $100 portfolio is 20%; another $10 crosses a 25% cap. Equality at a limit is allowed.
5. **AC-07:** price drift/allowlist removal does not force liquidation or block eligible sells.
6. **AC-08:** missing holding prices produce incomplete valuation, block affected buys, and do not manufacture a loss pause. A valid sell of a different priced holding can still proceed.
7. **AC-09:** stale/expired/invalidated previews cannot silently reprice or fill.
8. **AC-14:** the exact loss threshold latches the pause; recovery alone does not resume buys. Test that a blocked buy commits a newly triggered pause without economic changes.
9. **AC-23, Phase 1 subset:** concurrent confirmations cannot overspend; same-key retries, conflicting-key reuse, and the same preview with another key cannot duplicate a fill. A forced mid-write failure rolls back the fill/journal/projections together.
10. Provider timeout/429/invalid response tests, bounded cache/coalescing tests, decimal contract validation, unauthenticated access denial, unrelated owner denial, and absence of private fields in public/financial response shapes.

Use real PostgreSQL for locking, rollback, migration, and concurrency tests. Use an explicitly configured isolated test database/schema; never clean up the user's normal/public schema or another application's data. SQLite or mocked transactions are not equivalent evidence. If PostgreSQL or Docker is unavailable, still complete runnable code and unit/HTTP tests where possible, and report integration tests as blocked—not passed. Do not add tests that merely assert mocks were called while claiming database integrity.

## Working and completion requirements

- Start with a short implementation plan, then make the actual changes in sensible increments.
- Follow the installed versions' official APIs. Prefer small explicit application services over unnecessary abstractions.
- Preserve the existing requirements/architecture documents and unrelated files. Record newly discovered decisions and limitations in implementation/setup documentation rather than silently amending agreed scope.
- Add setup instructions covering versions, installation, environment variables, database start/migration, development server, build/typecheck/lint/tests, and optional provider probing. Commands should be usable on Windows as well as other supported development environments.
- Document which policies are fixtures, why live fills are disabled, and what Phase 2 needs before enabling them.
- Run the checks that are available and report exact outcomes. Do not fake live provider coverage, authenticated behavior, passing tests, or production readiness.
- If a genuine unresolved product choice blocks a live capability, explain that blocker and continue with the isolated testable work. Ask only the question needed to resolve it; do not invent a permanent policy.

Finish by reporting:

1. What was actually implemented and the main file paths.
2. Exact local setup/start/test commands.
3. Tests/checks passed, failed, not run, or blocked.
4. Live CoinGecko validation actually performed, or explicitly not performed.
5. Remaining decisions and the next implementation phase.

**The goal is a runnable, maintainable backend foundation with a correctly persisted and tested solo-trading core—not a pretend-complete MVP.**
