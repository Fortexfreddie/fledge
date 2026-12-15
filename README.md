# Fledge

**Learn to invest without risking a dollar.**

Fledge helps teenagers and first-time investors learn by paper trading with virtual USD. In the opening challenge, real **Solana** prices from the **CoinGecko API** explain why two people with the same $80 in cash get different answers to a $3 question.

**[Open Fledge](https://fledge-web-pied.vercel.app/) · [Try the $3 challenge](https://fledge-web-pied.vercel.app/#challenge) · [Experiment with $100](https://fledge-web-pied.vercel.app/learn/portfolio/portfolio-demo)**

No account, wallet or real money needed to start.

[![Fledge landing page with Pip examining a three-dollar practice note](docs/media/fledge-landing.png)](https://fledge-web-pied.vercel.app/)

## The $3 challenge: you have $80 left. Can you spend $3?

Two learners each start with $100. One puts $20 into Raydium (RAY), the other puts $20 into Jupiter (JUP). Each keeps $80 in cash. Their practice rule: **after a purchase, no single investment can exceed 25% of the whole portfolio**, including cash.

Neither learner trades overnight. The next day, who can add $3 to their holding?

| Solana market | What the $20 became | Share after another $3 | Most they could add | Does $3 fit? |
| --- | ---: | ---: | ---: | --- |
| [RAY/USDC](https://www.geckoterminal.com/solana/pools/6UmmUiYoBjSrhakAobJw8BvkmJtDVxaeBtbt7rxWo1mg) | $23.31 | 25.47% | $2.51 | No |
| [JUP/USDC](https://www.geckoterminal.com/solana/pools/Et6HnPjetV8AzmxNAfzKJ6ax5VM82ZB7phY465Ns5iZW) | $21.93 | 24.46% | $3.54 | Yes |

**Only JUP fits.** RAY grew more, so it already took up more of the portfolio. Spending $3 moves cash into the holding without adding $3 to the total. For RAY, that's about $26.31 out of $103.31, just over a quarter.

The prices are recorded December 5–6, 2026 UTC closes. The portfolios and the 25% rule are examples. [Data provided by CoinGecko](https://www.coingecko.com/en/api) · [Source: GeckoTerminal](https://www.geckoterminal.com/)

[![The challenge explains why choosing “Both” misses the allocation limit on RAY](docs/media/fledge-challenge.png)](https://fledge-web-pied.vercel.app/learn/three-dollars)

**Try changing just one cent.** In the [full challenge](https://fledge-web-pied.vercel.app/learn/three-dollars), select **See what changed**, answer the question, then compare **$2.51** and **$2.52**. The second amount would put RAY at 25.0034%. That rounds to 25.00% on a two-decimal display, but crosses the limit. Fledge checks the unrounded values.

[Inspect the $3 API result](https://fledge-web-pied.vercel.app/api/v1/learning/market/two-pools-v1?amountUsd=3) · [Trace the calculation](apps/api/src/modules/replay/single-asset.ts) · [Check the one-cent tests](apps/api/test/market-missions.spec.ts)

## Learn from your own decisions

**If an investment rises 10%, why might your portfolio rise only 2%?** With $20 invested and $80 in cash, only the $20 moves. You now have $22 invested and $80 in cash: $102 in total.

[Try a different mix using two recorded RAY prices](https://fledge-web-pied.vercel.app/learn/portfolio/portfolio-demo), or compare two saved valuations of your own practice portfolio. Fledge only attributes a change to prices when the evidence shows the same holdings and cash with no intervening trade.

| [Learn from a SOL chart](https://fledge-web-pied.vercel.app/explore/solana) | [Build a practice portfolio](https://fledge-web-pied.vercel.app/portfolio) |
| --- | --- |
| ![A learner pins the highest sampled SOL price in a seven-day chart question](docs/media/fledge-chart.png) | ![A guest portfolio shows $80 in cash and $20 in fractional SOL after a simulated purchase](docs/media/fledge-portfolio.png) |
| Choose **Learn from this chart**. Find a high, measure a decline or read a candle using the observations on screen. | Set your own limits. Review a practice purchase before confirming it, then check your units, remaining cash and average cost. |

- **[Market Replay Lab](https://fledge-web-pied.vercel.app/replay):** Pick two past dates and compare buying a fraction of an asset with keeping the cash. Replay leaves your practice balance untouched.
- **[Learn](https://fledge-web-pied.vercel.app/learn):** Take short lessons, compare [recent Solana price moves](https://fledge-web-pied.vercel.app/learn/daily) and save discoveries in [your notebook](https://fledge-web-pied.vercel.app/your-space). Eligible knowledge checks earn XP. Trades and returns never do.
- **[Weekly recap](https://fledge-web-pied.vercel.app/learn/portfolio):** Revisit saved observations and distinguish a change in price from a change in how many units you held. Gaps in the evidence stay visible.
- **[Optional family guidance](docs/ACCOUNT_FAMILY.md):** Accept a parent's proposed limits without resetting your existing account portfolio. A parent can approve a one-time exception, but **only the learner can confirm the purchase**. Buy reasons, lesson answers and notes stay private.

## How CoinGecko API is used

The [server-side adapters](apps/api/src/modules/market/adapters.ts) check the source, units and timestamps. Different questions require different observations:

| Question | CoinGecko API source | What the data determines |
| --- | --- | --- |
| Would $3 fit? | `/onchain/networks/solana/pools/{pool}/ohlcv/day` | Two closing prices per pool determine each holding's new value and the largest purchase that fits. The daily question uses the latest two completed UTC days instead. |
| What if I had held on? | `/coins/{id}/market_chart/range` or a fixed pool's daily closes | Replay compares two dates from one source with unchanged cash and units. Missing dates stay missing. |
| Can I find the high? | `/coins/{id}/market_chart`, `/coins/{id}/ohlc` and [Solana token OHLCV](https://docs.coingecko.com/reference/token-ohlcv-token-address) | [Chart questions](apps/api/src/modules/learning/chart-study.ts) use the displayed history. A candle high can differ from its close. Exact ties count and unfinished candles are excluded. |
| What is my portfolio worth? | `/simple/price` and `/simple/token_price/solana` | Fresh USD references value fractional holdings. If a price is missing, Fledge withholds the total rather than valuing the holding at zero. |

The [recorded mission](apps/api/src/modules/learning/market-missions.ts) keeps the same four observations on every attempt. The server recalculates each proposed amount. [Inspect the dates, exact prices and rounding policy](docs/MARKET_MISSIONS.md).

## How Solana is used

Fledge reads indexed **Solana on-chain data** through CoinGecko and GeckoTerminal. Two pools for the same token can report different prices. For replay, Fledge checks the token's mint address, the USDC quote mint and the [specific pool](apps/api/src/modules/market/replay-source.ts). Native SOL uses a coin-wide reference. JUP and RAY use exact Solana mint aggregates for current practice, separate from historical pool closes.

The [source catalog](docs/MARKET_DATA_VALIDATION.md) covers 33 instruments: 29 crypto markets with replay support and four browse-only xStocks. Tokenized equity exposure does not confer ownership of shares. The [deployed catalog](https://fledge-web-pied.vercel.app/api/v1/instruments) shows which markets the server has enabled for paper trading. No blockchain transaction is submitted.

[Data provided by CoinGecko](https://www.coingecko.com/en/api) · [GeckoTerminal](https://www.geckoterminal.com/) · [Pool OHLCV documentation](https://docs.coingecko.com/reference/pool-ohlcv-contract-address)

## What we built during the hackathon

**[CoinGecko Long Tail Solana Hackathon · Consumer Apps](https://superteam.fun/earn/listing/long-tail-consumer-apps-with-coingecko-data/) · December 1–15, 2026**

During the build window we connected [historical replay](apps/api/src/modules/replay) and [paper trading](docs/PAPER_TRADING.md) to one decimal simulation engine. We built the two-pool challenge, interactive chart questions, [personalized portfolio lessons](docs/LEARNING_7EF_STATUS.md) and a consent-based [family practice flow](docs/FAMILY_API.md). The [public landing page](docs/LANDING_PAGE.md) lets a visitor try the first decision before signing up.

## Architecture

```mermaid
flowchart LR
    Web[React + Vite] -->|API requests| API[NestJS + Fastify]
    CG[CoinGecko + GeckoTerminal] -->|Market observations| API
    API -->|Drizzle ORM| DB[(PostgreSQL)]
    Web -->|Guest rounds| Local[(IndexedDB)]
    Web -->|Guest calculations| Engine[Shared simulation core]
    API -->|Replay and account calculations| Engine
```

The [web app](apps/web), [API](apps/api/src) and [simulation engine](packages/simulation-core) share [TypeScript and Zod contracts](packages/contracts). Guest rounds stay in the browser. Signing in opens separate account records in PostgreSQL. [Architecture details](docs/BACKEND_ARCHITECTURE.md)

## Install and start — no Docker

Use **Node.js 24.21.0**, **pnpm 12.28.0** and **PostgreSQL 18**. Run as a regular user. The [example environment](.env.example) supports the recorded $3 challenge without a CoinGecko key. With Corepack, use `corepack pnpm` in place of `pnpm` if needed.

**Terminal 1 · API**

```sh
git clone https://github.com/Fortexfreddie/fledge.git
cd fledge
pnpm install --frozen-lockfile
```

Copy `.env.example` to `.env` if it doesn't already exist. On macOS/Linux use `test -f .env || cp .env.example .env`; on PowerShell use `if (-not (Test-Path .env)) { Copy-Item .env.example .env }`.

```sh
pnpm db:start
pnpm build
pnpm db:migrate
pnpm start
```

**Terminal 2 · frontend** (from the repository root)

```sh
pnpm dev:web
```

Open [localhost:5173](http://localhost:5173/) and select **Try the $3 challenge**. Use `localhost` consistently for the frontend: browser storage and allowed origins depend on it. [API readiness](http://127.0.0.1:3000/health/ready) · [OpenAPI](http://127.0.0.1:3000/api/v1/openapi.json)

### Configuration and limits

- `pnpm db:start` creates a local cluster on `127.0.0.1:55432`. Set `PG_BIN` if the PostgreSQL binaries aren't found. `pnpm db:stop` preserves the data. For an existing PostgreSQL server, set `DATABASE_URL` and skip `db:start`.
- Fresh market reads and rolling replay require `COINGECKO_PRO_API_KEY` **on the API server only** and access to the relevant endpoints. Recorded challenges remain available when fresh data isn't.
- New databases seed instruments with paper trading disabled. An [approved registration](docs/PAPER_TRADING.md#activate-paper-markets) and a fresh, eligible quote are both required. The simulation excludes fees and slippage.
- For hosting, forward `/api/*` to the API before applying the React route fallback. Set `ALLOWED_ORIGINS` to the exact HTTPS frontend origin. See [sessions and password recovery](docs/AUTHENTICATION.md) and [frontend setup](apps/web/README.md).

## Verification

| Command | What it checks |
| --- | --- |
| `pnpm typecheck`, `pnpm lint`, `pnpm test` | TypeScript, lint, unit and frontend tests |
| `pnpm test:integration`, `pnpm test:e2e` | Database and HTTP journeys. Use a separate `TEST_DATABASE_URL` and run sequentially. |
| `pnpm replay:demo` | With the local API running, walk through a separate $5 RAY scenario where guardian approval leaves cash untouched until the learner confirms. |
| `pnpm replay:verify` | Fetch public GeckoTerminal evidence and compare both recorded RAY candles. |

[Replay API](docs/REPLAY_API.md) · [Learning API](docs/LEARNING_API.md) · [Portfolio accounting](docs/PAPER_TRADING.md) · [Family walkthrough](docs/ACCOUNT_FAMILY.md)
