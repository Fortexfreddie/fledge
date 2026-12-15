# Fledge — Backend Architecture

**Version:** 0.2

**Date:** December 6, 2026

**Status:** Implementation baseline from the backend planning discussion; product-policy proposals and data-validation gates remain open  
**Companion:** [Backend implementation prompt](BACKEND_IMPLEMENTATION_PROMPT.md)

## 1. Purpose, authority, and decision status

This document describes how to build Fledge's backend. It does not claim that code exists, providers have been configured, or the candidate catalog has passed validation.

Document precedence:

1. [SRS.md](SRS.md) governs product behavior, permissions, exclusions, and acceptance.
2. This document supplies the backend implementation baseline without overriding the SRS.
3. [PROJECT_PROPOSAL.md](PROJECT_PROPOSAL.md) supplies earlier context; the SRS supersedes its guardian-first onboarding and other explicitly refined requirements.

The user's stated framework preference is **NestJS + Fastify + TypeScript**. PostgreSQL, Drizzle, decimal.js, REST, and the workspace structure below are the architecture baseline. The separately approved December 6 auth decision is **backend-owned email/password authentication with PostgreSQL-backed HttpOnly cookie sessions**, replacing the earlier Supabase integration. See [authentication](AUTHENTICATION.md) for contracts, defaults, migration and security limitations. Hosting and open product-policy values remain unselected.

The first coding phase may build and test policy-driven components using explicitly labeled fixtures. It must not turn fixture parameters into approved live-trading behavior. All trades remain simulated; there are no wallets, real funds, blockchain transactions, fees, slippage, leverage, shorting, or mid-round top-ups.

## 2. Stack and guiding principles

| Concern | Baseline | Rationale / boundary |
| --- | --- | --- |
| Language | TypeScript with strict checking | One language for the API, contracts, and reusable simulation logic |
| Runtime | Supported Node.js LTS compatible with selected dependencies | Resolve compatible stable versions at scaffold time; record them in the lockfile and runtime configuration |
| HTTP application | NestJS with `@nestjs/platform-fastify` | Familiar framework, explicit modules, Fastify-compatible integrations |
| Persistence | PostgreSQL | Transactions, constraints, relational ownership, and explicit concurrency control |
| Database access | Drizzle ORM with the `pg` driver | Explicit queries, generated/reviewed SQL migrations, and transaction control |
| Decimal calculations | decimal.js | Centralized precision and rounding; never financial calculations using JavaScript floating-point arithmetic |
| Database decimals | PostgreSQL `NUMERIC`, returned as strings | Preserve decimal values; exact scales remain OPEN-05 |
| HTTP contracts | REST under `/api/v1`, documented with OpenAPI | Explicit request/response shapes and stable error codes |
| Validation | Runtime schemas at boundaries; shared schemas where useful | TypeScript types alone are not validation; Zod is the baseline schema library |
| Authentication | NestJS email/password auth behind the identity boundary | Argon2id; PostgreSQL session/reset hashes; HttpOnly cookies; JSON + exact-origin CSRF checks; transactional recovery email |
| Cache | Bounded in-process market-data cache for one API instance | Add Redis only when shared quotas/cache or multiple replicas require it |
| Tests | Jest, Fastify injection for HTTP tests, real PostgreSQL integration tests | Test business logic separately from routes and database behavior |
| Workspace | pnpm workspaces | No Nx/Turborepo requirement for the initial project |

Choose stable, mutually compatible package versions; do not adopt prereleases merely because a documentation page advertises them. Use Fastify-compatible plugins, not unverified Express middleware. Fastify is a familiarity and integration choice, not a promise of maximum throughput.

**Principles:** a modular monolith; server authority for signed-in state; explicit privacy projections; immutable original fill facts; short database transactions; no fabricated market data; no microservices, event bus, full event sourcing, or distributed balance cache.

## 3. System boundaries and workspace

```text
Future web client
  +-- Guest: device-local rounds/history + shared simulation package
  |          |
  |          +-- Anonymous, bounded market-data endpoints
  |
  +-- Signed-in: authenticated REST commands and queries
                         |
                  NestJS + Fastify
                    |          |
               PostgreSQL     Market-data module
                               +-- Bounded shared-for-this-process cache
                               +-- CoinGecko adapters

The browser and API share pure calculations, not trust or database access.
```

Proposed initial layout:

