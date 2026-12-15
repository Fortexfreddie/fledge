# Fledge — Software Requirements Specification

**Version:** 0.1 — first draft  
**Date:** December 5, 2026  
**Status:** Agreed product scope; data validation and implementation parameters remain open  
**Tagline:** Room to learn. Freedom to grow.

## 1. Purpose and document boundaries

This document records the MVP requirements agreed during product planning. It describes what Fledge must do and how its behavior can be checked. It does not choose a technology stack, authentication provider, visual style, wireframes, or delivery roadmap.

Requirements marked **must** are part of the planned MVP. The candidate asset catalog is subject to the validation gates in Section 10. An open parameter is not an implemented or verified feature, and no placeholder value should silently become a product decision.

### Relationship to the proposal

[PROJECT_PROPOSAL.md](PROJECT_PROPOSAL.md) records the earlier product vision. This SRS captures later approved refinements:

- Teenagers are the design audience, not an age-based eligibility restriction. There is no age question or age gate.
- Anyone can begin as a solo learner; guardian pairing is optional.
- The catalog is stock-focused but also includes familiar crypto and Solana ecosystem tokens. BTC and ETH are not presented as Solana-native assets.
- Practice cash is virtual USD, not an actual or simulated USDC token holding.
- The starter rules are an asset allowlist, maximum buy amount, maximum allocation per asset, and an optional loss pause. Daily trading/frequency limits were discussed as possibilities but are not part of this agreed starter set.

The proposal has not been rewritten as part of creating this document.

## 2. Product definition and scope

### 2.1 Problem and intended outcome

New learners can encounter investing as disconnected theory or as market activity they do not yet understand. Families may want a middle ground: practical experience without real capital at risk, with room for independent decisions and optional guidance.

Fledge provides a paper portfolio driven by real market data. It helps learners practice buying, selling, understanding allocation, and reviewing decisions. In guided practice, learners act independently within guardian-set rules and ask for an exception at a boundary.

This is a product hypothesis, not a proven claim of demand, improved financial outcomes, or readiness for real investing. Research with learners and families is still needed.

### 2.2 Audience

The primary design audience is teenagers, with approximately ages 13–17 as a working design persona. This is not a collected, verified, or enforced age range. The practice experience is open to other learners as well, subject to applicable service and privacy requirements.

Not collecting age does not remove child-privacy obligations. An accepted invitation establishes app permissions, not proof of age, identity, or legal guardianship. Use fictional profiles for the hackathon demonstration; real-user release and research involving minors need a separate privacy review.

### 2.3 Included in the MVP

- Guest-first solo practice, with device-local progress saving.
- Optional sign-in, persistent progress, cross-device restoration, and migration of guest history.
- An editable $100 starting practice balance, including smaller $25 and $50 options.
- A small, stock-focused mixed catalog with CoinGecko-backed market data.
- Fractional simulated buys and sells entered in virtual USD.
- A short reason prompt on every buy and an optional private note.
- Cash, holdings, allocation, average cost, trade history, and realized/unrealized gains and losses.
- Optional pairing with one primary guardian; a guardian may guide multiple separate learners.
- Guardian/self-set practice rules, specific exception requests, an optional loss pause, and preserved practice rounds.
- A private-by-default, in-app weekly learning recap and optional reflection.
- Clear handling of missing/stale prices, failed actions, and repeated submissions.

### 2.4 Excluded from the MVP

- Real funds, deposits, withdrawals, custody, brokerage, or real market execution.
- Wallet connection, Mainnet transactions, Devnet transactions, test tokens, or swaps.
- Leverage, borrowing, short selling, derivatives, and advanced learning scenarios. These are possible later learning topics, not implemented starter features.
- Limit orders, automated strategies, or automatic execution following guardian approval.
- Modeled trading fees, bid/ask spread, slippage, market impact, or tax reporting.
- Mid-round user-added practice cash or transferring practice profits to a guardian.
- Multiple simultaneous guardians for one learner, family-shared portfolios, or sibling access to each other's accounts.
- Public portfolios, rankings, social trading feeds, trading streaks, or rewards based on trading frequency or returns.
- Scheduled recap emails or push notifications. The MVP's recap and request updates are available in-app.
- A large unrestricted asset catalog, personalized investment recommendations, or claims that simulation results predict real performance.

## 3. Actors, permissions, and domain terms

### 3.1 Actors

| Actor | Practice trading | Rules and round management | Access |
| --- | --- | --- | --- |
| Guest solo learner | Places their own simulated buys and sells | Manages self-set rules and own practice rounds | Own locally saved portfolio, history, reasons, and reflections |
| Signed-in solo learner | Same starter experience as a guest | Manages self-set rules and own practice rounds | Own persistent progress across devices |
| Signed-in guided learner | Places their own trades within current guardian rules | Can request exceptions; cannot independently change guardian-set limits or resume a guardian-paused round | Own portfolio and private learning content; may explicitly share individual learning content |
| Signed-in primary guardian | Cannot place trades on a learner's behalf | Proposes/manages rules, decides requests, reviews loss pauses, and manages guided round resets | Linked learners' portfolios, trade histories, rules, and requests; private reasons/reflections only when deliberately shared |

