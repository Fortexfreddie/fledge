# Paper trading · Independent and guided rounds

## Phase 7D · Guided authority

An accepted `guided-v1` agreement attaches to the learner’s current authenticated round. Pairing is not a journal event. Cash, original starting balance, units, basis, realized results, fills, receipts, valuations and previous rule revisions stay in place. Current eligible marks determine unrealized results. A new round alone receives the proposed starting balance. The guardian sees active-round financial data and recent transactions including pre-link history, never private notes or reasons. [Walkthrough](ACCOUNT_FAMILY.md) · [Request contracts](FAMILY_API.md)

The same registered markets, freshness deadlines, decimal policies, simulation and confirmation transaction apply. The server tests whole cents using the engine for the largest permitted alternative. Approval can cover specified purchase-size or allocation breaches once, within the approved maximum and 24 hours, after a new preview. No reservation, auto-fill or override of excluded assets, pauses, missing marks, cash or unit checks. A successful fill records the approval ID; failure rolls back consumption. Ordinary trades can continue while waiting.

The guardian controls prospective limits, pause, reviewed resume and reset. A complete valuation at the loss threshold latches purchases, including on acceptance. Eligible sales continue; price recovery alone is insufficient. A reset archives holdings and starts a separate round under the agreement. Either participant may unlink, archiving the round for its owner. Reset and unlink cancel open requests and approvals. Guest and historical RAY practice remain separate.

## Phase 4 · Original solo implementation record

Inspection build, December 14, 2026. The approved Phase 3 starting point is `checkpoint/phase-3-approved` (`5400f8615f2b84da7cf86f1342be5eca237e75c2`). A WIP checkpoint `a4e9b31` was already at the tip of `work/fledge-integration` on resumption. Compare the working tree with the **Phase 3 tag** to review the whole feature. No Phase 4 schema migration is needed.

## Try it locally

The Learn [allocation challenge](MARKET_MISSIONS.md) uses two independent historical examples. Its simulated amounts, dates and decisions never enter solo previews, receipts, balances, eligibility or approvals. XP comes from knowledge checks only.