```text
apps/
  api/
    src/
      main.ts
      app.module.ts
      platform/           # config, database, HTTP errors, logging, identity boundary
      modules/            # only implemented feature modules, not empty placeholders
    drizzle/              # schema migrations
    test/                 # HTTP and PostgreSQL integration tests
    scripts/              # bounded market-data validation probe
packages/
  simulation-core/        # pure calculations and rule evaluation; browser-compatible
  contracts/             # runtime schemas and public DTO types; no persistence models
```

Do not create a frontend in the backend-start phase. Browser storage/IndexedDB integration belongs to later frontend work; preserve its architectural boundary now. The shared packages must not import NestJS, `pg`, database clients, secrets, or Node-only infrastructure. Inject time and policy inputs rather than reading global state inside calculations.

### Authority by persistence mode

- **Guest:** local state is authoritative only for that device's practice experience. Guest practice must not require an account or a server-owned round. Public market-data endpoints keep provider credentials off the browser.
- **Signed-in:** PostgreSQL and server-side authorization are authoritative. Never accept client-computed cash, cost basis, permissions, or fill success as trusted commands.
- **Migration:** guest history is untrusted import data. Validate its structure and reconciliation, preserve its original facts, and retain guest-origin provenance. Do not claim the server witnessed it or retrospectively replay it at live prices.
- Shared calculation code improves consistency; it does not make browser-controlled state tamper-proof.

## 4. Module responsibilities

**7D implementation:** [guided practice](FAMILY_API.md) uses `0007_guided_practice.sql`. Existing links retain historical access. New proposals use `family_invitations.proposal`; a consent digest pins the proposal, recipient, selected round, versions and financial state. `rounds.guided_link_id` identifies guided ownership scope; `guided_agreements` records the immutable revision, consent, initiating invitation, learner, round and corresponding rule version. An upgrade binds a new proposal to the existing link without changing its historical exercise. The learner remains the financial owner.

`GuidanceService` refreshes a selected learner only, projects financial receipts without learning joins, and handles decisions and version-checked controls. Signed-in buys still go through `TradingService`. Fetch provider data before locks. All economic and authority writers serialize on the learner state before round and dependent records. A guided fill rechecks membership and exact rules, validates the approved spend and breaches through the same engine, and writes a unique `fills.approval_id` with the `guided_requests` transition to used, journal, position, cash, private content, preview and durable idempotency result in one transaction. A rejection can latch a pause without spending. Unlink retains learner history and revokes guardian access. See `apps/api/test/guidance.integration.spec.ts`.

**7C implementation:** `learning/content.ts` publishes a metadata-only catalog and versioned course projections; account attempts and command receipts use the existing PostgreSQL JSON snapshots and unique `(account_id, question_id)` award boundary. `learning/market-missions.ts` calls Replay’s shared evaluation function for versioned teaching examples and issues short-lived daily tickets over `LabService` histories. No extra schema, trade capability or family authorization. See [learning API](LEARNING_API.md) and [market missions](MARKET_MISSIONS.md).

**7E/7F implementation:** `simulation-core/portfolio-activities.ts` and `study.ts` generate cash, fractional-unit, basis, sale, realized/unrealized, allocation, diversification, rule, saved-movement and hypothetical activities with decimal arithmetic. `learning/portfolio-study.ts` reads only the active owner round, bounded receipts and observations, reconciles complete valuations through the existing engine, and separates private reasons into the learner recap. `learning/chart-study.ts` issues bounded in-memory tickets over the exact validated history response; grading accepts task selections, never caller prices, and makes no second provider request. Both learning surfaces award zero XP and do not alter trading policy. See [the 7E/7F handoff](LEARNING_7EF_STATUS.md).

| Module | Owns | Important boundary |
| --- | --- | --- |
| Identity and access | Email/password credentials, sessions, account recovery, actor context, authorization policies | An authenticated session does not replace current ownership/pairing checks |
| Rounds | Starting cash, selected active round, archive/reset transitions | A new round is never a top-up or an investment return |
| Market data | Instrument registry, source adapters, snapshots, history, validation status | No provider calls from controllers or the pure simulation package |
| Trading | Previews, confirmations, original fills, cash journal, positions, accounting | All economic changes and approval consumption commit together |
| Guidance | Invitations, pairing, versioned rules, scoped exceptions, pause/resume, unlinking | Guardians cannot execute learner trades; mutations use the shared locking protocol |
| Learning | Private reasons/notes/reflections, explicit sharing, recap queries and observations | Guardian-visible financial data must not accidentally include private learning content |
| Migration | Import validation, deduplication, separate imported rounds, continuation selection | No account overwrite, authority import, or guided-control bypass |