A guardian may guide multiple learners without an arbitrary small family-size cap. This does not promise unlimited storage or throughput; reasonable abuse/resource controls may be applied. Every learner has separate balances, rounds, rules, requests, and privacy permissions.

### 3.2 Terms

- **Practice round:** a distinct simulation with its own starting cash, positions, trade history, performance, and rules. A new round does not erase the old one.
- **Active round:** the selected round in which the learner is currently practicing. New buys may be paused; eligible sells remain possible.
- **Archived round:** a preserved, read-only trading record. Archiving is not a market sale and must not invent a closing trade or realized profit.
- **Paper trade / simulated fill:** a Fledge bookkeeping event at an accepted reference price, not an exchange execution or blockchain transaction.
- **Reference price:** identified CoinGecko market data used for the simulation, with its source, pricing basis, and available timestamps.
- **Guided practice:** a voluntarily linked round governed by the accepted guardian permissions. It does not control a person's activity outside that round or outside Fledge.
- **Exception:** a narrowly scoped, one-time permission for identified buy-rule breaches; not a new account balance or blanket trading permission.
- **Loss pause:** a latched pause on new buys after a configured practice-loss threshold; it does not liquidate holdings.

## 4. Candidate catalog and market-data dependencies

### 4.1 Candidate assets

The eight original assets below are retained in the 33-asset catalog. The expansion adds 22 Solana protocol tokens, the coin-wide LINK and DOGE references, and the browse-only AMZNX tokenized equity exposure. Exact IDs and mints are defined in the [market contract](../packages/contracts/src/market.ts); authenticated coverage and trade eligibility are recorded in [market validation](MARKET_DATA_VALIDATION.md) and [paper trading](PAPER_TRADING.md#market-capability).

| Asset | Learner-facing classification | CoinGecko API ID | Solana mint, where applicable |
| --- | --- | --- | --- |
| Tesla xStock — TSLAX | Tokenized equity exposure, not Tesla shares | `tesla-xstock` | `XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB` |
| NVIDIA xStock — NVDAX | Tokenized equity exposure, not NVIDIA shares | `nvidia-xstock` | `Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh` |
| Apple xStock — AAPLX | Tokenized equity exposure, not Apple shares | `apple-xstock` | `XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp` |
| Bitcoin — BTC | Crypto market-reference exposure | `bitcoin` | Not applicable; no Solana-wrapped BTC is selected |
| Ethereum — ETH | Crypto market-reference exposure | `ethereum` | Not applicable; no Solana-wrapped ETH is selected |
| Solana — SOL | Native Solana asset, simulated exposure | `solana` | Native SOL has no SPL mint; any wrapped-SOL source must be identified separately |
| Jupiter — JUP | Solana ecosystem protocol token, not stock | `jupiter-exchange-solana` | `JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN` |
| Raydium — RAY | Solana ecosystem protocol token, not stock | `raydium` | `4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R` |

Solana mint-specific pricing/history for the equity-linked and protocol tokens is intended to make Solana data central to the experience, not decorative. Standard CoinGecko coin data is appropriate for the selected BTC/ETH market references. A coin-wide aggregate, a Solana pool price, a wrapped asset, and an underlying stock price must not silently substitute for one another.

The exact feed and unit basis for each instrument must be validated before trading is enabled. A failed validation requires a reviewed scope/source decision, not an invented price or an undisclosed fallback.

### 4.2 External dependencies

- CoinGecko API access and sufficient quotas for selected price/history endpoints.
- Verified asset IDs and, for Solana tokens, exact mint addresses; ticker text alone is not authoritative.
- Stable, documented pricing/unit conventions, including any corporate actions or rebases.
- Device-local persistence for guests and authenticated private persistence for signed-in accounts. Implementation choices are recorded separately in [the architecture](BACKEND_ARCHITECTURE.md) and [authentication design](AUTHENTICATION.md); they do not change the guest-first requirement.

The hackathon listing offers complimentary Analyst access through December 31, 2026, with a claim deadline of December 12, 2026, 23:59 UTC. The key must actually be obtained and tested. Continued service after complimentary access ends requires an access plan; free access is not assumed to be permanent.

## 5. Agreed user workflows

These are behavioral flows, not wireframes or visual-design choices.

| Workflow | Main path | Related requirements |
| --- | --- | --- |
| WF-01 — Solo practice | Start as guest → choose practice balance → explore assets → give a buy reason → preview/confirm a simulated trade → review history/recap → optionally sign in | ENT, DAT, TRD, ACC, LRN, REC, MIG |
| WF-02 — Guardian pairing | Guardian signs in and creates an invitation → learner signs in/migrates if needed → reviews guardian, proposed rules, and visibility → accepts → continues existing practice under the new rules | LNK, RUL, PRV, MIG |
| WF-03 — Simulated trade | Choose asset/action → enter virtual USD → provide reason on buys → inspect price/time/units → validate funds, data, and rules → confirm → receive a recorded simulated fill | DAT, TRD, ACC, RUL |
| WF-04 — Rule exception | Buy is blocked with an explanation → learner sends optional request message → guardian approves once, changes future rules, or declines → learner returns to a refreshed preview → confirms if still eligible | REQ, RUL, PAU |
| WF-05 — Loss pause and reset | Complete valid valuation reaches loss threshold → new buys pause → learner/guardian reviews → owner leaves paused, revises controls and resumes, or starts a new round → old history remains preserved | DAT, PAU, RND |
| WF-06 — Weekly recap | Open past-seven-days/partial-round recap → review available changes and trades → revisit own buy reasons → optionally reflect or deliberately share learning content | REC, LRN, PRV |
| WF-07 — Guest migration | Choose sign-in → review data to save → authenticate → import without changing historical facts → resolve existing-round selection explicitly → verify success → restore on other devices | MIG, PRV, NFR |

## 6. Functional requirements

### 6.1 Entry and initial setup

| ID | Requirement |
| --- | --- |
| ENT-01 | A learner must be able to start solo practice without signing in, providing an email, answering an age question, connecting a wallet, or pairing with a guardian. Teen-focused copy must not imply that actual age/guardianship has been verified. |
| ENT-02 | Fledge must offer an editable $100 virtual starting balance and smaller $25/$50 choices. Starting balances must be valid positive amounts. The learner chooses for solo practice; the guardian manages the starting balance of a new guided round. Existing balances must not be silently overwritten during pairing. |
| ENT-03 | Guest cash, holdings, round history, rules, buy reasons, and reflections must survive normal refresh/reopening on the same browser/device. Explain that clearing browser storage, using private browsing, or losing the device may lose unsynced progress; guest history does not automatically sync to another device. |
| ENT-04 | Starter practice must be cash-only: no negative cash, borrowed funds, short positions, leverage, or derivatives. All balances and gains must be identified as practice values with no cash redemption. |

### 6.2 Catalog, prices, and historical data

| ID | Requirement |
| --- | --- |
| DAT-01 | The catalog must distinguish equity-linked tokens, protocol tokens, and ordinary crypto market references. Tokenized instruments must not be labeled as direct ownership of underlying shares. Include relevant instrument/issuer and eligibility caveats without suggesting actual purchases are available through Fledge. |
| DAT-02 | An instrument must be identified by its verified CoinGecko ID and, when pricing a Solana token, its exact mint and selected source. Lookalike names/tickers must not cause another token's data to be used. |
| DAT-03 | Every reference-price display/preview must expose its freshness with truthful timestamps. Record source market/update time when supplied and retrieval time separately; do not call a retrieval timestamp the time of the market's last trade. Freshness acceptance criteria are pending OPEN-03. |
| DAT-04 | Missing, invalid, or stale prices must prevent new fills for the affected asset. Eligible cached data may be used only under the agreed freshness policy. An upstream failure must never become a fabricated price, zero value, or successful trade. |
| DAT-05 | If any required holding price is missing/stale, show an incomplete or explicitly last-known valuation instead of presenting it as a complete current total. Block new buys when allocation or loss checks cannot be completed reliably. A sell of an existing holding may still proceed when its own price, units, and accounting are valid. |
| DAT-06 | Incomplete valuations must not trigger a loss pause or manufacture performance changes. A previously active loss pause stays active even if subsequent data is missing. |
| DAT-07 | Historical charts must use actual available history for the selected instrument/source. Show limited coverage, gaps, or unavailable history honestly. Do not invent candles, extend portfolio history before the learner started, or silently switch instrument/unit basis to fill gaps. |
| DAT-08 | Pricing, units, cost basis, valuation, and history must remain consistent through any supported split/rebase/normalization. Do not rewrite original fills or show an adjustment as trading profit/loss. Until an affected instrument's adjustment handling is validated, block affected fills and flag unreliable valuation/performance rather than invent results. See OPEN-02. |
| DAT-09 | CoinGecko attribution must appear wherever its data is shown, following the attribution guide. No API credentials may appear in public documents, source control, screenshots, client bundles, or shared demo output. |

### 6.3 Simulated buys, sells, and receipts

| ID | Requirement |
| --- | --- |
| TRD-01 | Learners must enter buys and sells in virtual USD; Fledge calculates fractional units using the accepted reference price. Inputs must be positive valid amounts within supported precision. No amount may exceed available cash for a buy or held units for a sell. |
| TRD-02 | Every buy must include a lightweight reason choice, with an optional free-text note. It is not a quiz or performance grade. Cancellation must not require completing a reason, and sell actions do not require a buy-reason prompt. |
| TRD-03 | Before confirmation, show the selected instrument, buy/sell action, virtual USD amount, fractional units, reference price/time, resulting practice cash, relevant rule outcomes, and the fact that the fill is simulated with no modeled fees or slippage. Previewing/requesting approval must not create a position or completed trade. |
| TRD-04 | At fill confirmation, validate data eligibility, cash/holdings, current permissions, applicable rule changes, pause state, and any one-time exception. Fill at the price the learner has accepted in a still-valid preview; if that preview must be refreshed, require confirmation of the updated preview rather than silently changing the price. |
| TRD-05 | A rule breach must explain the affected rule and allow editing or cancelling the buy. A guided learner may request an exception. A solo learner may adjust their own rules; no guardian approval is fabricated for solo use. |
| TRD-06 | Successful fills must update cash, units, accounting, trade history, and any consumed exception together. A failure must not partially debit cash, change positions, record a completed trade, or consume an approval. Repeated submissions/retries must not create duplicate fills or overspend a balance. |
| TRD-07 | Each completed fill must have a distinct receipt/history reference recording round, instrument/source, action, virtual USD amount, units, accepted reference price, available price timestamps, simulated fill time, and any applied exception. Preserve original fill facts; later price refreshes must not reprice past trades. Private buy content must not leak through receipts visible to guardians. |

### 6.4 Portfolio accounting

| ID | Requirement |
| --- | --- |
| ACC-01 | Portfolio value must equal virtual USD cash plus the value of current holdings using eligible prices on a consistent unit basis. Buying shifts value from cash to holdings; the spend itself is not a loss. Virtual cash is not USDC and must not fluctuate with USDC's market price. |
| ACC-02 | Repeated buys must use weighted-average purchase cost for learning/accounting. A partial sale removes the corresponding average-cost basis from the position; the remaining units retain their average cost, subject to validated adjustments. This is not a tax-reporting claim. |
| ACC-03 | Show realized gains/losses on sold units separately from unrealized gains/losses on remaining holdings, with plain-language explanations. Costs excluded by the simulation must remain disclosed. |
| ACC-04 | Round gain/loss and percentage return must be measured against that round's starting cash. No user-added top-ups are allowed mid-round. New rounds, migration, pairing, and archiving must not be counted as investment returns. Do not present returns as current when valuation is incomplete or inconsistent. |

For a complete, valid valuation with no modeled fees:

- **Holding value:** held units multiplied by the applicable current reference price.
- **Total value:** practice cash plus all holding values.
- **Round gain/loss:** total value minus round starting cash.
- **Round return:** round gain/loss divided by starting cash, expressed as a percentage.
- **Unrealized gain/loss:** current holding value minus the remaining cost basis.
- **Realized gain/loss:** virtual sale proceeds minus the cost basis of the sold units.

Numerical precision/rounding must be settled under OPEN-05. Recorded money/units must reconcile; display rounding must not create spendable cash or phantom units.

### 6.5 Practice rules

| ID | Requirement |
| --- | --- |
| RUL-01 | Solo learners own their self-set rules. For guided practice, only the linked primary guardian may change guardian-set limits or approve exceptions. Rules must be per learner/round, visible to the learner, and enforced beyond merely hiding interface controls. Fledge must not describe a particular limit as scientifically proven safe. |
| RUL-02 | An allowed-asset rule must restrict new buys by verified instrument identity. Removing an asset from the list must not delete an existing holding or prevent an otherwise valid sell of it. |
| RUL-03 | A maximum buy amount must apply to the virtual USD amount of each buy, not sells. An amount equal to the limit is allowed; an amount above it needs a scoped exception or rule change. The limit cannot override available cash. |
| RUL-04 | A maximum asset allocation must be evaluated after the proposed buy against total portfolio value, including unspent cash and all holdings. Price movement above the cap must not force a sale; block further buys of that asset unless appropriately approved. Other eligible assets remain available subject to their own checks. |
| RUL-05 | Rule changes apply going forward and must be visible to the learner. They must not rewrite past fills, force sales, reset balances, or automatically execute pending requests. Recheck current rules when confirming a trade; approval for one breach must not silently override other rules or a loss pause. |

Example: with $100 total value and no fees, a $20 purchase is a 20% position even if it is the only holding. A proposed $10 additional buy would make it 30% if prices were unchanged, crossing a 25% cap.

### 6.6 Invitations and guardian pairing

| ID | Requirement |
| --- | --- |
| LNK-01 | A signed-in guardian can create a private, single-use invitation valid for 72 hours. The learner must sign in to complete pairing. Expired, cancelled, already-used or unauthorized invitations cannot create a link. Guest-data migration remains a separate requirement; no guest data is automatically attached. |
| LNK-02 | Before accepting, the learner must see who they are linking with, the proposed practice rules, and what the guardian will be allowed to see. Access/rules activate only after explicit acceptance. Invitation possession alone must not grant access to the learner's data. |
| LNK-03 | A learner must have no more than one active primary guardian. One guardian may manage multiple separately linked learners without combining portfolios, budgets, or approvals. Accepting a new invitation must not silently replace an existing guardian. |
| LNK-04 | Pairing an existing solo learner must preserve their round, starting balance, holdings, and trade history. Accepted rules apply going forward, including a loss pause if its threshold is already reached by a valid valuation. No forced sale or new funding is created by pairing. |
| LNK-05 | Guardians must be able to select an individual linked learner to review/manage their own permitted data. No learner may browse siblings' profiles through the shared guardian, and no unrelated guardian may access them. Guardians cannot place trades on a learner's behalf. |

### 6.7 Buy-rule exception requests

| ID | Requirement |
| --- | --- |
| REQ-01 | A guided learner must be able to request an exception for a blocked buy, identifying the asset, proposed maximum virtual spend, affected rules, and resulting allocation where calculable. An optional request message is separate from private buy reasons; those reasons/notes must not be attached automatically. |
| REQ-02 | The linked guardian must be able to approve once, revise rules for future buys, or decline with an optional explanation. Approval is bounded to that learner, instrument, round, maximum spend, and identified rule breaches. Changing a rule or approving a request must not execute a trade. |
| REQ-03 | A learner must be able to see the in-app response, cancel a pending request, and continue other permitted trades while waiting. A pending/approved request does not guarantee that cash, holdings, prices, or eligibility will still be unchanged when used. |
| REQ-04 | Before using approval, refresh/revalidate the preview and obtain learner confirmation. Insufficient cash, insufficient units, invalid prices, other unapproved rule breaches, and an active loss pause remain blockers. A larger buy or different asset/round requires separate authorization. |
| REQ-05 | A successful approved fill consumes the permission once; retries cannot reuse it for another fill. Ending the round or unlinking cancels outstanding requests and approvals. Every agreement revision invalidates them. Only maximum purchase and allocation breaches can be covered, when enabled. |

### 6.8 Optional loss pause

| ID | Requirement |
| --- | --- |
| PAU-01 | A configured loss threshold must be measured in virtual USD from the round's starting value to a complete current portfolio value, including cash and realized/unrealized results. Reaching or exceeding the threshold pauses new buys. For example, a $100 start, $90 current value, and $10 threshold triggers the pause. |
| PAU-02 | The pause must remain active until explicitly reviewed/resumed, even if prices recover. Do not force liquidation, automatically refill cash, or block an otherwise valid reduction/sale of held units. Clearly explain the pause without blame or prompts to win losses back. |
| PAU-03 | In guided practice, the guardian may leave the round paused, explicitly change/disable the threshold and resume under valid rules, or start a fresh round. Solo learners manage their own pauses. Resumption must not restore losses or silently change the original performance baseline; an unchanged threshold that is still breached cannot be treated as cleared. |

### 6.9 Round reset and ending pairing

| ID | Requirement |
| --- | --- |
| RND-01 | Resetting must start a separate round with a selected starting balance and archive the previous round rather than overwrite its history. A solo learner manages solo resets; a guardian manages guided resets. No instant refill/reset may bypass the permissions of an active guided round. |
| RND-02 | An archived round must preserve its starting value, fills, holdings/accounting state, rules/history, and available valuation timestamps, without representing archiving as a sale. Keep its trading record read-only and separate from new-round returns. Archiving is not a promise of indefinite personal-data retention; see OPEN-06. |
| RND-03 | Either participant must be able to end an optional guardian connection after explicit confirmation. Both receive an in-app status update; guardian access is revoked, requests/unused approvals are cancelled, and the guided round is archived for the learner. Information already viewed/copied cannot be recalled. |
| RND-04 | After unlinking, the learner may start a new solo round or accept another guardian invitation. Other learners linked to the former guardian must be unaffected. Do not claim guardian controls prevent a learner from choosing a separate solo experience or using another service. |

### 6.10 Learning content and privacy

**7E/7F implementation note:** the [pilot](LEARNING_CURRICULUM.md) includes owner-pinned portfolio activities, a saved-evidence weekly recap, a recorded RAY allocation walkthrough and unscored chart studies. Account attempts and notes remain private/server-backed; guest financial records remain device-local. Portfolio/chart studies award zero XP and no learning-day credit. They do not authorize trades, infer missing valuations, expose private reasons to guardians or archive new provider histories. Migration, explicit sharing, provider retention permission and beginner comprehension remain distinct work or validation items.

| ID | Requirement |
| --- | --- |
| LRN-01 | Give short, beginner-readable explanations of practice cash, fractional units, allocation/concentration, average cost, realized/unrealized results, and tokenized exposure. Explain simulation limitations without presenting financial advice or guaranteed outcomes. |
| LRN-02 | Buy reasons, optional notes, and optional reflections must belong to the learner and remain private by default. Deliberate sharing must be scoped to the intended content and linked guardian; signing in, pairing, or viewing a recap is not consent to share all notes. |
| LRN-03 | The learning experience must not grade users on returns, reward frequent trading, or recommend trades to regain losses. Advanced topics may be noted as future direction but must not appear as working starter features. |

### 6.11 Weekly recap

| ID | Requirement |
| --- | --- |
| REC-01 | Provide an in-app recap for the preceding seven days within the current round, or its shorter available duration. Show the actual covered period and available portfolio value changes, cash/holdings, allocation, and simulated trades. Do not merge rounds, count starting cash as profit, or invent missing historical portfolio valuations. |
| REC-02 | Learners must be able to revisit their own buy reasons and optionally answer a brief reflection such as what surprised them or what they would do differently. Guardians see only the permitted financial/trade summary and explicitly shared learning content. |
| REC-03 | A recap must remain useful without trades and must not urge trading. Explain observed changes, not unsupported causes of market moves. Local guest recaps may use only genuinely saved local observations; background collection while the app is closed, email delivery, and push notifications are not assumed. |

### 6.12 Optional sign-in and migration

| ID | Requirement |
| --- | --- |
| MIG-01 | A guest must be able to choose sign-in for backup/cross-device progress or guardian linking. Show the portfolio, rounds, history, rules, reasons, and reflections that will be saved and the destination account before importing. No age question is introduced by migration. |
| MIG-02 | Migration must preserve original starting balances, quantities, reference prices/timestamps, fill times, history, and private content. Do not replay old trades at current market prices. Confirm persistent saving before replacing the guest session; on failure, retain the recoverable local data and permit a safe retry. |
| MIG-03 | If the account already has practice history, preserve the histories as separate rounds and require explicit selection of what to continue. Never silently merge balances/units or overwrite an account's history. A guided account's existing rules and pause/reset permissions still apply; an imported guest round must not bypass them. |
| MIG-04 | Repeating migration must not duplicate trades/rounds. Successfully saved progress must be restorable on another signed-in device, and account switching must not show or upload one person's private history into another account without explicit action. |

### 6.13 Data access boundaries

| ID | Requirement |
| --- | --- |
| PRV-01 | Portfolios, rules, histories, invitations, approvals, and learning content must be private by default. Only owners and explicitly linked guardians with the stated permissions may access them. Check permissions for reads and changes, not only navigation visibility. |
| PRV-02 | Guardian-visible trade history, receipts, requests, and recaps must omit private reason selections, notes, and reflections unless deliberately shared. Unlinking revokes in-app access; it does not promise to erase information a recipient already copied. |
| PRV-03 | Do not request age, date of birth, school, address, wallet details, or unnecessary personal data for practice. Authentication data requirements must be minimized and disclosed. The separately approved backend authentication stores normalized email, an Argon2id password hash, hashed session/reset tokens and expiry metadata; guest practice still needs no email or account. See [authentication design](AUTHENTICATION.md); retention/deletion and real-user release remain OPEN-06. |
| PRV-04 | Local/persistent saving limitations and sharing permissions must be explained clearly. Archiving through reset/unlink must not be described as deletion, nor should it preclude a future lawful deletion/retention policy. Exact retention/deletion rules remain OPEN-06. |

## 7. Non-functional requirements

| ID | Requirement and observable check |
| --- | --- |
| NFR-01 — Responsive use | All seven workflows must work on phone-sized and desktop browser layouts. No essential action may depend on hover or be inaccessible at narrow widths. This does not select a visual style or UI framework. |
| NFR-02 — Accessibility | Essential journeys must support keyboard navigation and readable labels/explanations. Gains, losses, rule breaches, and statuses must be communicated with text or other cues, not color alone. Verify manually with keyboard-only use and representative phone/desktop views. |
| NFR-03 — Transaction integrity | Fill confirmation, approval consumption, and migration must be safe under retries, repeated clicks, stale previews, and concurrent signed-in sessions. No duplicate fills, negative cash/units, or lost accepted history may result. Self-managed local guest data is not a tamper-proof financial record. |
| NFR-04 — Saving and recovery | Normal refresh/reopening must preserve successfully saved progress. Failed trade/migration actions must expose a clear recoverable status, never fake success. Signed-in data must restore across devices; guest-device storage limitations remain visible. |
| NFR-05 — Isolation and secrets | Attempts to access another learner's/private sibling data or change guardian controls without permission must fail outside the UI as well. Protect provider credentials and private session data; account switching/sign-out must not expose the prior account's private views. |
| NFR-06 — Provider failures and quotas | Handle rate limits and data outages without continuous retry loops, invented fallback values, or erasing history. Show loading/error/stale states and a safe retry path. Exact freshness/performance parameters depend on tested provider behavior, not arbitrary claims. |

## 8. Required information and invariants

These are logical record requirements, not a database schema or implementation design.

| Information | Required contents/boundaries |
| --- | --- |
| Learner profile and pairing | Ownership, persistence mode, active guardian permission where accepted; no age/DOB requirement |
| Practice round | Distinct identity, owner, initial virtual cash, round status, dates, selected rules, and separate performance |
| Instrument and reference snapshot | Verified ID/mint where relevant, source and unit basis, quoted USD price, retrieval time, available provider time, freshness/validity |
| Completed simulated fill | Distinct reference, round/asset, action, virtual amount, units, original accepted price/times, cost-basis effect, and any used exception |
| Reason or reflection | Learner ownership, linked trade/round as appropriate, content, and explicit sharing permissions separate from guardian-visible financial records |
| Rules and exception | Learner/round scope, current rule settings, identified breaches, requested/approved maximum spend, status, decision authority, and lifecycle/expiry once defined |
| Recap observations | Actual saved valuations/trades and their timestamps/coverage; no invented historical portfolio values |

The system must preserve these invariants:

1. Cash and held units cannot become negative through valid starter actions.
2. One action/retry cannot create multiple completed fills or consume permission twice.
3. Missing data is not zero value, a loss, or a successful trade.
4. Original fills remain historical facts; any validated corporate-action adjustment is separately traceable rather than a silent rewrite.
5. A new round is a new simulation, not a top-up or investment return in the previous one.
6. Pairing/migration cannot silently erase history, reveal notes, or grant broader authority.
7. Guardian permissions apply only to accepted linked practice; ending pairing revokes them.

## 9. Acceptance scenarios

The numbers below are deliberately hypothetical test fixtures, not claimed live CoinGecko prices or real market results. Test/demo histories must be labeled as simulated; do not fabricate live data or actual executions.

| ID | Scenario and expected result | Trace |
| --- | --- | --- |
| AC-01 | Start as a guest without age/email/wallet/pairing. Choose $25, $50, or an edited positive starting balance. Refresh: successfully saved round/history remains on that device. Explain unsynced storage limits. | ENT-01–04 |
| AC-02 | Open an equity-linked token and BTC/ETH references. Show correct instrument types, verified IDs/source, and attribution; do not label tokenized exposure as shares or BTC/ETH as selected Solana mints. | DAT-01–03, DAT-09 |
| AC-03 | From $100 cash, buy $10 at a fixture price of $5 after choosing a reason and accepting the preview. Record 2 units, $90 cash, and a receipt. Repeating the same confirmation must not repeat the fill. | TRD-01–07, NFR-03 |
| AC-04 | Reject a buy exceeding cash and a sell exceeding held units, with no ledger/history mutation. Guardian approval cannot make either valid. | ENT-04, TRD-01, TRD-04, REQ-04 |
| AC-05 | Buy 2 units at $5, then 2 at $10: $70 cash, 4 units, $7.50 average cost. At $8, sell 1 unit: $78 cash, 3 units, $0.50 realized gain, $22.50 remaining basis, $1.50 unrealized gain, $102 total value. | ACC-01–04 |
| AC-06 | With $100 total value and a 25% cap, a $20 buy is 20% and permitted; another $10 at unchanged prices would be 30% and is blocked. Equality at the limit is permitted. | RUL-03–04 |
| AC-07 | Price appreciation or a lowered cap leaves a holding over its limit. Do not force a sale; block additional buys of it without an exception. Permit eligible other assets and valid sells, including after allowlist removal. | RUL-02–05 |
| AC-08 | Remove the held asset's usable price. Mark valuation incomplete; do not value it at zero, fabricate a chart, or trigger a loss pause. Block affected fills and buys requiring incomplete allocation/loss checks. | DAT-04–07 |
| AC-09 | The source snapshot expires or rules change while a preview is open. Do not silently fill at another price or under stale authority. Refresh/revalidate and obtain confirmation where required. | TRD-03–04, RUL-05 |
| AC-10 | Guardian issues an invite; learner signs in and reviews rules/visibility before accepting. Existing holdings/budget survive. Reject invalid/reused invitations and any silent replacement of an existing guardian. | LNK-01–04, MIG-01–02 |
| AC-11 | One guardian links several learners. Rules, cash, rounds, and requests remain separate; siblings and unrelated accounts cannot view each other's data. The guardian cannot place a learner's trade. | LNK-03–05, PRV-01, NFR-05 |
| AC-12 | Learner requests an over-limit buy with an optional message. Guardian approves it once. Nothing trades automatically; learner receives a fresh preview and confirms. The exception only covers the approved asset/spend/rule breaches and is consumed once on success. | REQ-01–05, TRD-06 |
| AC-13 | Guardian declines or changes a future rule. The response is visible in-app; no automatic fill occurs. Private buy notes are not attached to the request or visible through the receipt/recap. | REQ-01–03, PRV-02 |
| AC-14 | A complete $100-start portfolio reaches $90 under a $10 threshold. New buys pause; valid sells remain possible. Recovery to $95 does not automatically resume, refill cash, or change the $100 baseline. | PAU-01–03, DAT-06 |
| AC-15 | Guardian resets a guided round after review. Preserve the old trading record read-only, create a separate chosen starting balance, cancel requests/unused approvals, and do not show the new cash as old-round profit. | RND-01–02, REQ-05, ACC-04 |
| AC-16 | Either participant unlinks with confirmation. Revoke guardian access and outstanding authority, archive the guided round for the learner, notify both in-app, and leave the guardian's other learners unaffected. | RND-03–04, PRV-02 |
| AC-17 | Open a recap during a new/partial week, a week without trades, or a period missing valuations. Show actual coverage/available information, keep rounds separate, and invite optional reflection without nudging trades or asserting unsupported market causes. | REC-01–03 |
| AC-18 | Learner records reasons/reflections and signs in or pairs. Private content remains private unless individually shared; guardian summaries omit it by default. | LRN-02, PRV-01–04 |
| AC-19 | Migrate guest history into an empty account and restore it on another device. Original prices/times/quantities persist. A failed or repeated import retains recoverable local data without duplicates. | MIG-01–04 |
| AC-20 | Migrate into an account with history or guardian rules. Preserve distinct rounds, request explicit continuation choice, and do not merge balances, lose history, reactivate archived authority, or bypass guided controls. | MIG-03–04, RUL-01, RND-01 |
| AC-21 | Exercise the validated corporate-action fixture for an affected instrument. Value/cost remain consistent under its verified unit basis; no artificial loss/return is created. If validation is unresolved, affected trading/performance must be flagged/blocked rather than presented as correct. | DAT-08, OPEN-02 |
| AC-22 | Complete the essential guest, trading, pairing, request, pause, recap, and migration paths on phone/desktop and using a keyboard. Status and gains/losses remain understandable without color alone. | NFR-01–02 |
| AC-23 | Retry failed actions, double-submit, and use concurrent signed-in sessions. Verify no partial/duplicate fills, overspending, duplicate migration, leaked private data, or false success. | TRD-06, MIG-04, NFR-03–06 |

## 10. Open validation and decisions

These items are explicitly unresolved. Do not describe the draft as fully implementation-ready or data-verified until the applicable blockers are closed.

| ID | Open item | Required resolution / gate |
| --- | --- | --- |
| OPEN-01 | Authenticated catalog and endpoint coverage | Verify registered instruments' prices, history coverage, IDs/mints, source availability, and plan permissions. Document which checks passed. Do not enable a failing asset or silently substitute another feed. Required before final catalog/feature acceptance. |
| OPEN-02 | Equity-token units and corporate actions | Verify raw token-unit versus normalized/share-basis prices and historical adjustments, including splits/rebases. Select and document a consistent approach across fills, units, cost, charts, and performance. If an instrument cannot be supported accurately, agree a scope change. Required before accepting its trading/accounting. |
| OPEN-03 | Price freshness and snapshot validity | Check actual endpoint update behavior/provider timestamps. Define per-source maximum age, preview validity, and sufficient valuation freshness for allocation/loss checks. A recent retrieval alone is not proof of a recent trade or market update. Required before stale-data/confirmation tests can pass. |
| OPEN-04 | Resolved for guided-v1 (7D) | 72-hour invitation; 24 hours to decide, then 24 hours from approval to use. One open request per asset and link. The server checks current permission, learner, round, agreement revision, instrument, maximum spend, breaches, market eligibility and pause at preview and confirmation. Historical RAY authority remains separate. [Consent and controls](FAMILY_API.md) |
| OPEN-05 | Numerical precision and amount validation | Agree virtual USD input precision, fractional-unit precision, minimum representable amounts, and rounding/reconciliation rules that support small budgets and BTC fractions without negative balances or phantom value. Required before accounting acceptance. |
| OPEN-06 | Personal-data lifecycle and real-user privacy | Determine authentication data, storage/retention/deletion behavior, applicable launch geography, and child-privacy obligations without treating no age question as compliance. Archiving does not override lawful deletion. Required before real-user deployment/research; use fictional profiles for the hackathon demo. |
| OPEN-07 | Product-need and usability validation | Test whether learners/guardians understand the practice model, tokenized exposure, privacy boundaries, and rule/request flow. Record feedback without claiming educational effectiveness or real-investing readiness from simulated returns. |
| OPEN-08 | API access continuity | Confirm access remains usable for judging/demo availability and determine the plan when complimentary access ends. Do not imply indefinite free API availability. |

## 11. MVP acceptance and hackathon alignment

Fledge is ready for an MVP acceptance review when:

1. All seven core workflows are demonstrable end to end under the stated permissions.
2. The enabled catalog passes its data/unit checks; applicable OPEN-01–05 decisions are closed and acceptance scenarios pass.
3. Simulated trades reconcile, and missing data/retries do not manufacture balances, returns, permissions, or fills.
4. Guardian boundaries, private learning content, migration, archiving, and unlinking behave as specified.
5. Phone/desktop and keyboard accessibility checks have been performed; failures are recorded, not silently waived.
6. Real CoinGecko data and Fledge's simulated records are clearly separated, attributed, and explainable.

**Recommended track:** Long Tail — Consumer Apps. The official listing accepts meaningful use of Solana on-chain data, so Devnet or Mainnet transactions are not needed for this MVP. CoinGecko data must drive the actual practice experience, not merely appear on an unrelated chart. Compliance with the stated criteria is a design goal, not a guarantee of organizer acceptance or a prize.

Submission requirements recorded from the official listing:

- Working live app/demo and a public GitHub repository.
- A public/viewable demo video of up to three minutes.
- Setup instructions, an `.env.example` without real keys, short CoinGecko/Solana usage sections, and two to four screenshots or GIFs in the eventual repository README.
- Clear data attribution and an honest description of what was built during the hackathon.
- Submission by **December 15, 2026, 23:59 UTC**; recheck the official listing before submitting.

The roadmap, detailed workflow/wireframe documents, visual design, and technical choices remain separate future planning work. This SRS does not claim that any product feature has been implemented.

## 12. References

- [Earlier Fledge proposal](PROJECT_PROPOSAL.md)
- [Long Tail hackathon](https://superteam.fun/earn/hackathon/long-tail)
- [Consumer Apps track: eligibility, judging, API access, and submission requirements](https://superteam.fun/earn/listing/long-tail-consumer-apps-with-coingecko-data)
- [CoinGecko token prices by network and mint](https://docs.coingecko.com/reference/onchain-simple-price)
- [CoinGecko token OHLCV history](https://docs.coingecko.com/reference/token-ohlcv-token-address)
- [CoinGecko coin prices](https://docs.coingecko.com/reference/simple-price)
- [CoinGecko attribution guide](https://brand.coingecko.com/resources/attribution-guide)
- [Tesla xStock listing](https://www.coingecko.com/en/coins/tesla-xstock)
- [NVIDIA xStock listing](https://www.coingecko.com/en/coins/nvidia-xstock)
- [Apple xStock listing](https://www.coingecko.com/en/coins/apple-xstock)
- [Jupiter listing](https://www.coingecko.com/en/coins/jupiter)
- [Raydium listing](https://www.coingecko.com/en/coins/raydium)
- [FTC COPPA rule overview](https://www.ftc.gov/legal-library/browse/rules/childrens-online-privacy-protection-rule-coppa)
- [European Commission guidance on children's data](https://commission.europa.eu/law/law-topic/data-protection/information-business-and-organisations/legal-grounds-processing-data/are-there-any-specific-safeguards-data-about-children_en)
- [FINRA on frequent intraday trading](https://www.finra.org/investors/insights/frequent-intraday-trading)
- [SEC Investor Advocate remarks on gamification; speaker's views, not a Commission finding](https://www.sec.gov/newsroom/speeches-statements/fleming-sec-speaks-101321)
- [Trading Simulations and Real Money Outcomes](https://doi.org/10.1080/15427560.2023.2203496)
