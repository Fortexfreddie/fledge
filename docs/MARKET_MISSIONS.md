# Market missions · 7C

**7D connection:** the guided trade ticket links to this historical comparison to explain why buying room moves. It passes no family or portfolio data. Its example prices and outcomes never authorize a current purchase or exception.

Open [the $3 challenge](http://localhost:5173/learn/three-dollars) as a guest or start an account attempt. The public simulator never touches a portfolio. First see the holdings, then decide, inspect the two verdicts, edit the amount and solve a new problem. The [daily comparison](http://localhost:5173/learn/daily) is a separate, unscored exercise.

## Recorded comparison `two-pools-v1`

Both examples start with **$100 virtual USD**, spend $20 once, and keep $80. Only **new purchases** must fit the example 25% rule. This is not a recommended maximum. Each portfolio contains only its own token. Price movements do not spend cash or change units.

| Market on Solana | Dec 5, 2026 close | Dec 6 close | Units held | Holding, Dec 6 | Share after $3 | Whole-cent room |
|---|---:|---:|---:|---:|---:|---:|
| [RAY/USDC](https://www.geckoterminal.com/solana/pools/6UmmUiYoBjSrhakAobJw8BvkmJtDVxaeBtbt7rxWo1mg) | 1.0613382999564187 | 1.2370624567093125 | 18.844132922387 | $23.3113693675248986359826289375 | 25.4680288613% · over | $2.51 |
| [JUP/USDC](https://www.geckoterminal.com/solana/pools/Et6HnPjetV8AzmxNAfzKJ6ax5VM82ZB7phY465Ns5iZW) | 0.19327756942841698 | 0.211970306406685 | 103.478122469908 | $21.93428932633487478852253498 | 24.4611401042% · fits | $3.54 |

[Data provided by CoinGecko](https://www.coingecko.com/en/api) · [Source: GeckoTerminal](https://www.geckoterminal.com/). Prices are USD per raw token, not USDC balances. Shares are rounded for display. These are historical marks, not executable prices. The blocked RAY share is hypothetical.

Verified against both 30-day Lab responses at **2026-12-14 15:46:25.599Z** and **15:46:26.220Z**, respectively, and independently submitted both Lab previews. The registered [pool adapter](../apps/api/src/modules/market/adapters.ts) checks the network path, fixed pool, base mint/symbol/coin ID, USDC identity, and decimal candles. Daily UTC starts are 1796428800 and 1796515200 seconds; the second interval ends Dec 7 at 00:00 UTC. The close is not a known individual last-trade timestamp. For an authorized recheck, request `GET /onchain/networks/solana/pools/{pool}/ohlcv/day` with `aggregate=1`, `before_timestamp=1796601599`, `limit=2`, `currency=usd`, `token=base`, `include_empty_intervals=false`. Require both dates. See [pool OHLCV](https://docs.coingecko.com/reference/pool-ohlcv-contract-address).

`learning/market-missions.ts` binds four source/price/time/policy observation IDs to the registered instruments. Two JUP price strings supplement the existing RAY record. Startup verifies each content address. No rolling date lookup is needed for this version. The same `evaluateReplay` → `singleAsset` → simulation-core code computes units ($20 / first close, rounded down to 12 places), revaluation, cash plus holding, proposed purchase and actual cent boundary. `lab-usd-v1` excludes fees and slippage. The rule uses exact cross-products. The correct combination is derived from `purchase.allowed` on each example. Keep this version and policy immutable for pinned attempts. No new financial policy or database schema.

## Endpoints and operating limits

Paths below start at `/api/v1/learning`. Public requests omit credentials.

- `GET /market/two-pools-v1` returns openings, comparison marks, dates, attribution, policy, identity and valuations with `decision: null`. `?amountUsd=3` requests a calculated preview. The UI requests it after answering and again only on explicit **Compare**. No upstream requests. Grading is via [guest or private activity](LEARNING_API.md), never a client verdict.
- `GET /market/daily` uses the previous **two complete UTC days**, always the same registered RAY and JUP pools. The server compares absolute percentage changes including falls and ties. No selection by return. The December 14 check returned Dec 12–13 for both pools. The question cannot establish causes or intraday paths. `GET /market/daily/check?ticket=…&choice=…` uses the issued inputs, never a refetch. Tickets last at most 24 hours in one API process. Restart/expiry requires reopening; daily answers do not create persistent credit or history.
- A successful shared daily load needs at most two cold seven-day Lab requests per UTC day per process, with in-flight coalescing. Lab histories use 15-minute caching; generation failures have a 60-second cooldown. Missing completed intervals, incompatible source, missing entitlement or outage yield an explicit unavailable state with the separately labeled recorded challenge. No interpolation, fictional fallback or keystroke requests. Multi-replica deployment needs a shared ticket store or affinity.
- Rolling [replay](REPLAY_API.md) uses the same fixed-pool route or coin-wide `/coins/{id}/market_chart/range` daily samples. Phase 6 chart sources (including most-liquid-pool token history) and current aggregate spot quotes have different meanings. Never substitute these for a recorded close, or a close for a trade preview.
- The configured server client uses CoinGecko Pro for fresh data. The application does not silently switch to a Demo key. Endpoint availability and historical depth depend on plan and tracking; verify [current access](https://docs.coingecko.com/reference/endpoint-overview) and [pricing](https://www.coingecko.com/en/api/pricing) after temporary hackathon access. Foundational lessons, records already permitted for educational use and account checks do not need a live provider.

**Before distribution:** the [API terms](https://www.coingecko.com/en/api_terms) discourage storage, recommend refresh within 24 hours and strong security, and restrict reuse and retention. Technical reproducibility is not evidence of an archival license. Obtain explicit confirmation for retaining and distributing recorded examples and derived records, including the pre-existing RAY lesson, and address deletion obligations before public release. Do not bundle provider responses or credentials.