Controllers validate and serialize HTTP. Application services coordinate permissions, time, repositories, and transactions. The simulation package computes proposed results without persistence or network side effects. Keep these layers straightforward; do not introduce a generic repository/framework abstraction for every table.

## 5. Logical persistence model

This is a target record model, not an instruction to create every table in Phase 1.

| Records | Required information / constraints |
| --- | --- |
| Accounts and credentials | Opaque internal ID; unique normalized email and Argon2id hash; no age/DOB collection; legacy identity columns preserved, not used for login |
| Sessions, password resets and auth limits | Hashes of random session/reset tokens, absolute expiry, single-use resets, database-backed atomic attempt counters; no raw credentials in storage/logs |
| Learner state | Stable row per learner to coordinate changes; selected round; relationship/state version |
| Practice rounds | Owner, starting cash, cash projection, status, dates, state version, policy version, separate pause state |
| Instruments and source definitions | Verified identity, classification, mint/network where applicable, source/unit basis, validation/trade eligibility |
| Reference snapshots | Immutable source price/time/provenance, retrieval time, unit basis/version, validation and freshness inputs |
| Trade previews | Owner/round, immutable accepted terms, snapshots, round/rule versions, expiry, policy version, lifecycle |
| Completed fills | Unique preview reference; original action/amount/units/price/times; cost-basis effect; optional consumed exception; provenance |
| Cash journal | Round opening event and fill-related cash movements; linked cause; no arbitrary top-up operation |
| Positions | Unique round/instrument/unit-basis position; held units, remaining cost basis, realized result projection |
| Rule revisions | Round-scoped versioned controls and change authority; no rewriting prior fills |
| Invitations and guardian links | Hashed invitation token, proposed permissions/rules, lifecycle/expiry; at most one active primary guardian per learner |
| Exception requests and permissions | Learner, round, instrument, maximum spend, identified breaches, decision/lifecycle/expiry, consumption reference |
| Private learning content and shares | Learner-owned content, target trade/round, explicit content/recipient-scoped sharing |
| Valuation observations | Actually observed values, coverage/completeness, source snapshots, time; no invented portfolio history |
| Migration batches and item mappings | Owner, stable batch/item identity, payload digest, import status, destination IDs |
| Idempotency records | Actor, operation, key, canonical request digest, committed result reference |
| In-app status/audit events | Permitted lifecycle updates for the relevant participants; no private content in general event payloads |

### Database protections

- Foreign keys and uniqueness constraints enforce relationships, one position per identity, one fill per preview, and at most one consumption of an exception.
- Use a unique active-guardian constraint scoped to learner, not a small cap on the guardian's number of learners.
- Constrain cash and held units to finite, non-negative values; constrain starting cash and fill inputs appropriately. Explicitly reject numeric `NaN`/infinities as well as invalid text.
- Monetary values and quantities cross JSON boundaries as decimal strings. Do not configure `pg`/Drizzle to parse them into JavaScript `number`.
- Use UTC timestamps with time zone for persisted instants. Provider market time, retrieval time, accepted-preview time, and fill time are different facts.
- Original fills are immutable through ordinary application operations. Trace validated corporate-action adjustments separately. Immutability is not a promise to retain personal data forever or ignore lawful deletion.
- Journal entries and current projections update together. Provide reconciliation tests; do not turn this into full event sourcing or a real-money banking ledger.
- Add indexes for actual access paths: owner/round selection, round history pagination, guardian links, request status, and idempotency lookups.

## 6. Numeric and accounting policy

**OPEN-05 remains unresolved.** The proposed USD input precision is two decimal places. Unit precision, price precision, intermediate calculation precision, rounding modes, minimum representable trades, cash settlement, and dust handling still require an explicit approved policy.

Architecture rules:

1. Centralize arithmetic in a versioned numeric-policy implementation using decimal.js; no `parseFloat`, `Number`, or JavaScript arithmetic for accounting decisions.
2. Parse and validate decimal strings, reject non-finite/oversized inputs, and bound computation/payload size before expensive operations.
3. Define how accepted USD spend, recorded units, and accepted price reconcile. Independently rounding all three is not a reconciliation policy.
4. Keep accounting precision separate from display rounding. Display rounding must not create spendable cash or phantom units.
5. Use weighted-average cost. A partial sale removes the proportional remaining basis; an explicitly supported full close must remove the exact remaining units/basis without accumulating dust.
6. Cash is virtual USD, never a USDC position. Buying moves value between cash and holdings; spending is not a loss.
7. Preserve policy/unit versions with historical facts. Import must not silently round old fills to a newer policy.

