# Signed-in family practice

Fledge gives a parent and learner separate accounts. The default web invitation proposes ongoing guided practice. The optional historical RAY exercise remains separate. See the [two-browser walkthrough](ACCOUNT_FAMILY.md) and [financial policy](PAPER_TRADING.md).

## Accounts and navigation

**7D boundary:** attaching an agreement to a learner-owned active round does not transfer ownership. No account learning, notes, private purchase reasons, answers, reflections or XP are returned to the guardian. The two-pool comparison and daily question need no link.

Use `POST /api/v1/auth/sign-up` with `{ "email": "parent@example.invalid", "password": "a fictional example passphrase", "role": "parent" }`. A teen can select `"role": "teen"`. Omitting the field defaults to `teen`. An account can change its starting view through `PATCH /api/v1/auth/me` with `{ "role": "parent" }` or `{ "role": "teen" }`. Signup returns HTTP 201 and a session cookie. Sign-in and `GET /api/v1/auth/me` return HTTP 200 with the same state shape.

```json
{
  "contractVersion": "1",
  "accountId": "5fc083e8-e5a4-4ab1-bc3d-881bbaa47221",
  "activeRoundId": null,
  "role": "parent"
}
```

Ordinary sign-in opens `/parent` for Parent or `/account` for Teen. An explicit return from the learner invitation page or a course takes precedence. `/parent` reads `GET /api/v1/parent/dashboard`; `/family` reads `GET /api/v1/family` and opens the learner's guided lesson or invitation review. Both remain accessible to the appropriate participants after changing the starting view. Only creating a new invitation requires the Parent setting. A new account has empty lists. Changing views does not verify age or guardianship. An accepted active link determines which participant may do what. A parent may guide several learners. Each learner can have one active guardian.

