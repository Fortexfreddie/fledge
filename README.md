# Fledge

Fledge helps teenagers, young adults and first-time investors connect financial ideas to real markets without risking money. Follow an investment from cash to a holding, see how its value changes and try a decision with virtual USD. Keeping the cash is a valid outcome.

**Try it without registering:** open [Learn](http://localhost:5173/learn) → [learn from a portfolio](http://localhost:5173/learn/portfolio) → **Try the chart example**. Compare two recorded December 2026 Solana RAY/USDC closes, then change the allocation in a separate $100 example. Or explore a [market chart](http://localhost:5173/explore/solana), [step through replay](http://localhost:5173/replay), and [compare recent moves](http://localhost:5173/learn/daily). Portfolio and chart-learning questions award no XP and never trade. Guests get portfolio lessons and a weekly recap from records saved in this browser; signed-in learners use their private account records. [Phase 7E/7F scope and direct test tasks](docs/LEARNING_7EF_STATUS.md) · [Pilot audit](docs/LEARNING_CURRICULUM.md) · [Market evidence](docs/MARKET_MISSIONS.md)

**Guided practice:** [Invite a learner](http://localhost:5173/parent) to agree on limits across eligible assets. The learner reviews the code at [Family & invitations](http://localhost:5173/family) before sharing anything. An existing account portfolio continues with its original cash, holdings and history. Only the learner can confirm a trade. [Two-browser walkthrough](docs/ACCOUNT_FAMILY.md) · [Sharing and permissions](docs/FAMILY_API.md)

**Built for CoinGecko Long Tail, Consumer Apps, from December 1, 2026 onward.** A teen and parent can now sign in separately and work through a two-day RAY concentration lesson with verified Solana pool data. The parent proposes an allocation limit and shares an invitation. Once the teen accepts, the parent has a dashboard for that learner’s paper portfolio and requests. The teen sees how the price move changes their buying room, then decides whether to spend. Judges can also try both sides without creating accounts. [Family API](docs/FAMILY_API.md) · [RAY lesson](apps/api/src/modules/replay) · [Product research](docs/HACKATHON_RESEARCH.md) · [Consumer Apps listing](https://superteam.fun/earn/listing/long-tail-consumer-apps-with-coingecko-data/)
The **React + TypeScript frontend** connects Workspace, Markets, Portfolio, Learn, and the notebook. Guests save practice rounds in this browser; signed-in learners restore independent or guided rounds from PostgreSQL. Historical replay and the optional RAY exercise have separate balances. Existing RAY links require a new invitation and explicit acceptance to add current practice.

The **NestJS + Fastify backend** provides cookie sessions, PostgreSQL/Drizzle persistence, shared simulation/contracts and CoinGecko market data. A simulated fill requires an approved registration, an eligible quote and explicit confirmation. Virtual USD has no cash value. [Phase 4 practice policy, checks and walkthrough](docs/PAPER_TRADING.md)

The product documents under `docs/` are preserved: [SRS](docs/SRS.md), [architecture](docs/BACKEND_ARCHITECTURE.md), and [implementation prompt](docs/BACKEND_IMPLEMENTATION_PROMPT.md). See [Phase 2 status](docs/PHASE2_STATUS.md), [historical Phase 1 status](docs/IMPLEMENTATION_STATUS.md), and [authenticated market-data evidence](docs/MARKET_DATA_VALIDATION.md).

## Run the interface

After installing workspace dependencies with `pnpm install --frozen-lockfile` and setting up the database below, start the API with `pnpm dev`. In a second terminal run:

```powershell
pnpm dev:web
```

Open **[http://localhost:5173/portfolio](http://localhost:5173/portfolio)** even if Vite prints a numeric loopback address. The configured development origin matters for account changes. `127.0.0.1` and `localhost` have separate browser storage. You can start as a guest. Clearing site data can erase guest progress.

Use `pnpm build:web` for a production build and `pnpm preview:web` to preview the bundle on port 4173. Account changes require an explicitly allowed origin. The build is written to `apps/web/dist`. A static host must rewrite application routes to `index.html`. See [frontend development notes](apps/web/README.md).

`pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` cover the frontend alongside the existing workspace. `pnpm dev` continues to start the API; use a second terminal for `pnpm dev:web`.

## Interface design guide

The Fledge interface direction combines friendly learning guidance with readable market information. Start with [PRODUCT.md](PRODUCT.md), [DESIGN.md](DESIGN.md), and [AGENTS.md](AGENTS.md). See the [reference notes](docs/design/REFERENCES.md) for sources and rationale.

Open [docs/design/preview.html](docs/design/preview.html) directly in a browser for the responsive Home example, annotated pattern board, and state examples. It works offline with no installation or API keys. All displayed financial data is fictional; this reference is not a connected frontend or a working trading demo. Rendered [desktop](docs/design/home-desktop.png) and [phone](docs/design/home-mobile.png) snapshots and the [validation record](docs/design/VALIDATION.md) are included.

## Versions

- Node **24.21.0 LTS** (`.node-version`; supported runtime range 24.x from 24.21).
- pnpm **12.28.0** (`packageManager`; use Corepack or install this exact version).
- Nest **11.2.12**, Fastify **5.12.8**, Swagger **11.4.8**.
- TypeScript **6.0.3**, Drizzle ORM **0.45.4** / Kit **0.31.11**, pg **8.23.1**, decimal.js **10.6.0**, Zod **4.6.7**, Jest **30.5.2** / ts-jest **29.4.15**.
- `@node-rs/argon2` **2.2.2** (Argon2id), `@fastify/cookie` **11.1.5**, Nodemailer **10.6.4**. No Supabase/JWT dependency.
- Native PostgreSQL **18**; checks were run against the installed **18.1**. Use a supported, patched PostgreSQL version for any future deployment.

Stable versions and peer ranges were checked against registry metadata. Nest 11 is deliberately pinned for the CommonJS workspace; Nest 12 is ESM-only and is not a drop-in upgrade here. Drizzle's advertised 1.0 beta is **not** used. `pnpm-lock.yaml` is included. Jest needs its VM-module flag for a transitive ESM dependency; the test commands already include it (Node prints an experimental VM warning).

## Install and start — no Docker

Use Node 24.21.0, pnpm 12.3.4 and native PostgreSQL 18. Run these commands from the repository root as a regular OS user. With Corepack, `corepack pnpm --version` should report the pinned version. If `pnpm` is unavailable on its own, prefix each pnpm command with `corepack`. On macOS or Linux, use `test -f .env || cp .env.example .env` for the environment-copy step. [Example environment](.env.example)

```powershell
pnpm install --frozen-lockfile
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
pnpm db:start
pnpm build
pnpm db:migrate
pnpm start
```

The API listens on `127.0.0.1:3000` by default. Open the lesson JSON or an editable preview in a browser. Liveness checks the process. Readiness also checks database connectivity and the migrated schema. [Lesson](http://localhost:3000/api/v1/replay/lesson) · [Try a $2.52 buy](http://localhost:3000/api/v1/replay/preview?date=2026-12-06&amountUsd=2.52) · [Liveness](http://localhost:3000/health/live) · [Readiness](http://localhost:3000/health/ready) · [OpenAPI](http://localhost:3000/api/v1/openapi.json)

## Run the judge walkthrough

In a second terminal, run the same HTTP calls a frontend uses. The command creates a fictional session in the local database and prints the decisions and receipt. You can run it without signing up or supplying a CoinGecko key. To target another instance, pass its API origin as the argument. [Runnable walkthrough](scripts/replay-demo.cjs)

```sh
pnpm replay:demo
```

| What the judge can try | What the backend shows |
| --- | --- |
| Preview a $5 buy on December 5, 2026 | The learner has $80 cash and $20 of RAY. The preview shows 25.00% in RAY. |
| Try $5 again at the December 6 close | The same RAY is now worth $23.31. The total portfolio is $103.31. Adding $5 would reach 27.4039%. The largest whole-cent purchase under the limit is $2.51. |
| Ask the guardian to approve $5 | Approval leaves the $80 cash in place. The learner reviews the terms and confirms once. The receipt shows $75 remaining. The guardian sees the financial decision and any explicitly shared message. The private buy reason belongs to the learner. |

The two closes are observed data. The budget, orders and receipts are simulated. The exercise includes unspent virtual USD and fractional RAY, with fees and slippage excluded. The presenter walkthrough uses a 25% cap. Signed-in families choose their own cap when creating an invitation. Run `pnpm test:e2e` to see two independent account sessions complete the family flow against PostgreSQL. [Presenter walkthrough and payloads](docs/REPLAY_API.md) · [Signed-in frontend handoff](docs/FAMILY_API.md)

![Backend terminal showing both dated RAY previews, guardian approval and the learner’s paper receipt](docs/media/replay-walkthrough.png)

Terminal output from `pnpm replay:demo`, rendered from a run served through CoinGecko Pro. The guardian’s approval left practice cash intact until the learner confirmed.

## How CoinGecko API is used

The hackathon build includes market browsing and charts, historical replay, virtual practice portfolios, account and family tools and backend-graded learning. Phase 7E/7F adds private portfolio learning, a seven-day in-app educational recap, unscored chart studies and the guest-accessible recorded RAY allocation walkthrough. The saved-ledger activities use the owner’s existing records; live chart studies require the corresponding market-history endpoint to be available. The recorded example does not fetch a new price to grade. See [endpoints, units, quota and storage limits](docs/MARKET_MISSIONS.md) and the [7E/7F handoff](docs/LEARNING_7EF_STATUS.md).

`GET /api/v1/replay/lesson` uses the two completed UTC daily candles for the same pool. With a server-side `COINGECKO_PRO_API_KEY`, the API requests `/onchain/networks/solana/pools/{pool}/ohlcv/day` with USD pricing and RAY as the base. It verifies the base and quote identities and all OHLCV fields against the archived exercise. A match returns `marketData.delivery: "coingecko-pro"` and a check time. Successful checks are cached for 24 hours. With no key, an upstream outage or revised data, the lesson serves the original candles and describes the reason in `marketData.verification`. This keeps previously accepted terms reproducible. [Pool endpoint](https://docs.coingecko.com/reference/pool-ohlcv-contract-address) · [Archived source and evidence URL](apps/api/src/modules/replay/ray-market.ts)

The recorded closes are **$1.0613382999564187** and **$1.2370624567093125** per RAY. Run `pnpm replay:verify` to independently retrieve the public GeckoTerminal evidence and check both candles. Use `pnpm replay:verify --pro` to check the authenticated CoinGecko route. Render the attribution link returned in `source.attribution` wherever a frontend displays market data. [Data provided by CoinGecko](https://www.coingecko.com/en/api) · [Attribution guide](https://brand.coingecko.com/resources/attribution-guide)

Markets lists **33 instruments**, including **29 crypto markets** with historical replays and eligible for paper trading after registration. Current practice uses CoinGecko coin-wide USD references or exact Solana mint aggregates; historical pool data stays separate. Four xStocks remain browse-only pending unit and corporate-action verification. [Market validation](docs/MARKET_DATA_VALIDATION.md) · [Render activation](docs/PAPER_TRADING.md#activate-paper-markets)

## How Solana is used

The $3 challenge also follows the registered [JUP/USDC pool](https://www.geckoterminal.com/solana/pools/Et6HnPjetV8AzmxNAfzKJ6ax5VM82ZB7phY465Ns5iZW). Both examples use indexed on-chain data, exact pool and token identities, and completed USD closes. They are independent portfolios. [Data provided by CoinGecko](https://www.coingecko.com/en/api) · [Source: GeckoTerminal](https://www.geckoterminal.com/)

The exercise follows the RAY side of one indexed Raydium RAY/USDC pool on Solana. The change in that pool’s closing USD price increases the learner’s existing exposure and reduces their remaining buying room. Virtual cash stays in USD. Wallets and blockchain transactions are outside the paper exercise. [Pool and token data](https://www.geckoterminal.com/solana/pools/6UmmUiYoBjSrhakAobJw8BvkmJtDVxaeBtbt7rxWo1mg)

| On-chain identity | Address |
| --- | --- |
| RAY base mint | `4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R` |
| USDC quote mint | `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v` |
| Raydium pool | `6UmmUiYoBjSrhakAobJw8BvkmJtDVxaeBtbt7rxWo1mg` |

## Accounts, roles and frontend integration

Open the status control in the header to sign in, create an account, manage your starting view or sign out. [Your account](http://localhost:5173/account) shows your own email and family status. Use [Parent dashboard](http://localhost:5173/parent) to invite learners and [Family & invitations](http://localhost:5173/family) to review a private code. Follow the [two-browser walkthrough](docs/ACCOUNT_FAMILY.md) to try both sides with separate accounts.

- **Shared signup and sign-in.** Both people use `POST /auth/sign-up` with their own email and password. Send `role: "parent"` for the parent or `role: "teen"` for the learner. The default is `teen`. `POST /auth/sign-in` takes email and password, and `GET /auth/me` restores the account and saved role. Use `credentials: 'include'` and an allowed same-site origin. [Authentication, recovery and errors](docs/AUTHENTICATION.md)
- **Parent dashboard.** `GET /api/v1/parent/dashboard` separates learners, pending requests and open invitations. Select one learner to refresh their agreed portfolio, change future rules, review a pause or start a new round. Their learning records and purchase reasons stay private. [Contracts](docs/FAMILY_API.md)
- **Learner decisions.** Use the regular Markets and Portfolio screens. An eligible blocked buy can lead to a one-time request. Invitations last 72 hours, pending requests 24 hours and approvals 24 hours after the decision. A fresh preview and learner confirmation are mandatory. Either participant can end the link; the learner keeps the archived round.
- **Presenter walkthrough.** Anyone can read `/api/v1/replay/lesson` and `/api/v1/replay/preview`. A migrated database enables `POST /api/v1/replay/sessions`. The presenter receives separate learner and guardian bearer tokens for a 24-hour exercise. [Replay API and errors](docs/REPLAY_API.md)
- **Account rounds.** `/api/v1/rounds` uses decimal strings, ownership checks, versioned changes and idempotency keys. Current practice needs eligible sources. Migration `0007_guided_practice.sql` adds versioned agreements and scoped requests. Use `pnpm db:migrate` before starting an upgraded installation. [Paper trading](docs/PAPER_TRADING.md) · [Requirements](docs/SRS.md)

## Tests and local operations

| Command | What it checks |
| --- | --- |
| `GET /health/live` | Process liveness only. |
| `GET /health/ready` | Checks database readiness; reports identity, paper capability and provider configuration. Does not fetch a current price. |
| `GET /api/v1/openapi.json` | Generated OpenAPI document. The API does not serve the frontend; run or host `apps/web` separately. |
| `GET /api/v1/instruments` | All 33 instruments, precise IDs/mints/classifications, registered capabilities, and attribution. |
| `GET /api/v1/instruments/rows` | Up to four price or history rows, with independent availability per asset. |
| `GET /api/v1/instruments/quotes` | Eligible USD valuation marks for the requested registered assets; missing or stale quotes are omitted. |
| `GET /api/v1/instruments/:id/price` | Bounded provider observation with its own valuation and trade eligibility, or an explicit error. |
| `GET /api/v1/instruments/:id/history` | Actual available source history, unfilled gaps, coverage, and unresolved compatibility. |
| `POST /auth/sign-up`, `/auth/sign-in` | Email/password auth; set an HttpOnly cookie and return minimal account/selected-round state. |
| `POST /auth/sign-out` | Revoke the presented session and clear its cookie; JSON `{}` required. |
| `GET /auth/me` | Valid database session only; opaque account and selected-round IDs. |
| `POST /auth/forgot-password`, `/auth/reset-password` | Generic recovery request and single-use reset; configured SMTP required to send mail. |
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

![Terminal showing eight passing end-to-end tests for signed-in families, account recovery and the presenter replay](docs/media/account-e2e.png)

All eight scenarios passed over loopback HTTP against isolated PostgreSQL schemas. The recovery test captures the reset email in memory.

The database helper creates `.local/postgres/data`, listens on `127.0.0.1:55432` and provisions `fledge` and `fledge_test`. Use the local-only pgAdmin role from `.env.example`. Set `PG_BIN` if the PostgreSQL binaries live outside standard locations. `pnpm db:stop` preserves the data. To use an existing server, set separate `DATABASE_URL` and `TEST_DATABASE_URL` and skip `pnpm db:start`. Migrations are explicit. Use `pnpm db:generate` when changing the schema, review the generated SQL, then apply it with `pnpm db:migrate`. Integration tests require the explicit test database. [Environment variables](.env.example) · [Production test scenarios](docs/PRODUCTION_TEST_SCENARIOS.md)

`pnpm dev` starts the TypeScript development process. Use the same site for the frontend and API and configure exact `ALLOWED_ORIGINS` for browser requests. For deployment, set a private database URL, an HTTPS frontend origin and the addresses of any trusted reverse proxies. Recovery email requires `SMTP_URL`, `SMTP_FROM` and `AUTH_RESET_URL` together. The example leaves them blank for local use. Keep provider and SMTP keys in the private environment. [Authentication and deployment guidance](docs/AUTHENTICATION.md) · [Backend architecture](docs/BACKEND_ARCHITECTURE.md)

## Submission handoff

The Consumer Apps submission deadline is **December 15, 2026, 23:59 UTC**. This repository contains the backend, setup instructions, example environment, source integration, runnable walkthrough and two terminal captures. The submission also calls for a hosted consumer demo and a publicly viewable video of up to three minutes. [Public repository](https://github.com/Fortexfreddie/fledge) · [Official submission requirements](https://superteam.fun/earn/listing/long-tail-consumer-apps-with-coingecko-data/)