During the fixture-only first phase, unscaled `NUMERIC` columns can avoid silently committing to an arbitrary SQL scale. This is not permission for unbounded public inputs: application validation and finite-value checks still apply. Before live fills, approve supported scales/bounds and any corresponding database migration. Do not let PostgreSQL column-scale coercion introduce undocumented rounding.

Calculation tests must cover the SRS examples, tiny BTC-sized quantities, repeated partial sells, exact boundaries, and a complete position close. A fixture policy is explicitly test-only and does not close OPEN-05.

## 7. Market-data architecture and policies

### Instrument registry

The authoritative candidate identities are in SRS Section 4. Do not re-identify assets by ticker or invent a Solana mint for BTC, ETH, or native SOL. Seed candidates as **unvalidated / not trade-enabled**, not as proven live instruments. Catalog inclusion, price availability, history availability, unit validation, and fill eligibility are distinct capabilities.

Use separate adapters for the chosen coin-reference and Solana-token sources. A normalized snapshot should include:

```text
snapshotId, instrumentId, sourceId, sourceKind
network / mint / pool identity where actually known
unitBasis, unitBasisVersion, currency = USD, decimalPrice
providerUpdatedAt?, lastTradeAt?, retrievedAt
validationStatus, freshnessStatus, policyVersion
```

Never fabricate a pool ID or provider timestamp. If a token endpoint dynamically routes pricing, identify it as a provider-routed token source; do not claim a fixed pool. Price and history sources must be checked for compatible instrument/unit basis before combining them in the product.

### Freshness and failure behavior

- Set per-source eligibility only after testing endpoint update behavior and timestamp meanings under OPEN-01/03. A recent retrieval is not evidence of a recent trade.
- Distinguish preview expiry, cache refresh scheduling, and underlying source freshness. They are not one TTL.
- If a source lacks a timestamp, require an explicitly validated source-specific policy or block fills; do not substitute retrieval time into a market-time field.
- Reject missing, zero, negative, non-finite, stale, or inconsistent prices for fills. No invented values and no undisclosed fallback feed.
- Incomplete holding data produces an incomplete/last-known valuation, not a complete current total. Block buys requiring unavailable allocation/loss checks.
- A sell can proceed with its own eligible price and valid units/accounting even if another holding lacks a usable price. Buy-only rules and a loss pause do not block that sell.
- Missing data cannot newly trigger a loss pause or clear an existing one.
- Unresolved corporate actions/unit adjustments block affected fills and flag unreliable valuation/performance. Do not silently drop an agreed asset; report a scope/source decision for review.
- Historical charts use actual available history and disclose gaps. No fabricated candles or portfolio observations.

### Provider efficiency and credential safety

Cache by instrument/source/unit basis/currency. Batch only where the selected endpoint supports it, combine simultaneous refreshes for the same key, and bound cache size and upstream concurrency. Use timeouts, bounded retries/backoff, and quota-aware handling of 429s. Do not hold database transaction locks during provider requests.

Use server-side header authentication; never log API keys or put them in client bundles, screenshots, checked-in configuration, or probe output. Public endpoints accept bounded allowlisted instrument queries, not arbitrary provider URLs. Return source/attribution information for every data response that needs learner-facing attribution.

The validation probe is opt-in. It checks all eight candidates for identity, available current prices/history, timestamp behavior, source/unit basis, and plan permissions, and reports **passed / failed / not checked / needs manual verification**. A successful current-price request alone does not validate corporate actions. Without a key, report not checked; do not fabricate success or silently switch plans/sources.

## 8. Trade preview, confirmation, and concurrency

### Preview creation

`POST /api/v1/rounds/:roundId/trade-previews`

For signed-in rounds, authorize the learner as owner; a guardian cannot submit the trade. Validate action and decimal amount, require a reason choice for buys, and keep the reason/note private. Obtain required eligible snapshots outside database locks, then validate that the round/rules used to compute the preview are still current before saving it.

Store immutable accepted terms: owner/round, action/instrument, USD amount, units, accepted reference price and provenance, expected resulting cash, relevant rule outcomes, versions, expiry, and any proposed exception use. If state changed while snapshots were fetched, recompute or return a refresh-required result. Saving a preview never changes cash/positions or consumes approval.

### Confirmation

`POST /api/v1/trade-previews/:previewId/confirm` with an `Idempotency-Key`.

The request identifies the preview; it cannot override its price, amount, owner, or computed results. Before opening the write transaction, obtain any necessary valuation data outside locks. This must not replace the accepted fill price with a newer price.

