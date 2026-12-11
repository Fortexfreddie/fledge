# Fledge

Fledge helps a teenager and a parent practise one investing decision together. A learner starts with $100 of virtual cash and buys $20 of RAY. When the price rises, can they still buy $5 more without exceeding an agreed 25% limit? The learner can choose a smaller buy, keep the cash, or ask for a one-time exception. The adult can approve or decline. Only the learner can confirm the paper buy.
the issue is most teens just practice theory or they jump straight into the market, real markets without understanding what they are doing

**Built for CoinGecko Long Tail, Consumer Apps, from December 1, 2026 onward.** A teen and parent can now sign in separately and work through a two-day RAY concentration lesson with verified Solana pool data. The parent proposes an allocation limit and shares an invitation. Once the teen accepts, the parent has a dashboard for that learner’s paper portfolio and requests. The teen sees how the price move changes their buying room, then decides whether to spend. Judges can also try both sides without creating accounts. [Family API](docs/FAMILY_API.md) · [RAY lesson](apps/api/src/modules/replay) · [Product research](docs/HACKATHON_RESEARCH.md) · [Consumer Apps listing](https://superteam.fun/earn/listing/long-tail-consumer-apps-with-coingecko-data/)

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

`GET /api/v1/replay/lesson` uses the two completed UTC daily candles for the same pool. With a server-side `COINGECKO_PRO_API_KEY`, the API requests `/onchain/networks/solana/pools/{pool}/ohlcv/day` with USD pricing and RAY as the base. It verifies the base and quote identities and all OHLCV fields against the archived exercise. A match returns `marketData.delivery: "coingecko-pro"` and a check time. Successful checks are cached for 24 hours. With no key, an upstream outage or revised data, the lesson serves the original candles and describes the reason in `marketData.verification`. This keeps previously accepted terms reproducible. [Pool endpoint](https://docs.coingecko.com/reference/pool-ohlcv-contract-address) · [Archived source and evidence URL](apps/api/src/modules/replay/ray-market.ts)

The recorded closes are **$1.0613382999564187** and **$1.2370624567093125** per RAY. Run `pnpm replay:verify` to independently retrieve the public GeckoTerminal evidence and check both candles. Use `pnpm replay:verify --pro` to check the authenticated CoinGecko route. Render the attribution link returned in `source.attribution` wherever a frontend displays market data. [Data provided by CoinGecko](https://www.coingecko.com/en/api) · [Attribution guide](https://brand.coingecko.com/resources/attribution-guide)

The companion market browser serves the eight candidate instruments at `/api/v1/instruments`. Its price and history routes use coin-wide reference endpoints for BTC, ETH and native SOL, and mint-specific on-chain endpoints for JUP, RAY and three xStocks. Price availability, market timestamps, history source and corporate-action handling determine whether a feed is suitable for a simulated fill. Live-reference fills remain disabled across the account-based catalog. [Market validation record](docs/MARKET_DATA_VALIDATION.md)

## How Solana is used

The exercise follows the RAY side of one indexed Raydium RAY/USDC pool on Solana. The change in that pool’s closing USD price increases the learner’s existing exposure and reduces their remaining buying room. Virtual cash stays in USD. Wallets and blockchain transactions are outside the paper exercise. [Pool and token data](https://www.geckoterminal.com/solana/pools/6UmmUiYoBjSrhakAobJw8BvkmJtDVxaeBtbt7rxWo1mg)

| On-chain identity | Address |
| --- | --- |
| RAY base mint | `4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R` |
| USDC quote mint | `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v` |
| Raydium pool | `6UmmUiYoBjSrhakAobJw8BvkmJtDVxaeBtbt7rxWo1mg` |

## Accounts, roles and frontend integration

- **Shared signup and sign-in.** Both people use `POST /auth/sign-up` with their own email and password. Send `role: "parent"` for the parent or `role: "teen"` for the learner. The default is `teen`. `POST /auth/sign-in` takes email and password, and `GET /auth/me` restores the account and saved role. Use `credentials: 'include'` and an allowed same-site origin. [Authentication, recovery and errors](docs/AUTHENTICATION.md)
- **Parent dashboard.** `GET /api/v1/parent/dashboard` lists linked learners, their separate practice balances, pending requests and open invitations. The parent issues a one-use invitation with a proposed whole-number allocation cap from 1% to 100% (default 25%). The teen reviews who invited them, the cap and the sharing terms before accepting. [Invitations and dashboard responses](docs/FAMILY_API.md)
- **Teen practice and shared decisions.** The teen finds their accepted link in `GET /api/v1/family` and opens `GET /api/v1/family/links/:id/lesson`. Both accounts see the same paper portfolio, limit, request and financial receipt for this lesson. The parent can approve or decline an exception. Only the teen can confirm the buy, and their private reason and note appear only in their own view. Either person can unlink. The teen retains a read-only archive. Each link covers one completed historical decision. [Lesson actions, examples and failures](docs/FAMILY_API.md#preview-and-make-a-decision)
- **Presenter walkthrough.** Anyone can read `/api/v1/replay/lesson` and `/api/v1/replay/preview`. A migrated database enables `POST /api/v1/replay/sessions`. The presenter receives separate learner and guardian bearer tokens for a 24-hour exercise. [Replay API and errors](docs/REPLAY_API.md)
- **Solo rounds.** Account routes live under `/api/v1/rounds`. They use decimal strings, ownership checks, versioned changes and idempotency keys. A new account round currently returns `503 LIVE_TRADING_DISABLED` because its numeric and live-pricing policies remain open. The historical exercise has its own endpoints and two verified market dates. [Scope and acceptance](docs/PHASE2_STATUS.md) · [Requirements](docs/SRS.md)

## Tests and local operations

| Command | What it checks |
| --- | --- |
| `pnpm typecheck` and `pnpm lint` | Build and type-check the API and shared packages, then run static checks. |
| `pnpm test` | Deterministic accounting, contracts, replay, mocked provider failures, authentication and HTTP behavior. |
| `pnpm test:integration` | Exercise migrations, persistence, transactions, retry handling and scope checks in isolated PostgreSQL test schemas. |
| `pnpm test:e2e` | Use real HTTP and isolated PostgreSQL for teen and parent signup, session recovery, family consent, shared decisions, privacy, expired invitations and unlinking. Also covers the presenter replay. [Family scenarios](apps/api/test/family.e2e.integration.spec.ts) · [Account scenarios](apps/api/test/personas.e2e.integration.spec.ts) |
| `pnpm market:probe --live` | Check current catalog identity, price and history using the configured private key. Omitting `--live` lists the checks without contacting CoinGecko. |

![Terminal showing eight passing end-to-end tests for signed-in families, account recovery and the presenter replay](docs/media/account-e2e.png)

All eight scenarios passed over loopback HTTP against isolated PostgreSQL schemas. The recovery test captures the reset email in memory.

The database helper creates `.local/postgres/data`, listens on `127.0.0.1:55432` and provisions `fledge` and `fledge_test`. Use the local-only pgAdmin role from `.env.example`. Set `PG_BIN` if the PostgreSQL binaries live outside standard locations. `pnpm db:stop` preserves the data. To use an existing server, set separate `DATABASE_URL` and `TEST_DATABASE_URL` and skip `pnpm db:start`. Migrations are explicit. Use `pnpm db:generate` when changing the schema, review the generated SQL, then apply it with `pnpm db:migrate`. Integration tests require the explicit test database. [Environment variables](.env.example) · [Production test scenarios](docs/PRODUCTION_TEST_SCENARIOS.md)

`pnpm dev` starts the TypeScript development process. Use the same site for the frontend and API and configure exact `ALLOWED_ORIGINS` for browser requests. For deployment, set a private database URL, an HTTPS frontend origin and the addresses of any trusted reverse proxies. Recovery email requires `SMTP_URL`, `SMTP_FROM` and `AUTH_RESET_URL` together. The example leaves them blank for local use. Keep provider and SMTP keys in the private environment. [Authentication and deployment guidance](docs/AUTHENTICATION.md) · [Backend architecture](docs/BACKEND_ARCHITECTURE.md)

## Submission handoff

The Consumer Apps submission deadline is **December 15, 2026, 23:59 UTC**. This repository contains the backend, setup instructions, example environment, source integration, runnable walkthrough and two terminal captures. The submission also calls for a hosted consumer demo and a publicly viewable video of up to three minutes. [Public repository](https://github.com/Fortexfreddie/fledge) · [Official submission requirements](https://superteam.fun/earn/listing/long-tail-consumer-apps-with-coingecko-data/)
