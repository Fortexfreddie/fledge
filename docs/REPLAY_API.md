# Market Replay Lab and the recorded RAY lesson

## Public Market Replay Lab

Open **Markets → Market Replay** above the asset search. `/replay` offers a guided RAY exercise, historical market exploration and a [two-portfolio comparison](MARKET_MISSIONS.md). `/replay/:assetId` starts with the first two available dates. Previous/next replay date moves the valuation through returned observations only; chart inspection stays independent. The dates can also be selected directly. Compare the resulting total with keeping the entire starting balance in cash. Date gaps are not filled. The optional `from` accepts known local market and learning paths. Use [localhost:5173](http://localhost:5173/explore) for the configured browser origin.

The Lab answers a single question: what if you invested part of a virtual USD balance, held the same units to a later observation and considered an additional purchase? Every request reconstructs the hypothetical position. It does not save a scenario, execute an order, access a portfolio, create a presenter or family session, or award XP. **Keep cash** changes only the displayed choice. **Start again** restores the scenario defaults for the current asset and period. Refresh starts over at 30 days.

### Public requests

Paths below start with `/api/v1/replay/lab`. The application omits credentials. Send JSON with the configured browser origin for POST. The [shared schemas](../packages/contracts/src/market.ts) and [HTTP tests](../apps/api/test/replay-lab.spec.ts) cover the wire format.

| Request | Result |
| --- | --- |
| `GET /instruments` | `contractVersion`, `instruments`, `attribution`. Each instrument has `id`, `symbol`, `name`, `eligible` and either `source` and `days` or `reason` and `explanation`. Eligibility describes source compatibility, not current provider availability or trading permissions. |
| `GET /instruments/bitcoin/history?days=30` | Instrument and source, `currency: "USD"`, `resolution: "daily"`, retrieval time, attribution, chronological observations and coverage. Required `days` is `7`, `30` or `90`. |
| `POST /preview` | HTTP 200 with the submitted scenario, both observations, `initial` and `before` portfolios, opening rounding difference, price and portfolio changes, cap status, available percentage points, maximum whole-cent buy, optional purchase outcome and attribution. |

To build a request, choose two distinct IDs from the **same** history in chronological order. For example, with `history` set to the successful JSON response above and at least two observations:

```js
const scenario = {
  contractVersion: '1', instrumentId: history.instrument.id, days: history.coverage.days,
  openingId: history.observations[0].id, comparisonId: history.observations.at(-1).id,
  startingCashUsd: '100', openingBuyUsd: '20', limitPercent: '25', amountUsd: '5.00'
};
const response = await fetch('/api/v1/replay/lab/preview', {
  method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(scenario)
});
```

Only choices are accepted. Omit `amountUsd` for a comparison without a purchase (`purchase: null`). Amounts are positive decimal **strings** from `0.01` through `1000000`, at most two fractional digits. The opening investment cannot exceed the starting balance. The whole-number limit from `1` through `100` applies to the proposed addition, not the existing position. The browser waits 300 ms for edits, cancels superseded requests and checks the echoed scenario and observations before showing a decision.

The server uses [simulation-core](../packages/simulation-core/src/index.ts) and [shared single-asset math](../apps/api/src/modules/replay/single-asset.ts). Lab math uses 160 significant digits. Units round down to 12 decimal places; the full entered amount leaves virtual cash, and the remainder is disclosed separately as a rounding difference. Fees and slippage are excluded. Cash and units stay fixed between observations. The allocation denominator includes cash. The calculation tests unrounded cross-products and searches whole cents for the largest amount the engine permits. An allocation rejection returns `MAX_ALLOCATION` with a hypothetical `after`; `INSUFFICIENT_CASH` returns no hypothetical purchase values. Both are successful calculations, even when the proposed amount is blocked.

### Observations and limits

The Lab lists 33 catalog assets; 29 support date-based replays. The recorded RAY/JUP $3 challenge still uses its original observations and rules.

The window covers the preceding 7, 30 or 90 **completed UTC calendar days**. `coverage.requestedFrom` and `requestedTo` are inclusive, `from` and `to` are the first and last actual dates (null if empty), and `missing` lists absent dates. Two or more observations allow comparison (`complete` or `partial`); `insufficient` means fewer than two. No interpolation, synthetic zeroes, unfinished days or alternate feeds. The date controls, exact-price table and chart use only observed values. Sparse selections are drawn as separate points.

| IDs | Historical source and units |
| --- | --- |
| `bitcoin`, `ethereum`, `solana`, `chainlink`, `dogecoin` | [CoinGecko daily range](https://docs.coingecko.com/reference/coins-id-market-chart-range), USD per coin. `at` is a 00:00 UTC coin-wide sample, not a venue close or wrapped token. `periodEnd` and `completed` are null. |
| `jupiter-exchange-solana` | [GeckoTerminal pool OHLCV via CoinGecko](https://docs.coingecko.com/reference/pool-ohlcv-contract-address), Solana JUP/USDC pool `Et6HnPjetV8AzmxNAfzKJ6ax5VM82ZB7phY465Ns5iZW`. |
| `raydium` | Same daily OHLCV endpoint, Solana RAY/USDC pool `6UmmUiYoBjSrhakAobJw8BvkmJtDVxaeBtbt7rxWo1mg`. The rolling window is independent of the two fixed lesson dates. |
| 22 added Solana protocol tokens | Same daily OHLCV endpoint, one fixed token/USDC pool per asset. See the [pool registry](../apps/api/src/modules/market/replay-source.ts) for exact addresses. |
| `tesla-xstock`, `nvidia-xstock`, `apple-xstock`, `amazon-xstock` | `UNIT_HISTORY_UNVERIFIED`. Tokenized exposure requires a dated mapping between historical raw units and [splits, dividends and balance adjustments](https://docs.xstocks.com/docs/dividends-and-stock-splits). An underlying share quote is not a substitute. |

For each pool, the server checks base and USDC mint addresses, symbols and coin IDs, and validates the candle. `priceUsd` is the USD close per raw base token for that pool. `at` starts the UTC day, `periodEnd` is the next midnight (exclusive) and `completed` is true. The exact final trade time is unknown. `retrievedAt` is when Fledge received data, not the time of a trade. Display the returned CoinGecko attribution.

History uses a bounded in-process cache (32 entries, 15 minutes) keyed by instrument, source, currency, resolution and window. Concurrent reads share a fetch. Provider errors are briefly cached (15 seconds); provider cooldowns may last longer. Observation IDs are content references derived from the source, instrument, policy, currency, time and exact price. Refreshing identical data preserves an ID. The server resolves both IDs against its current window on every preview, including after cache expiry.

| HTTP | Handling |
| --- | --- |
| 400 `VALIDATION_ERROR` | Fix invalid choices, unknown IDs, reversed dates or extra fields. Never submit client prices or calculated values. |
| 403 `ORIGIN_NOT_ALLOWED` / `CSRF_REJECTED` | Use the configured site origin. |
| 409 `REPLAY_OBSERVATION_CHANGED` | An ID no longer matches the instrument and window. Reload history, review dates and preview again. |
| 422 `REPLAY_UNSUPPORTED` | Show the catalog explanation and offer an eligible asset. |
| 429 `RATE_LIMITED` | Pause before trying again. The API rate limit is shared with other local requests. |
| 503 | Plan access, configuration, quota, transport, timeouts or incompatible responses can prevent a read. Show unavailability or retry. Only the separate guided lesson can use its recorded evidence. |

## Recorded RAY concentration lesson

Use these endpoints for public lesson data and the presenter walkthrough. Historical-only family links use their own authenticated `/lesson` actions. Phase 7D guided practice uses the learner’s round, current reference prices and separate approval records. Upgrading a historical link requires a new proposal and consent; its original exercise and permissions remain separate. [Signed-in family API](FAMILY_API.md)

In the presenter exercise a learner started with $100 of virtual USD and spent $20 on RAY at the December 5, 2026 UTC close. They have $80 cash and the same fractional holding on both days. A $5 additional buy fits their 25% concentration limit on December 5. At the December 6 close it would take RAY to **27.4039%**. The learner can buy up to **$2.51** independently, keep the $80, or ask a fictional guardian to approve a larger amount once.

## Local walkthrough

Follow the repository setup, apply the migrations, then start the API. In a second terminal run the following command. It creates one session, calls both roles through HTTP, and prints the receipt. To target a different API, pass its origin as the argument. [Backend setup](../README.md#install-and-start--no-docker) · [Runnable HTTP example](../scripts/replay-demo.cjs)

```sh
pnpm replay:demo
```

## Wire the UI

All paths below start with `/api/v1/replay`. For local development the default API origin is `http://localhost:3000`. Add the frontend's exact origin to the API's `ALLOWED_ORIGINS` setting. Lesson and preview reads work without credentials or a database. The two-role flow requires a migrated PostgreSQL database.

| Request | What the frontend receives |
| --- | --- |
| `GET /lesson` | Lesson terms, suggested buy, decision date, two chronological observations with the opening portfolio valued at each close, source attribution and data verification status. |
| `GET /preview?date=2026-12-06&amountUsd=5.00` | The reference price, portfolio before and after the proposed buy, fractional units bought, limit, maximum allowed whole-cent amount, `allowed` and `reason`. Each preview starts with the opening holding. |
| `POST /sessions` with JSON `{}` | HTTP 201 with `{ session, learnerToken, guardianToken }`. The presenter receives both role tokens once so a judge can try both viewpoints. |
| `GET /sessions/{id}` | The current role's session view, including `version`, `expiresAt`, `portfolio`, `request` and `outcome`. Use the latest view when resuming or switching roles. |
| `POST /sessions/{id}/actions` | HTTP 200 with the updated session view. Use its `version` for the next action. |

Send `Authorization: Bearer <role token>` on presenter session reads and actions, and `Content-Type: application/json` on POSTs. Keep the tokens out of URLs and logs. If a second presenter uses another device, give that view only its role token. Presenter sessions expire after 24 hours.

### Learner preview

Show the $5 buy on both dates first. Let the learner edit the amount on the second date. The API accepts positive decimal strings in whole cents. Use `after.allocationPercent` and `maxAllowedBuyUsd` from the response to explain the result. A $2.52 buy reaches **25.0034%**. Displaying only “25.00%” beside a rejection hides the explanation. An allocation breach has a hypothetical `after` portfolio. An unaffordable buy has `reason: "INSUFFICIENT_CASH"` and `after: null`.

### Guardian decision and learner confirmation

The examples below are bodies for `POST /sessions/{id}/actions`. In the actual UI, use the current `session.version`, the returned `request.id` and the full `preview.priceUsd` string. The ID below is illustrative.

**Learner asks to exceed the limit.** Only the optional `sharedMessage` goes to the guardian alongside the financial terms. Collect a private buy reason at confirmation.

```json
{ "type": "request-exception", "expectedVersion": 0, "amountUsd": "5.00", "sharedMessage": "Can we try this amount once?" }
```

**Guardian responds.** Send the guardian token. The guardian sees the requested maximum, proposed allocation and any shared message. The decision can be `approve` or `decline`, with an optional `guardianMessage`. Both decisions leave the portfolio untouched.

```json
{ "type": "decide", "expectedVersion": 1, "requestId": "11111111-1111-4111-8111-111111111111", "decision": "approve" }
```

**Learner confirms.** Return to the learner view, get the second-day preview for the chosen amount, and show the terms before sending this action. An approved exception covers a single buy up to its requested amount. The server checks the amount, cash, date, price, role and approval again. The financial receipt is visible to both roles. Only the learner's session view contains `privateContent`.

```json
{
  "type": "confirm-buy",
  "expectedVersion": 2,
  "date": "2026-12-06",
  "amountUsd": "5.00",
  "acceptedPriceUsd": "1.2370624567093125",
  "exceptionId": "11111111-1111-4111-8111-111111111111",
  "privateContent": { "reason": "learn" }
}
```

An independent buy uses the same command with an amount that fits the limit and omits `exceptionId`. The available private reasons are `learn`, `understand-business`, `diversify` and `other`, with an optional `note`. To keep cash, send `{ "type": "keep-cash", "expectedVersion": 0 }` with the current version. A learner can withdraw a pending or unused approved request with `cancel-request`, `requestId` and `expectedVersion`. Keeping cash or confirming one buy completes the exercise. Start a fresh session to try a different decision.

A duplicate of the most recent successful action from the same role returns the same result. On HTTP 409 `REPLAY_CHANGED`, read the current session and show the new state before another decision. A role mismatch returns HTTP 403. An expired session or an unrelated role token returns HTTP 404. [Action schemas](../apps/api/src/modules/replay/replay-workflow.ts) · [HTTP integration tests](../apps/api/test/replay.integration.spec.ts)

### Reading success and failure responses

| User action | HTTP result | What the frontend should do |
| --- | --- | --- |
| Preview an affordable buy above the limit | 200, `allowed: false`, `reason: "MAX_ALLOCATION"` | Show the hypothetical allocation and the smaller permitted amount. A successful calculation can return a blocked buy. |
| Preview more than the available cash | 200, `allowed: false`, `reason: "INSUFFICIENT_CASH"`, `after: null` | Let the learner reduce the amount. An exception can only cover the allocation rule. |
| Submit a valid guardian decline | 200, `request.status: "declined"`, `outcome: null` | Give the learner their choices. The guardian's decline is a successfully saved decision. |
| Confirm against an old price, without sufficient approval, or using more cash than available | 409, `REPLAY_QUOTE_CHANGED`, `EXCEPTION_REQUIRED` or `INSUFFICIENT_CASH` | Refresh the terms or edit the amount using the server's response. |
| Submit an invalid amount or unknown action field | 400, `VALIDATION_ERROR` | Correct the input. |
| Send a guardian action with a learner token, or a learner action with a guardian token | 403, `REPLAY_ROLE_REQUIRED` | Use the appropriate role view. |
| Read with only an account cookie or an expired or unrelated replay token | 404, `REPLAY_NOT_FOUND` | Use the session's role token or start a fresh exercise. |

Errors use `{ code, message, requestId, details? }`. Account signup and replay credentials serve different purposes. [Account API and errors](AUTHENTICATION.md)

## Market data on screen

Label the chart **Historical RAY/USDC replay**. Use the candle's UTC date and render the link in `source.attribution`. Both daily prices are USD per RAY from the same Raydium pool on Solana. `periodEnd` is the exclusive end of the candle. The exact time of its final trade is unknown. The portfolio and orders are hypothetical and the prices are observed. The simulation models fractional paper RAY to 12 decimal places, includes unspent cash in the allocation denominator, and excludes fees and slippage. [Provider candles and token identities](https://api.geckoterminal.com/api/v2/networks/solana/pools/6UmmUiYoBjSrhakAobJw8BvkmJtDVxaeBtbt7rxWo1mg/ohlcv/day?aggregate=1&before_timestamp=1796947199&limit=10&currency=usd&token=base&include_empty_intervals=false)

With a configured CoinGecko Pro key, the lesson fetches the fixed Solana pool history and matches both token identities and both completed OHLCV rows to the archived exercise. Successful checks are cached for 24 hours. `marketData.delivery` is `coingecko-pro` on a match. The bundled historical records are available with `delivery: "recorded"` and a verification status of `not-configured`, `unavailable` or `source-mismatch`. `checkedAt` is the verification time. The decision always uses the recorded date and price that the learner accepted. [Verifier](../apps/api/src/modules/replay/verify-candles.ts)