**Baseline locking protocol:** every mutation affecting a learner's trading authority or round state first locks that learner's stable state row. It then locks affected round rows in deterministic ID order, followed by dependent preview/permission/position records in a documented consistent order. This includes trade confirmation, pairing/unlinking, reset, rule changes, pause/resume, relevant valuation observations, and import activation. Do not rely on locking a guardian-link row that may not yet exist. Distinct learners can proceed independently.

Inside one PostgreSQL transaction:

1. Establish authorized receipt/round access. A read of an already committed idempotent result can return that receipt before imposing new-trade preconditions; retries must not re-execute a fill that already succeeded.
2. Before any new write or dependent-row lock, lock learner state and affected rounds using the protocol above. Reload and recheck current ownership/relationship authority after waiting for those locks.
3. Claim/check the actor-and-operation-scoped idempotency key and canonical request digest, including a result that committed while this request waited. A different payload using the same key is a conflict. For a new execution, reject archived rounds and reused previews; the same completed preview must not fill again under a new key.
4. Check preview expiry, captured round/rule/policy versions, accepted snapshot eligibility at the current server time, current instrument/unit status, and applicable permissions.
5. Revalidate funds/units, rule outcomes, and any scoped unexpired exception. A larger spend, another asset/round, or an additional unapproved breach is not covered.
6. For a buy requiring complete valuation, verify that the snapshot set still covers the locked holdings. If the set is no longer sufficient, return refresh-required rather than fetching externally under the lock.
7. Evaluate a complete valid valuation against the loss threshold and latch a newly triggered buy pause. Reject a paused buy; do not apply buy-only checks to an otherwise eligible sell.
8. For success, write original fill facts, cash journal movement, cash/position/accounting projections, private buy content, preview consumption, exception consumption, versions, and the durable result reference together.
9. Commit, then serialize an explicit learner-visible receipt. Send no external notifications inside the transaction.

**Important rejection case:** a valid valuation may need to commit a newly latched pause even though the buy is blocked. Return a domain outcome after committing that status transition; do not throw an exception that accidentally rolls it back. No monetary change, completed trade, or approval consumption may accompany the blocked buy. Missing data must never create such a pause.

Use explicit row locking with a documented isolation level; `READ COMMITTED` is the starting design when all relevant writers obey this protocol. Add uniqueness/check constraints as independent protections. If implementation changes the strategy, document and test the replacement. Bound lock waits and deadlock retries; never blindly retry non-idempotent side effects. An in-process mutex or Redis lock is not the database integrity strategy.

### Price and version changes

A still-valid accepted preview fills at its accepted price. If it is expired or invalidated, require a new preview and learner confirmation. Do not silently reprice. A conservative initial version policy invalidates a preview when its relevant round/rule state changes; approved exceptions require a freshly validated preview in all cases.

## 9. Authorization, privacy, and lifecycle policies

### Identity and access

- Use a verified identity boundary backed by an unexpired PostgreSQL session. Do not trust bearer/query credentials, caller-supplied account IDs or role headers.
- Backend sign-up/sign-in use Argon2id password hashes and set a fresh HttpOnly session cookie; the frontend only uses credentialed fetch. Production uses a Secure `__Host-` cookie with SameSite=Lax. JSON mutations require an exact allowed Origin, including sign-in/sign-out/recovery. Same-site frontend/API deployment is required.
- Sign-out revokes the session; a single-use password reset revokes all sessions. Sign-in/reset serialize on the credential row and recheck hash/expiry after waits. Recovery email uses a fixed configured frontend URL; only token hashes persist. See [AUTHENTICATION.md](AUTHENTICATION.md) for limits, mail delivery and rollout checks.
- Without a valid session and migrated PostgreSQL, protected HTTP operations deny access. Test identity overrides exist only in the test bootstrap; no environment-enabled production bypass or public "act as user" endpoint. Legacy external accounts are not automatically linked to email sign-ups.
- Authorization is based on owner plus current accepted relationship and operation. A person need not be forced into one global learner-or-guardian role.
- Guardians can read only permitted linked financial data and perform permitted guidance operations; never place trades. Siblings and unrelated accounts have no access.
- Evaluate mutable pairing/round authority from current database state, not long-lived role claims. Revocation and unlinking must take effect through the same transaction protocol as trading.

### Private learning content

Private reason choices, notes, and reflections are separate from guardian-visible financial records. Use explicit learner and guardian response projections; never serialize ORM rows or spread private objects into generic receipts, request payloads, logs, or analytics. Optional exception messages are separate content, not copied buy reasons. Sharing identifies particular content and the current linked guardian; pairing/sign-in is not blanket consent.

