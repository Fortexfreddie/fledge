# RAY concentration lesson

Use these endpoints for the public lesson data and the presenter walkthrough. The **signed-in teen and parent screens** use their account cookies and a family link for personalized previews, decisions and receipts. [Signed-in family API](FAMILY_API.md)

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