1. On the configured development installation, use `pnpm db:start`, `pnpm build`, `pnpm start`, then `pnpm dev:web` in a second terminal. Open **[Portfolio](http://localhost:5173/portfolio)**. Use `localhost` even if Vite advertises a numeric address. The development origin is checked on account changes; guest records stay with their original browser origin.
2. Start a $25 guest round. Open [SOL](http://localhost:5173/explore/solana), enter $5, choose a reason, then review. Inspect the provider update, retrieval, proposed units, price, rules and cash. Cancel once and verify no transaction. Review again and explicitly confirm. Expect $20 cash, a fractional holding and one receipt. Reload. Sell all to close the exact remaining units.
3. [Create a disposable account](http://localhost:5173/sign-up), return to Portfolio and start at $100. Buy BTC twice at separate reviews. Check aggregate units, remaining cost, average cost and receipts. Sell part by USD, then use **Sell all**. Inspect exact cash and receipt amounts as well as the rounded summaries. The current market value can change between checks.
4. Set a 15% per-asset cap. On a cash-only $100 round a $20 buy is blocked. Pause buys, inspect eligible sales, then review and confirm resume. Reset to $50. Expand the previous round to check cash, original holdings and receipts. Reset preserves rules and does not sell anything.
5. Reload, sign out at [Account](http://localhost:5173/account), check the guest round, and sign in again. A second account starts independently. Test concurrent reviews using two independent browser profiles. When a confirmation response is interrupted, use **Retry original request** in the original profile. A successful retry returns the stored receipt. A new preview requires a fresh decision.
6. [Market Replay](http://localhost:5173/replay) and [guided RAY](http://localhost:5173/replay/guided/raydium) use historical scenarios separate from these holdings. Check [Learn](http://localhost:5173/learn) and [Your notebook](http://localhost:5173/your-space) for learning progress. Trading awards no XP.

## Market capability

The catalog has 33 assets, of which 29 crypto markets support practice after explicit database registration. The 24 additions supplied fresh USD quotes with advancing update times in live checks. `GET /api/v1/instruments` describes registrations; `/:id/price` applies per-observation checks. `GET /api/v1/instruments/quotes?ids=…` returns eligible valuation marks for distinct registered IDs and omits missing or stale data. A configured provider or a successful readiness response cannot authorize a trade.

| Instrument | Current USD basis | Browse / Replay Lab | Valuation and fills |
| --- | --- | --- | --- |
| BTC `bitcoin` | CoinGecko coin-wide BTC; no wrapped mint | Yes / yes | Eligible when fresh |
| ETH `ethereum` | CoinGecko coin-wide ETH; no wrapped mint | Yes / yes | Eligible when fresh |
| SOL `solana` | Native SOL; no SPL or wrapped substitute | Yes / yes | Eligible when fresh |
| JUP `jupiter-exchange-solana` | Solana aggregate, exact `JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN` | Yes / yes | Eligible when fresh |
| RAY `raydium` | Solana aggregate, exact `4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R` | Yes / yes, plus guided replay | Eligible when fresh |
| 22 new Solana protocol tokens, from JTO and ORCA to ACS and AUDIO | Solana aggregate, exact [registered mint](../packages/contracts/src/market.ts) per asset | Yes / yes, fixed USDC pools | Eligible when registered and fresh |
| LINK `chainlink`, DOGE `dogecoin` | CoinGecko coin-wide USD, no wrapped substitute | Yes / yes, daily coin samples | Eligible when registered and fresh |
| TSLAX `tesla-xstock` | Tokenized equity exposure, unverified adjustment basis | Yes / no | Blocked |
| NVDAX `nvidia-xstock` | Tokenized equity exposure, unverified adjustment basis | Yes / no | Blocked |
| AAPLX `apple-xstock` | Tokenized equity exposure, unverified adjustment basis | Yes / no | Blocked |
| AMZNX `amazon-xstock` | Tokenized equity exposure, unverified adjustment basis | Yes / no | Blocked |

BTC, ETH, SOL, LINK and DOGE use `/simple/price`; the 24 Solana protocol tokens use `/simple/token_price/solana` with exact-case mints. Both request full precision and `last_updated_at`. One portfolio read can use a single batch per feed. History, pool prices and last-trade times cannot substitute for missing current updates. All four xStocks are browse-only pending verified unit changes, splits, dividends and other corporate actions. [CoinGecko attribution](https://www.coingecko.com/en/api) appears with market data.

`cg-aggregate-usd-v1` requires positive bounded USD, an exact registered identity and unit version, provider age **under 90s**, retrieval age **under 60s**, and provider update no later than retrieval, which cannot be in the future. The 20s price cache does not extend either clock. Reviews expire at the earliest of 30s from creation or either freshness deadline. Confirmation revalidates the accepted facts and current marks; a changed mark can block a rule check but never silently reprice the order. A complete valuation needs every nonzero holding. Missing coverage suppresses totals and returns, blocks buys and preserves existing loss pauses. An independently eligible sale remains possible.

### Activate paper markets

Deploy the matching API and web revisions. In the **Render backend shell**, from the repository root with the deployed build and production database configured, run:

```sh
pnpm db:migrate
pnpm --filter @fledge/api exec ts-node --project tsconfig.tools.json scripts/approve-paper.ts --approved-new-24
```

The migration seeds missing assets as disabled. The [approval command](../apps/api/scripts/approve-paper.ts) enables the 24 new crypto markets together and preserves the original five approvals. On a fresh database, opt in to those original five separately with the same command using `--approved-five`. Confirm that `/api/v1/instruments` reports 29 enabled markets when both sets are registered. Registration changes take effect without restarting the API; refresh Markets to see them.

## Accounting and audit findings

[Shared engine](../packages/simulation-core/src/index.ts) · [policy](../packages/simulation-core/src/practice.ts) · [wire contracts](../packages/contracts/src/index.ts) · [PostgreSQL writer](../apps/api/src/modules/trading/trading.service.ts) · [round lifecycle](../apps/api/src/modules/rounds/rounds.service.ts)

`paper-usd-exact-close-v1` accepts $0.01–$1,000,000 with at most two fractional digits. Prices are positive, ≤ $1,000,000 with up to 30 decimal places. Positions hold up to 10 billion units. Percentage limits allow at most two decimal places up to 100%. Amounts travel as decimal strings, use 160 significant digits in the engine and unscaled `NUMERIC` in PostgreSQL. UI rounding never determines execution or allocation.

| Audit finding | Implemented behavior |
| --- | --- |
| A one-cent buy at $3 could not be closed by a cent-floor sale. | Buy units round down to 18 places; partial-sale units round up. An explicit full close quotes all units × accepted price, including sub-cent proceeds and notional above the manual input cap. It clears every last unit and all remaining basis. |
| Repeating averages and percentages could exceed the wire format. | Bound only derived ratios to 64 decimal places, half-even. Compare exact cross-products for limits. Use remaining weighted basis ÷ held units for average cost. Remove proportional basis rounded down to 48 decimal places on partial sales. |
| Post-fill losses, incomplete marks or a changed source could invalidate controls. | Evaluate a complete valuation before and after a fill; latch a reached loss threshold, including at equality. A later price recovery does not resume buys. Confirming resume checks the reviewed threshold. Compare source, unit, network, mint and registration again after provider I/O. |
| Concurrent actions could depend on obsolete holdings or duplicate a request. | Fetch outside locks; lock learner, round, preview, ordered positions and applicable registration state; check versions, expiry, cash, units, rules and pause. Atomically persist fill, journal delta, position, cash, private content, consumed preview and idempotency result. An interrupted or lock-timeout retry keeps the same key. A committed retry wins even during a price outage. |
| Old receipts, previous policy observations and private content need distinct handling. | Read newest-first pages without changing the default oldest-first API order. Preserve earlier observation shapes only in history. Archive without marking holdings as sold. Reasons and notes persist separately from financial receipts. No linked guardian can issue a trade on the learner’s behalf. |
| Repeated refreshes consumed the shared request budget. | Version-checked observations return the portfolio after fills. Render complete financial receipts already in history. Coalesce duplicate reads, skip repeated cash-only valuation writes and suspend timed refresh while hidden. The 60/IP/min and 120/account/min limits still apply. |

Residual = USD amount − units × accepted price. Purchase basis is actual cash spent; realized result is sale proceeds − basis removed. Current unrealized result is holdings value − remaining basis. For complete coverage, realized + unrealized = cash + holdings value − starting cash. Round return divides that difference by starting cash. No fees, spread, slippage, deposits, withdrawals or wallets are modeled.

### Deterministic financial checks

| Case | Input | Verified result |
| --- | --- | --- |
| A | $100 start; buy $10 at $5 | 2 units, $90 cash, $100 total, $0 change |
| B | Add $20 at $10; sell $8 at $8 | Before sale: 4 units, $7.50 average. After: 3 units, $78 cash, $22.50 basis, +$0.50 realized, +$1.50 unrealized, $102 total (+2%) |
| C | Close those 3 at $6 | $18 proceeds, $96 cash, zero units and basis, −$4 cumulative realized |
| D | 25% cap, $20 then $5 at $5 | Equality accepted; $5.01 instead rejected; appreciation can block another buy without forcing a sale |
| E | $50 bought at $5 marked at $4; $10 threshold | $90 total latches pause. Recovery to $95 does not resume. An eligible close can still settle at $95 cash. |
| F | Buy $0.01 at $3 then sell all at $3 | 0.003333333333333333 units, $0.009999999999999999 proceeds, $99.999999999999999999 final cash and no stranded basis |

The [seeded test](../packages/simulation-core/test/practice.spec.ts) reconstructs quantities, basis, realized results and cash independently with scaled integers after 600 operations. [PostgreSQL checks](../apps/api/test/trading.integration.spec.ts) also reconstruct journal, positions and results from fills, inject a rollback, exercise concurrent writers, and use mocked transport to test real-policy sub-cent settlement and late revocation. These are deterministic checks, separate from observed provider prices.

## Persistence and boundaries

- Signed-in portfolios are owner-scoped PostgreSQL records. The session cookie authenticates the owner. `X-Practice-Account` only rejects a stale tab's mismatched practice request. Identity changes invalidate prior reads and drafts. Signed-in confirmation reserves an account-specific preview, round and key under Web Locks in browser storage. Recovery is explicit; the pair contains no note or session credential. Lifecycle retries reuse their original command while the owning client is mounted. After a reload check the persisted round before initiating a new change.
- Guest rounds use `fledge.guest-practice.v1` in IndexedDB, including an atomic read/modify/write transaction across tabs, private reasons and up to 100 saved valuation checks per round. Site data is device- and origin-specific. Private browsing, storage restrictions, clearing data or device loss can remove it. There is no automatic migration, merge or cross-device guest sync.
- No continuous performance curve is implied by saved observations. Missing periods remain gaps. Historical replay, family lesson state, account XP and notebook flows have separate storage and permissions.

## Inspection evidence · December 14

**Provider-backed Chrome checks, disposable profiles:** Guest SOL buy, reload, full close and archive generated no signed-in practice requests. Signed-in BTC buys of $10 and $5, ETH buy of $10, $4 BTC reduction and exact BTC close produced five receipts. The closing proceeds were $10.999999999999912538598909142608 and the restored balance was $89.999999999999912538598909142608 with ETH still held. Preview and receipt terms matched. Private buy text was absent from the financial responses. After the request reductions this run used 49 API calls through saved history; the harness respected the rate window between stages. A later ETH quote timed out. The controls were verified separately with RAY.

- Two signed-in Chrome contexts reviewed $20 of RAY against one $25 round at $1.105529812898866. One 201 and one 409 left both showing $5 cash and one receipt. A 75% cap rejected another buy. Manual pause, reviewed resume and reset to $50 preserved the old RAY holding and receipt in its archive.
- A JUP buy at $0.20085386217511966 committed before the test dropped its response. A second tab could not replace the pending confirmation. Reload and explicit retry sent the original preview/key and recovered the identical receipt: one fill, $90 cash. Switching among a $25 guest, that learner and a second $50 account kept balances and histories separate.
- Guided RAY, all five historical Lab instruments, custom scenarios, invalid amounts, keyboard chart interaction and return links passed in Chrome. The comparative screenshots used display-only market fixtures. Of 29 before/after viewport comparisons at 320, 390, 768, 1366 and 1440 CSS pixels, 11 were byte-identical and 18 differed. The review covered navigation, Pip, the replacement of example balances, price status, notebook copy and narrow reflow. Keyboard checks verified a custom $34.56 start, rejection of $0.001, drawer focus return, reduced motion, unavailable quote handling and all three blocked xStocks.

**Checks at handoff:** typecheck, lint, build and `git diff --check` passed. Jest: 189 passed; web: 68 passed. Targeted PostgreSQL trading: 35 passed. The full integration rerun was backgrounded; standalone E2E had not been rerun at handoff. The production build warned about a 597 kB minified main chunk. Provider availability varies, and the shared request limit still applies.

**Local screenshots:** in `%LOCALAPPDATA%\Temp\opencode`, see `fledge-p3-p4-before-desktop.png`, `fledge-p3-p4-after-desktop.png`, the matching `-phone.png` pair, `fledge-p4-review-1440.png`, `fledge-p4-history.png`, `fledge-p4-guest-phone.png`, `fledge-p4-race-conflict.png`, `fledge-p4-recovery.png`, `fledge-p4-reset.png` and `fledge-p4-unavailable-320.png`. These are local inspection captures, not bundled app assets.