### Rules, exceptions, and pauses

- Rules are per learner/round. Solo owners manage their own; the linked guardian manages guided controls. No fabricated approval in solo mode.
- An enabled allowlist restricts new buys only; removing an asset does not delete holdings or prevent eligible sells. An absent/disabled allowlist and an enabled empty allowlist must not be conflated.
- Maximum spend is per buy; equality is allowed. Allocation is post-buy asset value divided by total portfolio value including cash. Drift above a cap never forces a sale.
- Rule changes are prospective and versioned. They cannot change historical prices, execute a pending buy, or override available cash or a loss pause.
- Exceptions bind learner, round, instrument, maximum spend, identified breaches, decision authority, expiry, and one successful consumption.
- A loss pause is latched. Price recovery alone cannot resume buying. Resume requires the permitted owner/guardian and a valid control change where the threshold is still breached.
- Evaluate pauses when an authorized portfolio-refresh/valuation command accepts a complete observation and during relevant trade revalidation. Initial architecture does not promise continuous monitoring while the app is closed.

### Policy decisions and historical planning gates

| Policy | Proposed starting point | Gate |
| --- | --- | --- |
| USD input precision | Two decimal places | OPEN-05; settle the entire reconciliation policy, not only input formatting |
| Invitation expiry | 72 hours | OPEN-04 approved |
| Guided exception expiry | 24 hours pending, then 24 hours from approval | OPEN-04 approved, independent of the short market preview |
| Rule revision versus unused approval | Invalidate all outstanding permissions and previews | OPEN-04 approved; no broader authority |
| Preview/source freshness | Per-source policy based on observed endpoint behavior | OPEN-03; no arbitrary universal 30-second/one-minute claim |
| Auth release hardening, retention, deletion, launch geography | Email/password + cookie transport selected; release/privacy decisions still open | OPEN-06; fictional demonstration accounts only until reviewed |

Keep agreed values in validated, versioned policy configuration. Missing required live policy disables the affected capability with an explicit reason; it must not select a fixture default. Archive/reset/unlink permissions must not be bypassed through imports or alternate endpoints.

### Round and connection transitions

Reset archives the old round without selling its positions and creates a separate selected starting balance. Preserve its fill facts, rules, units, accounting state, and available valuation timestamps. Do not value archived holdings at zero because a price is unavailable.

Unlink is explicitly confirmed, revokes guardian access, cancels requests and unused approvals, archives that guided round for the learner, and creates in-app status updates for both participants atomically. It does not affect the guardian's other learners. A subsequent solo round is a new round, not a way to rewrite the old guided one.

## 10. API contract direction

The following is a target surface, not a list of endpoints to stub as successful in Phase 1. Business paths are relative to `/api/v1`; operational health paths are unversioned.

| Surface | Examples | Access |
| --- | --- | --- |
| Operational | `/health/live`, `/health/ready` | Minimal operational data; no secrets or fake capability claims |
| Authentication | `/auth/sign-up`, `/auth/sign-in`, `/auth/sign-out`, `/auth/me`, `/auth/forgot-password`, `/auth/reset-password` | Unversioned paths plus `/api/v1/auth/*` aliases; exact-origin JSON mutations; valid cookie required for `me` |
| Catalog/market data | `GET /instruments`, `GET /instruments/:id/price`, `GET /instruments/:id/history` | Anonymous, bounded, cached, rate-limited |
| Own practice | Round creation/list/detail, portfolio/history queries, preview/confirm, own solo rule controls | Verified owner and applicable round permissions |
| Portfolio observations | Explicit refresh/valuation command | Owner or permitted linked guardian; synchronize pause observations with round mutations |
| Guidance | Invitation create/resolve/accept/cancel, linked-learner queries, rule revisions, exception decisions | Operation-specific participants and explicit acceptance |
| Lifecycle | Pause/resume, round reset, confirmed unlink | Owner/guardian rules from SRS; current relationship required |
| Learning | Recap queries, private reasons/reflections, explicit share operations | Explicit learner/guardian projection and content access |
| Migration | Review/submit/result for a stable import batch | Authenticated destination owner and explicit continuation selection |

Use opaque IDs, validated DTOs, cursor pagination for growing histories, UTC ISO timestamps, and decimal strings. Keep financial and private-content response schemas distinct. Avoid invitation bearer tokens in logged URLs; resolve tokens through a redacted request body and store only token hashes.

