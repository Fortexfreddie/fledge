# Portfolio and chart learning — Phase 7E/7F handoff

Uncommitted implementation status, December 15, 2026. These additions use the existing practice ledger and learning infrastructure. They do not enable real investing or change financial execution policy. The development UI is not evidence of release readiness, provider availability, or unaided learner comprehension.

## Where to try it

Start PostgreSQL and the API with the project’s documented commands, then start Vite. Open the same `http://localhost:5173` origin throughout:

- [Portfolio lessons](http://localhost:5173/learn/portfolio)
- [No-registration RAY demonstration](http://localhost:5173/learn/portfolio/portfolio-demo)
- [Portfolio](http://localhost:5173/portfolio)
- [Solana chart and chart-learning entry point](http://localhost:5173/explore/solana)

The RAY demonstration uses the existing versioned Solana RAY/USDC daily closes for December 5–6, 2026. **The $100 allocation, positions, and hypothetical outcomes are examples.** They are not saved investor records or executable prices. CoinGecko attribution is shown. Public chart exercises pin the displayed, validated history response in bounded API memory, expire after 30 minutes, and award zero XP. A provider outage leaves the chart unavailable; the separate recorded demonstration remains available without a registration.

For account examples, sign in to a disposable development account, create a virtual-USD practice round, and use only eligible simulated practice flows. Buy reasons and notes remain private. No personal account or saved guest history is needed for the public demonstration.

## Educational activity matrix

| Educational activity | Required data | Guest support | Account support | CoinGecko dependency | XP behavior |
| --- | --- | --- | --- | --- | --- |
| Cash and total value | Complete saved valuation; cash plus marked holdings | IndexedDB observation or fixed example | Owner-only server observation | Current eligible source marks needed to create a personal observation | 0 |
| Fractional units | Positive position below one unit; when available, original purchase receipt | Device-local position and receipt | Owner-only positions and receipts | Original accepted-price receipt, not a fresh quote | 0 |
| Weighted-average cost | Original in-round buys, current remaining units and basis | Device-local receipts and position | Owner-only receipts, position and basis | No new request; accepted prices are historical trade terms | 0 |
| Sale and realized result | Recorded sale proceeds and removed cost basis | Device-local receipt | Owner-only receipt | No new request; accepted sale terms | 0 |
| Unrealized result | Complete saved holding valuation, cost basis and observation time | Device-local observation | Owner-only server observation | Eligible marks at the saved observation | 0 |
| Concentration and guardrails | Complete saved mix, virtual cash, round rules and when needed rule version | Device-local state | Owner-only round and rule versions | Current eligible marks in the saved observation; not a new quote | 0 |
| Diversification caveat | Two or more held names and their weights; no inferred correlations | Device-local complete observation | Owner-only complete observation | Eligible marks at the saved observation; no correlation request or risk score | 0 |
| Price contribution to portfolio movement | Two reconciled complete observations, same round version, unit/source identity, changed provider updates, unchanged positions and no intervening trade | Device-local observations | Owner-only server observations and receipts | Two compatible saved market marks; no answer-time request | 0 |
| Weekly educational recap | Previous seven days or shorter round duration, saved values, covered receipts/observations and private reasons | Device-local records/reflections; no background sampling | Owner-only records; account-private reason choices and notebook entries | Only marks in genuinely saved observations | 0 |
| Recorded RAY portfolio activity | Versioned, recorded December 5–6 Solana RAY/USDC closes; hypothetical allocation terms | Immediate, no registration | Same public demonstration | Historical source is CoinGecko/GeckoTerminal; no provider request needed to grade | 0 |
| Interactive market-chart lessons | Exact validated chart window and completed observations, identified timestamps/source/unit | Public browser interaction | Same public browser interaction; no attempt writes | Yes. Existing history response and attribution. Grading uses its bounded server ticket, not a second market fetch | 0 |

Missing, incomplete, unsupported, unreconciled, stale or source-incompatible personal observations do not become zero or estimated performance. Movement teaching only appears where its saved evidence meets the stated comparison rules. Old rows outside the bounded history window may prevent a personal comparison. Opening or completing any of these activities does not trade, save a transaction, or earn learning-day credit.

## Financial concepts and learner outcomes

| Financial concept | What the learner does | What they should understand |
| --- | --- | --- |
| Cash versus portfolio total | Add saved virtual cash and holding values | Unspent cash remains part of the portfolio; spending to buy units is not itself a loss |
| Fractional units | Read a sub-unit holding and accepted practice purchase | A quantity below one is a real fractional amount in the simulation, not a whole coin or cash value |
| Weighted-average cost | Compare purchases of different sizes and prices with the remaining basis | Average cost is remaining basis divided by remaining units, not the latest price or a simple average of price labels; this is not tax reporting |
| Sale proceeds and realized outcome | Compare a sale with the removed basis | Proceeds and gain/loss differ; sale accounting applies to sold units, while remaining holdings have separate outcomes |
| Unrealized outcome | Compare saved marked value to remaining cost basis | An unrealized result can change without selling and does not change cash |
| Concentration and allocation | Compare a holding’s value to the entire portfolio | Allocation includes cash; price changes can change position weight without a trade; limits are simulation guardrails, not universal safety claims |
| Diversification | Look at holdings and their weights; identify missing analysis | Different token names do not establish low correlation, overall diversification, or safety |
| Market contribution | Follow cash and fixed units across two eligible saved checks; compare an example allocation | Market marks change holding value, not cash; a portfolio and one asset can move by different percentages; observations do not explain cause or predict the next move |
| Chart vocabulary | Select extrema, declines and candle parts; compare available volume, coverage, gaps and periods | High/low/close, interval and range differ; volume is interval traded value, not liquidity; missing observations are unknown; history cannot guarantee future prices |
| Learning reflection | Optionally save an idea or weekly thought | Reflection is learner-owned; account notes remain private and guest notes remain on this device |

## Verification and boundaries

Completed checks so far: `pnpm typecheck`, `pnpm lint`, `pnpm build`; the 30-test market suite; four isolated-PostgreSQL portfolio-study integration tests; and nine deterministic chart/math tests. **Do not read that list as full Phase 7E/7F acceptance.** The updated production build and app-wide regressions, dedicated browser journeys across all required viewport sizes, full PostgreSQL suites, screen-reader/usability review, and live-provider availability still require final verification. The previously run all-market Jest suite found and then verified the fix for non-deterministic chart ticket IDs.

No new dependency, database migration, provider-history archive, financial authorization, trade enablement, Phase 7G work, commit, or push is part of this handoff. Signed-in study attempts reuse the existing private `practice` record and notebook, pin evidence to the attempt, record zero XP, and never expose the answer key in responses. Family authorization does not grant access to these attempts or notes.

CoinGecko terms and distribution rights for retaining recorded provider-derived history remain a pre-public-release review item. Static code checks do not establish provider uptime or beginner comprehension.
