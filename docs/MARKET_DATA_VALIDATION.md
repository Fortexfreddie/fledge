# CoinGecko authenticated validation - December 6, 2026

**December 15 update:** Markets now lists 33 assets. The 22 new Solana protocol tokens were checked against exact mints and fixed token/USDC pools; LINK and DOGE use coin-wide daily samples. These 24 additions have both Lab replay and a reviewed current USD aggregate feed. All 29 crypto markets returned eligible quotes from the local approved registry in a single portfolio read. AMZNX joins the other xStocks as browse-only. See the [paper registration commands](PAPER_TRADING.md#activate-paper-markets) and [replay source rules](REPLAY_API.md#observations-and-limits).

**December 14 update:** the running Lab returned validated RAY and JUP fixed-pool histories and both `$3` previews. [Observation identity, exact prices and boundaries](MARKET_MISSIONS.md). The daily question used December 12–13 closes, separate from the recorded December 5–6 mission. This adds no current-price policy or instrument approval.

**Phase 4 update (December 14):** [Current eligibility and evidence](PAPER_TRADING.md#market-capability) supersede the original gates below for five selected USD references. In particular, the JUP and RAY current sources changed to timestamped exact-mint aggregates. The original on-chain observations below were never promoted to executable quotes.

This records one bounded `pnpm market:probe --live` run, not approval of live-reference fills. The application read its private key internally and sent header authentication only. The key/environment file was not opened for inspection, printed, copied into this document, or included in request/response logs. No billing/account details were requested.

## Evidence

24 logical checks were requested: exact coin ID/applicable Solana mint identity, current USD price availability, and the selected history endpoint for each of the eight SRS candidates. All of those checks succeeded under the configured key. This proves those endpoint requests were permitted at that time, not the subscription's name, continuing quotas or future access.

| Candidate | Identity + current price | Requested history returned | Price provider-update / last-trade timestamp |
| --- | --- | --- | --- |
| Tesla xStock (`tesla-xstock`) | Passed, exact SRS Solana mint | 30 actual daily candles, Nov 7–Dec 6 | Both absent — failed timestamp check |
| NVIDIA xStock (`nvidia-xstock`) | Passed, exact SRS Solana mint | 30 actual daily candles, Nov 7–Dec 6 | Both absent — failed timestamp check |
| Apple xStock (`apple-xstock`) | Passed, exact SRS Solana mint | 30 actual daily candles, Nov 7–Dec 6 | Both absent — failed timestamp check |
| Bitcoin (`bitcoin`) | Passed, coin reference; no Solana mint | 169 actual price points, Nov 29–Dec 6 | Update timestamp supplied; cadence/policy not approved |
| Ethereum (`ethereum`) | Passed, coin reference; no Solana mint | 169 actual price points, Nov 29–Dec 6 | Update timestamp supplied; cadence/policy not approved |
| Solana (`solana`) | Passed, native-SOL coin reference; no SPL mint | 169 actual price points, Nov 29–Dec 6 | Update timestamp supplied; cadence/policy not approved |
| Jupiter (`jupiter-exchange-solana`) | Passed, exact SRS Solana mint | 30 actual daily candles, Nov 7–Dec 6 | Both absent — failed timestamp check |
| Raydium (`raydium`) | Passed, exact SRS Solana mint | 30 actual daily candles, Nov 7–Dec 6 | Both absent — failed timestamp check |

Coin-reference update times were `19:45:34Z` for BTC/ETH and `19:45:44Z` for SOL. Retrieval times across the run were approximately `19:45:55Z`–`19:46:07Z` UTC. They are different facts; retrieval time was never labeled a market update or last trade. Coin history started `2026-11-29T20:00:00Z` and ended around `2026-12-06T19:44:30Z`–`19:44:40Z`. These are bounded requested windows, not proof of lifetime history, a candle for every interval, or a continuing stream.

## Sources and remaining gates

- BTC/ETH/SOL: documented `/simple/price` with last-update inclusion and `/coins/{id}/market_chart`. SOL is explicitly a native-SOL aggregate reference, never silently wrapped SOL.
- Five Solana tokens use the exact SRS mint via `/onchain/simple/networks/solana/token_price/{mint}` with provider-routed pricing. The recorded requests omitted `include_last_trade_timestamp`. The adapter now sends `include_last_trade_timestamp=true` and preserves an absent timestamp as `null`. The updated request is covered by mocked tests. [CoinGecko token price endpoint](https://docs.coingecko.com/reference/onchain-simple-price)
- Token history: `/onchain/networks/solana/tokens/{mint}/ohlcv/day`, USD, 30-point bound, empty intervals disabled, returned base mint cross-checked. This source selects the most liquid pool, which is not automatically the routed price source.
- **OPEN-01:** selected identity/price/history/access checks passed this run. Price/history source compatibility and final catalog acceptance remain subject to review.
- **OPEN-02:** raw-token/share normalization, corporate actions, splits/rebases and adjustment treatment were **not** verified by this probe. No affected instrument is enabled.
- **OPEN-03** remains open. Five timestamp checks failed on the original requests. Repeat the live probe with last-trade timestamps requested and measure cadence for each proposed source before agreeing its freshness policy. Retrieval time is recorded separately.
- **OPEN-05:** numeric precision, minimum trades, rounding/residual and close/dust policy remain unapproved. Fixture values were not promoted.
- **OPEN-08:** no continuing access plan, judging availability or post-complimentary access guarantee was established.

The original probe displayed failed timestamp checks but did not aggregate them into a failing process status. That reporting bug was fixed: timestamp failures now affect `overallStatus` and exit code, with deterministic tests. It does not fix or reinterpret the underlying data. The live probe was not repeated merely to retest this reporting change.

**Conclusion:** authenticated coverage evidence improved; all eight candidates remain unvalidated/not trade-enabled and all live-reference fills stay disabled. Only non-secret validation metadata is recorded here.