Error envelopes include a stable code, safe message, request ID, and permitted structured details. Suggested codes include `PREVIEW_EXPIRED`, `PREVIEW_INVALIDATED`, `PRICE_UNAVAILABLE`, `PRICE_STALE`, `VALUATION_INCOMPLETE`, `INSUFFICIENT_CASH`, `INSUFFICIENT_UNITS`, `RULE_BLOCKED`, `LOSS_PAUSED`, `ROUND_ARCHIVED`, and `IDEMPOTENCY_CONFLICT`. Distinguish authentication, authorization, conflicts, validation, and upstream unavailability without exposing private resource existence. Approval never causes a trade via polling or a notification handler.

## 11. Guest migration and recap boundaries

Validate bounded versioned import payloads outside the write transaction, then recheck authority and continuation decisions under the learner lock. Preserve original balances, units, fill prices/times, rounds, private content, and source provenance. Reject irreconcilable/unsupported imports with recoverable errors rather than silently correcting history.

Deduplicate by destination owner, stable import batch/item IDs, and a payload digest. The same import cannot duplicate fills; a changed payload reusing its identity is a conflict. Existing account and guest histories remain separate rounds. An account with guided controls must not activate an imported round in a way that bypasses those permissions; defer activation if its continuation policy is unresolved.

The browser retains recoverable local data until the server confirms the committed import. Account switching requires explicit destination confirmation. Do not import caller-supplied guardian links, approvals, sharing grants, or trusted-server provenance.

Recaps query real saved fills and valuation observations within the current round's preceding seven days or shorter actual duration. Missing coverage remains missing; do not invent a daily balance series, merge rounds, count starting cash as profit, or imply background collection while a guest browser is closed. Private reason choices are joined only for the owner's recap and never enter guardian financial projections. No-trade periods remain valid learning periods. Scheduled recap emails/push delivery are excluded. Chart tickets are bounded, process-local and expiring; after expiry, the client must fetch history again.

## 12. Operations, security, and performance

- Start with one long-running API deployment and PostgreSQL in a nearby region. Separate migrations from normal API startup and use a least-privileged runtime database role.
- Validate configuration at startup; never print connection strings, keys, authorization headers, invitation tokens, or private learning content. Check in only a safe `.env.example`.
- Apply explicit allowed origins, request timeouts, payload/numeric/import bounds, pagination bounds, and anonymous/authenticated rate limits. Production API startup requires `DATABASE_URL` and an exact HTTPS origin in `ALLOWED_ORIGINS`. Configure trusted ingress addresses or CIDRs with `TRUSTED_PROXY_CIDRS` and verify client IP handling at the edge.
- Use structured JSON logs through a single Nest/Fastify-compatible logger. Request IDs, operation timings, upstream status, and safe entity references are useful; sensitive bodies are not.
- Liveness reports process health. Readiness reports required configured dependencies. Provider outages and disabled live-trade capabilities must be visible separately; an unavailable feed must never produce a successful fill or a fake healthy trading status.
- Gracefully stop accepting work and close database/provider resources. Do not interrupt a transaction and then return success.
- Keep database transactions short; fetch upstream data outside locks. Track pool saturation, lock wait time, query count, p95 request latency, provider latency/429s, cache hit rate, and event-loop delay.
- No RPS, latency, or concurrency guarantee is accepted until measured under the actual deployment and workload. HTTP adapter benchmarks do not establish end-to-end capacity.
- General request/account limits and market cache remain process-local; auth-attempt counters and sessions are PostgreSQL-backed across instances. Before adding replicas, coordinate market refresh/quota and general request limits, potentially with Redis. Redis is never authoritative for balances, fills, or approval consumption.
- Defer durable queues, separate workers, websockets, read replicas, and more complex infrastructure until justified. Transactional password recovery uses bounded asynchronous SMTP delivery; it is not a durable outbox. Scheduled recap/product emails and push notifications remain excluded.
- No browser-direct access to private tables in this architecture. If a future deployment adds such access, database row-level policies and equivalent authorization tests are a separate required design, not an assumed property of managed hosting.

## 13. Implementation sequence and gates

These are delivery increments, not cuts to the agreed MVP.

### Phase 1 — Backend foundation and fixture-tested solo core

Deliver the workspace, runnable Nest/Fastify application, validated configuration, database setup/migrations, public instrument metadata, a bounded provider adapter/probe, shared simulation/contracts packages, and a real-PostgreSQL tested preview/confirmation application service.