The header and account page read [the owner-only profile](AUTHENTICATION.md#profile-and-account-transitions). Counts are checked against the current family or dashboard response; an inconsistent snapshot needs a refresh. An unavailable read is not evidence of an empty list. **Refresh family**, returning to the window and visible-page rechecks update the view. The browser broadcasts changes to other tabs on the same origin without sending participant data. There is no push channel between devices.

Use `credentials: "include"` on the configured same-site frontend. POST and PATCH requests require an allowed browser origin and `Content-Type: application/json`. Use the account cookie for every family route. Keep public walkthrough role tokens under `/api/v1/replay/sessions` scoped to that walkthrough. The production error envelope includes `code`, `message`, and `requestId`. The same request ID appears in the `X-Request-Id` header. [Authentication](AUTHENTICATION.md)

## Guided practice v1

Apply `0007_guided_practice.sql`. These routes use `/api/v1/family`, cookie and origin requirements above, strict JSON, and `X-Practice-Account` from the client. Never put codes in URLs, screenshots or persistent browser storage. A code is returned once; if lost, cancel and replace it.

`POST /invitations` (201) example:

```json
{"terms":{"mode":"guided-v1","startingCash":"100","exceptions":true,"rules":{"allowlist":["bitcoin","solana"],"maxBuyUsd":"15","maxAllocationPercent":"25","lossThresholdUsd":null}}}
```

The optional top-level `upgradeLinkId` binds a separate proposal to an active historical-only link issued by this guardian. The original learner must review and accept it. No automatic upgrade. Only historical links and upgraded historical participants can use `/lesson`. The historical `limitPercent` field is for legacy wire compatibility only; use `invitation.proposal.terms` for guided limits. Buy amount, balance and optional loss threshold are positive USD strings up to 1,000,000, at most two fractional digits. Allocation accepts 0.01–100%. An empty list permits no purchases. Use `GET /api/v1/instruments` for registration; eligible observations are separately required at trade time.

| Endpoint | Input and effect |
|---|---|
| `POST /invitations/preview` | `{token}` → inviter, offer, terms, recipient-only existing-round summary or null, and `consent` fingerprint. No relationship or parent access. Show visibility before acceptance. |
| `POST /invitations/accept` | `{token,invitationId,consent,confirmed:true}`. Verify terms and portfolio versions under locks. `409 CONSENT_CHANGED` requires review again. Preserve active round; only open a funded round if none exists. A reached loss rule latches on complete valuation. |
| `POST /invitations/:id/cancel` | `{confirmed:true}` by issuer. All offers expire in 72 hours and are single use. |
| `GET /api/v1/family` and `GET /api/v1/parent/dashboard` | Link `guided:{roundId,revision,legacy}` denotes ongoing practice. Dashboard `guidedLearners` identifies each learner, pause, current pending count and historical pending flag. `linkedLearners` and `pendingRequests` cover historical-only links. `openInvitations` includes proposals but never codes. |
| `POST /links/:id/practice` | `{}` refreshes selected learner’s valuation and evaluates pause. Both active participants see active round, holdings, results, newest ten financial receipts (including pre-link trades), terms, current revision, last ten revisions, up to twenty requests (open first), and timestamps. Use this to reconcile actions. Incomplete marks give no total. |
| `POST /requests` | Learner sends `instrumentId,amountUsd,breaches,roundId,stateVersion,ruleVersion` from a blocked trade’s `details.impact`, plus optional `sharedMessage` (400 characters). Rechecks the proposed buy with current prices and saves its impact. 201 `{requestId}`. No reservations or private content. One open request per asset per link. |
| `POST /links/:id/practice/actions` | `{roundId,revision,type,...}` → `{linkId}`. Guardian `decide` adds `requestId,decision:approve/decline,guardianMessage?` (400 characters). Learner `cancel` adds `requestId`. Guardian `rules` adds `terms`; `rules`, `pause`, `resume`, `reset` require `confirmed:true,expectedStateVersion`. Changes never execute trades. Refetch on stale or uncertain outcome. |
| `POST /links/:id/unlink` | Either participant sends `{confirmed:true,guided:{roundId,revision}}`. Cancels outstanding permissions, archives guided practice, ends access. Learner retains own archive. |

Owner-only `/api/v1/rounds/:roundId/trade-previews` still requires private content for buys. `409 RULE_BLOCKED` for guided purchases includes exact allocation, holding, total, resulting units/cash, excess, price and times, whole-cent buying room, breaches and request options. After approval use optional `approvalId` on a **new** buy preview. Confirm via `/api/v1/trade-previews/:previewId/confirm` using the original idempotency key on retries. The receipt records `approvalId` when used. Replayed confirmations return the original result, never another fill.

Requests expire after 24 hours. Approval starts a fresh 24 hours, not a price guarantee. Only MAX_BUY and MAX_ALLOCATION can be covered. Status is pending, approved, declined, cancelled, expired, invalidated (no longer applicable) or used. Expiry is enforced by server time even before the next refresh. A future revision invalidates outstanding permission. Reset/unlink cancel it. `GUIDANCE_CHANGED` requires a new check; `EXCEPTION_UNNECESSARY` means review normally. `GUIDED_CONTROLS` rejects direct learner lifecycle changes. An unchanged breached loss threshold cannot be resumed. See the strict [shared contracts](../packages/contracts/src/index.ts) and generated OpenAPI.

## Historical-only invitation and RAY API (compatibility)

All paths in this table begin with `/api/v1/family`.

| Request | JSON body | Success |
| --- | --- | --- |
| `POST /invitations` | `{"limitPercent":"25"}` or `{}` | 201. Returns `invitation`, `guardian`, `terms`, `visibility`, and a single-use `token` for manual sharing. Creating an invite requires the parent starting view. |
| `POST /invitations/preview` | `{"token":"<shared code>"}` | 200. Returns `invitation`, `guardian`, `terms`, and `visibility` to the signed-in recipient. |
| `POST /invitations/accept` | `{"token":"<shared code>","invitationId":"<id from preview>","confirmed":true}` | 200. Returns `{link}` and starts the guided lesson. |
| `POST /invitations/:id/cancel` | `{"confirmed":true}` | 200. Returns `{invitationId,cancelledAt}` to the person who issued it. |
| `POST /links/:id/unlink` | `{"confirmed":true}` | 200. Either active participant can close the connection. Returns `{linkId,endedAt}`. |

The parent selects a whole percentage as a decimal string from `"1"` through `"100"`. The default is `"25"`. Every offer contains its UUID, limit, creation time, and expiration time in UTC. It expires after 72 hours. Display the private code on creation and let the parent share it directly. The server keeps its hash. If the parent loses the code, they can cancel the open invitation and issue a fresh one. Submit the code in the JSON body.

Use `guardian.email` to label the invitation preview. It is the account's normalized, self-reported sign-in email. Show the RAY lesson, the proposed allocation limit, and the sharing terms before enabling **Accept**. Accepting shares the learner's sign-in email, guided paper portfolio, practice receipt, requests and deliberately shared messages with the parent. The learner's private buy reason and note belong to the learner. Only a separate signed-in account can accept an invitation. If two accounts try to redeem the same code, only one connection is created.

Each link contains `id`, `guardian: {accountId,email}`, `learner: {accountId,email}`, `limitPercent`, `createdAt`, and `endedAt`. Use `link.id` for this guided lesson and `activeRoundId` for an account's separate solo practice history.

## Restore each home screen

The account issuing a code sees open invitations, not a delivery or read receipt. The learner has no inbox. **Review invitation** submits a privately supplied code, **Leave unaccepted** discards the review locally, and **Accept invitation** makes a separate, confirmed request tied to the reviewed invitation. Leaving does not revoke the offer or send a decline. Only the issuer can cancel. No API returns a list of expired, cancelled or redeemed codes. The creator can copy the one-time response or manually select it. Never put codes in links, storage, screenshots, logs or analytics. If the create response is lost, refresh and cancel the open offer before replacing it.

- **Learner and family overview.** `GET /api/v1/family` returns `asLearner` and `asGuardian` arrays for active connections. Its `archived` array lets a learner reopen a completed connection's read-only lesson. Each person sees only connections they participated in.
- **Parent dashboard.** `GET /api/v1/parent/dashboard` returns `linkedLearners`, `openInvitations`, and `pendingRequests`. Each active learner entry includes the link, `lessonVersion`, actual `portfolio`, current shared `request` or null, and `outcomeType` or null. Pending items include `linkId`, the learner's contact, the agreed limit, the shared request, and `projectedPortfolio`. The projection shows what would happen if the learner bought the requested amount. Approval alone leaves cash available until the learner confirms.
- **After unlinking.** Refresh both clients. The former guardian loses lesson and dashboard access for that learner. The learner can still read the archived portfolio, receipt, and own private content through the lesson GET. A pending request or unused approval appears as cancelled. Other family connections have independent portfolios, limits and requests.

## Preview and make a decision

The signed-in lesson lives at `/api/v1/family/links/:id/lesson`. `GET` returns `linkId`, `role` (`learner` or `guardian`), `version`, `limitPercent`, `endedAt`, `lessonId`, `decisionDate`, `portfolio`, `request`, and `outcome`. The learner response also has `privateContent`. Each link supports one final decision to buy or keep the cash.

For chart data and attribution use `GET /api/v1/replay/lesson`. The signed-in link supplies the actual cap for this family. The historical scenario opens with $100 virtual USD and a $20 RAY position purchased at the December 5 daily close. The December 6 close reprices the holding. A low chosen cap can leave zero room for another buy. The existing holding is preserved. [Historical prices, dates and source](REPLAY_API.md)

For the linked preview use `GET /api/v1/family/links/:id/lesson/preview?date=2026-12-06&amountUsd=5.00`. Both active participants can inspect a projected purchase. The two supported dates are December 5 and 6, 2026. The later decision date is the default. An HTTP 200 preview includes `allowed`, `reason`, `maxAllowedBuyUsd`, `priceUsd`, `before`, and `after`. At a 25% cap the $5 buy fits on December 5. On December 6 its projected allocation is about 27.4039% and $2.51 fits. `MAX_ALLOCATION` invites a smaller buy or a scoped request. `INSUFFICIENT_CASH` has a null `after`.

Send each action to `POST /api/v1/family/links/:id/lesson/actions`. All successful actions return HTTP 200 and the updated role-specific lesson. Include `expectedVersion` from the last read or committed action. Initial version is zero.

| Who acts | Action `type` | Additional JSON fields |
| --- | --- | --- |
| Learner | `request-exception` | `amountUsd`, optional `sharedMessage`. The proposed buy must be affordable and exceed this link's allocation limit. |
| Guardian | `decide` | `requestId`, `decision` of `"approve"` or `"decline"`, optional `guardianMessage`. Respond to the current pending request shown on the dashboard. |
| Learner | `cancel-request` | `requestId` of the current pending or approved request. |
| Learner | `confirm-buy` | `amountUsd`, `date` equal to the decision date, `acceptedPriceUsd` copied exactly from the fresh preview, `privateContent`, and `exceptionId` for a buy requiring approval. |
| Learner | `keep-cash` | The required `expectedVersion` is the only additional field. |

The private content object requires a `reason` of `learn`, `understand-business`, `diversify`, or `other`, with an optional `note` of up to 1,000 characters. Each shared message is optional and limited to 400 characters. Submit money as a positive quoted USD amount in whole cents. The supported range is $0.01 through $1,000,000. Actual spend is also bounded by available practice cash.

For example, after opening a $5 request and receiving the guardian's approval on version 2, retrieve a fresh preview and send its exact returned price. Replace the example UUID and version with the current request and lesson values.

```json
{
  "type": "confirm-buy",
  "expectedVersion": 2,
  "amountUsd": "5.00",
  "date": "2026-12-06",
  "acceptedPriceUsd": "1.2370624567093125",
  "exceptionId": "c1d57b7e-87f4-4898-ba46-7ae3a87ae4b5",
  "privateContent": { "reason": "learn", "note": "I want to see how concentration changes." }
}
```

The approved request covers up to its specified amount for this learner and link. The 72-hour deadline applies to invitation redemption. A one-time approval remains available until consumed or cancelled, a final decision is made, or the connection ends. The learner can also choose an affordable smaller buy within the cap and omit `exceptionId`. A confirmed paper purchase returns a receipt and the resulting cash, units and allocation. The lesson stores the historical quote used, including CoinGecko attribution. Render that attribution wherever market data appears.

## Errors and retries

The signed-in web client validates contacts, participant direction, link, terms and lesson version. A new lesson version discards the previous preview and drafts. On an uncertain result it checks current state instead of automatically sending another decision. An approval authorizes a single eligible amount up to the approved maximum; it neither spends cash nor changes the allocation limit. The web confirmation uses the exact price from a fresh guided preview. The API rechecks price, membership, version and exception; this historical flow has no separate preview token or time-based approval expiry.

| HTTP / code | Frontend behavior |
| --- | --- |
| 400 `VALIDATION_ERROR` | Check the required body, types, allowed values, reviewed invitation ID or explicit `confirmed:true`. |
| 401 `AUTH_REQUIRED` | Sign in and restore the current account before reading its links. |
| 403 `FAMILY_PARENT_REQUIRED` | Offer the parent starting view before creating an invitation. |
| 403 `FAMILY_ROLE_REQUIRED` | Only the guardian can decide a request. Only the learner can submit, cancel, buy, or keep cash. Refresh from the signed-in participant's own view. |
| 403 `CSRF_REJECTED` / `ORIGIN_NOT_ALLOWED` | Use the configured same-site frontend and its allowed origin. |
| 415 `UNSUPPORTED_MEDIA_TYPE` | Send the mutation as JSON with the account cookie. |
| 404 `FAMILY_INVITATION_UNAVAILABLE` | The supplied code and reviewed ID must identify an available offer. Reload family membership in case acceptance already succeeded. Otherwise ask the inviting parent for a fresh code. |
| 404 `FAMILY_LINK_NOT_FOUND` | Refresh membership. An unknown link, another person's link, a closed guardian view, or an action on an archive all use this response. |
| 409 `FAMILY_SELF_LINK` / `FAMILY_ALREADY_LINKED` | Use distinct accounts. The learner must explicitly end an existing guardian connection before accepting another. |
| 409 `GUIDED_LESSON_CHANGED` | Another command advanced the version. Fetch the latest lesson and show the changed state before acting again. |
| 409 `REPLAY_QUOTE_CHANGED`, `EXCEPTION_REQUIRED`, `INSUFFICIENT_CASH` | Refresh the December 6 preview, reduce the amount, or request an eligible exception. |
| 409 `LESSON_COMPLETE` | Show the final decision and receipt. |

Retry the latest lesson action with the identical JSON and original `expectedVersion` if its response was lost. When that command already committed, the same participant receives the original result. Other stale commands require a fresh read. For the complete route schemas consult `GET /api/v1/openapi.json`. [Account and consent end-to-end tests](../apps/api/test/family.e2e.integration.spec.ts) · [Concurrent-write cases](../apps/api/test/family-races.integration.spec.ts)
