# Daily learning API

Connected API for [Learn](http://localhost:5173/learn). Browser-only history is never imported as account credit. Read the [pilot plan](DAILY_LEARNING_PLAN.md) and [authoring rules](LEARNING_AUTHORING.md).

## Scope and setup

- Published course versions: `money-v1`, `two-pools-v1`, `crypto-history-v2`. The catalog determines mission counts, checks and available core XP. `crypto-history-v1` remains addressable for earlier references.
- Source-linked Satoshi/Bitcoin history, BTC/USDT market units and dated volume comparisons, Ethereum, pools and the specific Solana RAY/USDC market.
- Two extra knowledge challenges: `market-detective` and `ray-paper-lab`. Their awards are separate from core XP.
- Two authored review questions and one fresh quick question per mission. That is a finite bank, not unlimited generated daily content. Exhausted quick questions are honestly unavailable.
- Independent private notebook, attempt/event history, XP awards, learning days, review schedule, timeline and a Market detective achievement.
- No wallets, real funds, trades or parent relationship required. Current solo practice uses its own eligibility and confirmation policies.

Use the existing workspace/toolchain. Apply the additive `0005_daily_learning.sql` and `0006_learning_first_answer.sql` migrations with `pnpm db:migrate`, then restart the API (`pnpm --filter @fledge/api dev`, or build and start it). Old accounts, balances, trades, family links and trade notes are preserved. Readiness requires the learning tables. The existing `learning_content` table remains trade-related; it is not repurposed.

The registry is in `apps/api/src/modules/learning/content.ts`. Static courses and the recorded challenge need no database or live provider. Recent observations require configured market access. Private routes need migrated PostgreSQL and existing [cookie authentication](AUTHENTICATION.md). No new 7C migration. See `packages/contracts/src/{learning,market}.ts` and `GET /api/v1/openapi.json`.

## Requests and safety

Base path: `/api/v1/learning`.

- Public: `GET /catalog`, `GET /course`, `GET /practice`, `GET /market/*` and the legacy `POST /sample/check`. No progress writes or persistent XP. Send no private text on public routes.
- Portfolio/chart routes: `GET /portfolio` is owner-only. `GET /market/movement` and `/market/movement/check` support the recorded no-registration RAY activity; `/market/chart/check` grades a short-lived ticket issued with a validated chart-history response. These studies award no XP or learning-day credit and create no trade, observation or authored course award.
- Everything else uses the signed-in account's HttpOnly cookie. Use `credentials: 'include'` and JSON for writes. The frontend and API must use allowed same-site origins. Parent role or a family link grants **no** access to someone else's learning records.
- All bodies include `contractVersion: "1"`. Unknown fields, client scores/XP and client account IDs are rejected. GETs have no body.
- Every private mutation needs `Idempotency-Key` (8–128 letters, digits, `_`, `.`, `:`, `-`). Keep the key and exact JSON when retrying one command. Generate a new key for a different action. Reusing a key with different input returns `409 IDEMPOTENCY_CONFLICT`.
- Answer/hint actions require the returned attempt `version` as `expectedVersion`. Notebook writes require the current entry version, or `0` when first saving an item. A stale version returns a recoverable `409`, not an overwrite.
- Reads reject unknown query fields.
- The public sample POST also requires JSON and an allowed Origin, but no cookie or idempotency key. It is stateless.

Protected commands serialize on a per-account learning profile. Answer, event, unique award, progress, review, eligible learning-day credit and idempotency result commit in one PostgreSQL transaction. The unique award key is `(account_id, question_id)`, not an attempt ID or content version. Two tabs, retries, notebook practice and wording revisions cannot turn the same question into another award.

## 1. Public course and sample

### `GET /catalog` and `GET /course?contentVersion=money-v1`

The catalog supplies ordered summaries, version, descriptions, mission objectives and check counts. The single course endpoint defaults to `crypto-history-v2` for compatibility. Unknown versions return `404 LEARNING_CONTENT_NOT_FOUND`. The web app requests the version selected from the catalog.

`GET /practice?contentVersion=money-v1&activityId=practice-money&questionId=cash-left` returns a hint. Add `choiceId` from the issued question for grading. For `usd`, send the decimal text as `choiceId` (including zero if applicable), never a score. The response is `{ correct: boolean | null, feedback, xpAwarded: 0, persistent: false }`. See [market endpoints](MARKET_MISSIONS.md).

**Historical wire example: `crypto-history-v1`**. V2 uses opaque `option-N` identifiers, richer source metadata and revised copy. Never infer a key from the index.

Each mission has `id`, `title`, `invitation` and `cards`. A card has:

```json
{
  "id": "paper-arrives",
  "title": "A paper arrives by email",
  "story": "Learner-readable history...",
  "note": "An authored study note...",
  "historicalDate": "2008-10-31",
  "sources": [{ "label": "Satoshi’s original email", "url": "https://www.metzdowd.com/pipermail/cryptography/2008-October/014810.html" }],
  "question": {
    "id": "double-spend-a",
    "kind": "single-choice",
    "prompt": "Ada signs two payments... Can both spend the earlier payment A?",
    "choices": [
      { "id": "once", "text": "No. A can be spent only once." },
      { "id": "signed", "text": "Yes, because Ada signed twice." },
      { "id": "names", "text": "Yes, because the recipients have different names." }
    ],
    "xp": 10
  },
  "discoveries": [{ "id": "genesis-headline", "title": "A newspaper headline inside a block", "note": "...", "sources": [] }]
}
```

Abbreviated historical shape only. Real cards/discoveries include at least one source. Dates may be null. Keys, feedback and hints are server-owned. Current cards support native single-choice and virtual-USD answers; optional tables and the versioned two-pool exercise provide interactive context.

Mission IDs (also available in the catalog):

| ID | Mission |
| --- | --- |
| `practice-money` | Where did my $10 go? |
| `average-cost` | What did each unit cost? |
| `three-dollars` | Why does $3 fit here, but not there? |
| `satoshi` | Who was Satoshi? |
| `bitcoin-starts` | Bitcoin starts running |
| `coin-prices` | What gives a coin a price? |
| `btc-usdt` | Who created BTC/USDT? |
| `blockchain-programs` | What can a blockchain do? |
| `solana-pools` | Where do swaps happen? |

### `POST /sample/check`

```json
{
  "contractVersion": "1",
  "contentVersion": "crypto-history-v1",
  "questionId": "double-spend-a",
  "choiceId": "signed"
}
```

Returns `correct: false`, answer-specific `feedback`, `xpAwarded: 0`, `persistent: false` and `nextCardId: "paper-arrives"`. This compatibility route covers only the sample. The current guest interface uses `/practice` for each selected activity.

## 2. Home and time zone

### `GET /home`

Returns your own:

- `todayStory`: next mission/card and its invitation, or `null` after all published missions. `courseId` and `contentVersion` identify the active or next course, while progress arrays and core XP cover the catalog.
- `continueAttempt`: an unfinished attempt and its current question, or `null`.
- `totalXp`, `coreXpEarned`, `coreXpAvailable`, `correctCoreQuestionIds`, completed mission/challenge IDs.
- `firstTry: { answered, correct, correctWithoutHint }`, counting the first actual answer to each distinct question in committed event order. Retries do not improve this metric.
- `notebookCount`, `dueReviews`, `quickChallengeAvailable`.
- `timeZone`, `timeZoneLocked`, `todayLocalDate`.
- `streak: { current, best, creditedToday, week }`; `week` is seven actual local date labels ending today, each with `credited`.
- `timeline` entries unlocked by actual mission completion and `wins` earned from learning.

No arbitrary account lookup parameter exists. A parent opening `/home` sees the parent's own learning, not a child's.

### `PATCH /preferences`

```json
{ "contractVersion": "1", "timeZone": "Africa/Lagos" }
```

Use an accepted IANA zone or `UTC`. The default is UTC. The zone becomes fixed after the first credited day; changing it then returns `409 LEARNING_TIME_ZONE_LOCKED` (the same canonical zone remains allowed). This MVP avoids retroactively reinterpreting credited dates or allowing repeated zone changes to manufacture streak days.

## 3. Attempts, answers and hints

### `POST /attempts`

Choose one strict body:

```json
{ "contractVersion": "1", "kind": "mission", "missionId": "satoshi" }
```

Other kinds:

```json
{ "contractVersion": "1", "kind": "challenge", "challengeId": "ray-paper-lab" }
```
```json
{ "contractVersion": "1", "kind": "review", "missionId": "satoshi" }
```
```json
{ "contractVersion": "1", "kind": "quick" }
```
```json
{ "contractVersion": "1", "kind": "practice", "cardId": "paper-arrives" }
```

Returns HTTP 200 for start or resume. The attempt contains its `attemptId`, `kind`, `activityId`, `missionId`, pinned `contentVersion`, `version`, cards/questions/sources, optional RAY resource links, timestamps, per-question `progress`, `nextQuestionId`, `totalXp` and `nextReviewLocalDate`.

- A mission has one check per card. All are browsable without a guardian or trade.
- Extra challenges have their own questions. Starting does not fetch provider data or execute trades.
- A review must actually be due. The backend selects its stage and question; clients cannot set a review date or stage.
- A quick challenge is selected from completed missions when no review is due. One issued quick attempt per local date. It must be answered on that date; restart the current day's quick flow after an expiry. Each authored quick question can earn XP once, not once per day.
- Notebook practice accepts a card or discovery ID, uses the underlying concept's original question, and can be revisited. It can earn that question's first ten points if never answered correctly, but it does not extend a streak. Repeating it grants zero additional XP.
- Completed mission/challenge attempts are returned rather than silently reset. Content and feedback are pinned. Existing v1 attempts keep their original grading and notebook references.

### `GET /attempts/:id`

Restore the same owned attempt, including saved answers/feedback and hints-used flags. Another account gets `404 LEARNING_ATTEMPT_NOT_FOUND`, regardless of family links. No query parameters.

### `POST /attempts/:id/actions`

```json
{
  "contractVersion": "1",
  "type": "answer",
  "expectedVersion": 0,
  "questionId": "bmoney-before-paper",
  "choiceId": "option-1"
}
```

A hint uses the same current question/version, without a choice:

```json
{
  "contractVersion": "1",
  "type": "hint",
  "expectedVersion": 1,
  "questionId": "bmoney-before-paper"
}
```

The first example answers incorrectly for `crypto-history-v2`. Expect feedback and `xpAwarded: 0`; use the returned version to retry with another listed choice. A correct answer earns `10` once, including after a hint or retry. The server determines correctness; the body never includes scores, XP, completion or timestamps.

Response:

```json
{
  "contractVersion": "1",
  "type": "answer",
  "questionId": "bmoney-before-paper",
  "correct": false,
  "feedback": "Compare the years: 1998 is earlier than 2008. Read the proposal date and try again.",
  "xpAwarded": 0,
  "dailyCreditAwarded": false,
  "attempt": { "version": 1 }
}
```

`attempt` above is abbreviated: the actual response contains the full restored attempt. Hint responses have `correct: null`, the hint text, zero XP and a new version. Questions proceed in the returned order; a different question returns `LEARNING_QUESTION_CHANGED`. A completed attempt rejects new actions; retrying an already committed key returns the stored result. A replayed answer result may contain an older total/version—restore `/home` or the attempt after recovering an uncertain connection rather than adding `xpAwarded` locally.

## 4. Private notebook

### `GET /notebook?limit=25&cursor=paper-arrives`

`limit`: 1–100, default 25. `cursor`: optional last returned `itemId`, exclusive. Entries are ordered by stable item ID, not newest-first. Returns `{ contractVersion, entries, nextCursor }`. An entry combines authored note/sources with the learner's own optional sentence, `version`, `createdAt`, and `updatedAt`.

### `POST /notebook/actions`

Save a card or optional discovery even without taking its quiz:

```json
{
  "contractVersion": "1",
  "type": "save",
  "itemId": "genesis-headline",
  "contentVersion": "crypto-history-v1",
  "note": "The original block is a record I can inspect myself.",
  "expectedVersion": 0
}
```

`note` may be empty, is trimmed, and is limited to 1,000 characters. Updating uses the returned version. Remove:

```json
{ "contractVersion": "1", "type": "remove", "itemId": "genesis-headline", "expectedVersion": 1 }
```

Returns `{ contractVersion, type, itemId, version, entry, xpAwarded: 0 }`; removal has `entry: null`. The personal text is cleared and the item disappears from the list. A tombstone version remains to stop a stale tab or old save retry resurrecting it. An explicit later save must use the current version (`LEARNING_NOTEBOOK_CHANGED` includes it if needed).

Notebook command journals contain no copy of personal note text. Unlike immutable answer results, notebook command retries return the **current** entry/version (possibly removed), so removed or superseded text is not served from an old idempotency response. Deletion does not subtract XP or remove course completion.

Portfolio activities reuse private `practice` attempts; their evidence and answer key remain owner-scoped and the saved attempt awards zero XP. Portfolio-study notebook entries contain authored learning explanations and an optional learner note, not private buy reasons or full market-history archives. Chart-study notes save authored concepts only; the chart ticket and answer are not a course award.

## 5. Learning days, reviews and wins

- A completed mission, due review, knowledge challenge or issued quick challenge can credit one local learning day. Multiple completions on a local date still credit one day.
- A single core question, note save, source click, ordinary notebook practice, profitable portfolio, parent approval or trade credits no day by itself.
- Completion schedules the first mission review for the **next local day**. Successfully finishing that review schedules the second **three local calendar days later**. Overdue reviews remain available; the second schedule starts from the day the first review actually finishes.
- Review questions have stable distinct IDs and can earn ten XP once each. Hints/retries do not cost XP. A wrong answer gives feedback and does not finish a review.
- Calendar labels are derived from server time after acquiring the account lock, not from client dates or a midnight UTC assumption. DST's 23-/25-hour days still count once.
- A missed full local day resets current streak; best streak, awards, notebook and completed stories remain. Before today's credit, yesterday's consecutive run is shown as still extendable.
- Mission completion unlocks that mission's timeline entry. `market-detective` is earned only when both of its questions are answered correctly on the first answer without hints. Other learners can still retry, complete the challenge, and earn the same question XP; the independent badge is separate.

## 6. RAY/CoinGecko handoff and parent boundary

The `ray-paper-lab` challenge returns resource paths for the **existing** public replay lesson/preview, attribution, Solana network, exact pool, two dates and USD currency. The frontend should fetch the lesson and vary `amountUsd` in its server previews, not calculate executable terms from a chart. See [REPLAY_API.md](REPLAY_API.md).

The existing historical example opens with $80 practice cash and $20 RAY; a $5 buy fits at the first close but exceeds the example's 25% allocation limit at the second. The server's largest fitting whole-cent buy is $2.51. Keeping cash or explaining the smaller amount can finish learning without any paper execution. These are historical observations and a virtual ledger, not a forecast or on-chain funds. Render the returned CoinGecko attribution and dates/pool; recorded fallback must retain its actual delivery/verification label.

Parents can separately use [FAMILY_API.md](FAMILY_API.md) to invite a teen, agree that family's allocation cap, inspect the permitted financial dashboard and approve/decline a request. Approval still does not spend cash. Only the teen confirms the paper decision. Family linking and unlinking neither copy nor reset course progress and never expose the private notebook, attempts or XP. Completing a financial action does not award learning XP.

## Errors and frontend integration checklist

All failures use the existing `{ code, message, requestId, details? }` envelope.

| Code | Frontend action |
| --- | --- |
| `AUTH_REQUIRED` | Offer sign-in; never show another browser/account's local notes as synced |
| `VALIDATION_ERROR`, `LEARNING_CHOICE_INVALID` | Correct the request; do not submit client scores |
| `LEARNING_CONTENT_NOT_FOUND`, `LEARNING_ATTEMPT_NOT_FOUND` | Show unavailable; do not silently substitute a different version/owner |
| `LEARNING_ATTEMPT_CHANGED`, `LEARNING_QUESTION_CHANGED` | Restore the attempt and review current question/version |
| `IDEMPOTENCY_CONFLICT` | A key was reused for a different command; correct key management |
| `LEARNING_REVIEW_NOT_DUE`, `LEARNING_REVIEW_DUE`, `LEARNING_REVIEW_CHANGED` | Refresh home and use the server's due activity |
| `LEARNING_QUICK_EXPIRED`, `LEARNING_NO_QUICK_CHALLENGE` | Start today's available activity or offer browse/notebook, not invented credit |
| `LEARNING_NOTEBOOK_CHANGED` | Refresh entry/version; preserve the unsaved draft |
| `LEARNING_TIME_ZONE_LOCKED` | Keep displaying the saved zone; this release does not migrate credited dates |
| `DATABASE_UNAVAILABLE`, `RETRY_REQUIRED`, 429 | Preserve the draft/key and offer bounded retry; never claim a successful save |

The connected UI restores attempts, explains answers, shows attributed sources, displays account awards and supports private notebook edits. Local reflections are separate. No guest activity import, editor, notifications or public rankings are implemented.

## Verification commands

- `pnpm test`: deterministic contracts, content/calendar/workflow, HTTP denial/public sample checks and the existing workspace tests.
- `pnpm test:integration`: real PostgreSQL in isolated schemas; includes retry races, rollback, content pinning, midnight/review scheduling, owner constraints, notebook deletion and all existing financial/auth/family tests.
- `pnpm test:e2e`: loopback HTTP with independent account cookies. Includes learning resume across sign-out/sign-in, linked-parent/sibling isolation, and a combined course → invitation consent → parent dashboard → approval → teen-only paper confirmation → restore → unlink scenario. No live provider credentials or real users are required.

These API-level tests do not assert that the browser learning screens are integrated, that live provider access is reliable, or that deployment/real-user privacy release work is complete.