Use labeled fixture prices, fixture numeric/freshness policies, and test-only identity injection for deterministic tests. Protected routes deny access without real verified identity. Do not expose a live fill path using fixture policies or a development identity bypass. Implement only schema/modules needed for this slice, not empty implementations of every future feature.

The success case is: under a labeled test policy, create a solo round, preview/confirm a simulated buy or sell, persist it consistently, and prove safe retries/concurrent submissions. A live provider probe is a separate opt-in check and must honestly report unavailable credentials and unresolved source/unit checks.

### Phase 2 — Secured signed-in solo practice and approved live-data behavior

Integrate the approved backend-owned password/cookie authentication and validate its browser/recovery/deployment behavior. Close applicable OPEN-01/02/03/05 decisions for enabled instruments. Enable real-reference previews/fills only with approved policies, verified sources, and complete server-side authorization. Add own round lifecycle and portfolio observation/pause behavior.

### Phase 3 — Guardian guidance

This planning milestone was implemented in 7D; see the current guidance section above and [OPEN-04](SRS.md).

### Phase 4 — Migration, private learning, recap, and release checks

Deliver reliable guest import, explicit sharing, truthful recap coverage, archival queries, cross-device restoration, and end-to-end security/recovery checks. Frontend integration separately verifies guest-local persistence and all seven workflows. Close OPEN-06 before any real-user deployment/research; record product/usability and API-continuity checks under OPEN-07/08.

## 14. Test and acceptance strategy

| Test group | Required evidence | SRS trace |
| --- | --- | --- |
| Calculation unit tests | Buy/sell, weighted average, remaining basis, realized/unrealized results, allocation denominator and equality, tiny fractions and close-out | AC-03–07, OPEN-05 |
| Market adapter tests | Verified mapping, decimal handling, absent/invalid/stale data, rate limit/timeout, timestamp semantics, no source substitution | AC-02, AC-08–09, AC-21 |
| PostgreSQL transaction tests | Atomic fill/journal/projections, rollback on failure, same-key replay/conflict, same-preview reuse with a new key, concurrent overspend prevention | AC-03–05, AC-23 |
| Pause tests | Threshold equality, persistent latch, recovery not auto-resume, missing valuation not a loss, valid sells remain available, blocked buy does not roll back a new pause | AC-08, AC-14 |
| Authorization/privacy tests | Unauthenticated denial, unrelated owner/guardian/sibling denial, guardian cannot trade, private fields absent from all guardian projections | AC-10–13, AC-18, AC-23 |
| Lifecycle race tests | Confirm versus rule revision, reset, unlink, approval consumption and expiry; preserved archives and independent learners | AC-09–16, AC-23 |
| Migration tests | Safe retry/failure, original facts preserved, no duplicates/merge, explicit selection, no guided bypass, cross-account isolation | AC-19–20, AC-23 |
| Recap tests | Actual coverage, no-trade periods, gaps, no cross-round returns or private-content leakage | AC-17–18 |

Use real PostgreSQL for transaction/race tests; SQLite and mocked repositories do not prove this locking protocol. External provider calls are mocked for normal tests. Live-key validation is opt-in and does not run as an uncontrolled CI dependency.

Tests must distinguish **passed**, **failed**, **not run**, and **blocked**. A successful Phase 1 is not full backend acceptance or proof that all seven user workflows work. Report unresolved gates and unimplemented phases explicitly.

## 15. Reference documentation

Consult the documentation matching the versions actually installed; links below are architectural references, not proof of provider access or candidate-asset coverage.

- [Fledge requirements and acceptance scenarios](SRS.md)
- [NestJS Fastify adapter and performance guidance](https://docs.nestjs.com/techniques/performance)
- [NestJS authorization](https://docs.nestjs.com/security/authorization)
- [Drizzle transactions](https://orm.drizzle.team/docs/transactions)
- [Drizzle PostgreSQL setup](https://orm.drizzle.team/docs/get-started-postgresql)
- [PostgreSQL explicit locking and deadlocks](https://www.postgresql.org/docs/current/explicit-locking.html)
- [PostgreSQL numeric types and rounding](https://www.postgresql.org/docs/current/datatype-numeric.html)
- [decimal.js arithmetic and configuration](https://mikemcl.github.io/decimal.js/)
- [CoinGecko token prices by network/address](https://docs.coingecko.com/reference/onchain-simple-price)
- [CoinGecko token OHLCV history](https://docs.coingecko.com/reference/token-ohlcv-token-address)
- [CoinGecko coin reference prices](https://docs.coingecko.com/reference/simple-price)
- [CoinGecko attribution](https://brand.coingecko.com/resources/attribution-guide)
