# Consumer interface status

## Phase 7D · Guided financial practice

The account menu opens Family & invitations for both starting views. Parent dashboard offers general practice settings and a review step. Select a learner for their agreed financial projection, requests, history, controls and last refresh. A learner can leave a proposal unaccepted. Accepted rounds use the existing Markets ticket and Portfolio. A blocked purchase can show a smaller amount, a one-time request, and the optional allocation mission. Learner confirmation remains separate from parent approval. [Manual two-browser guide](ACCOUNT_FAMILY.md) · [API](FAMILY_API.md)

Historical-only RAY invitations, lessons and read-only archives remain available. Browser checks use disposable Chrome contexts, an isolated API and test schemas. Current guided trading in `scripts/check-family-ui.mjs` uses clearly marked fictional prices. Run separately from integration and end-to-end suites. Screenshots are local under `.local/family-review/`. No push notifications, verified guardianship, automatic guest import, physical device testing or beginner comprehension study.

## Phase 7E/7F · Portfolio and chart learning

`/learn/portfolio` is the combined guest/account journey. Account activities use owner-pinned private attempts with zero XP; guest activities use device-local evidence and shared simulation math. The seven-day recap uses saved records only, keeps private trade reasons owner-only, and supports an optional reflection. The recorded RAY lesson is available without registration. `MarketView` offers **Learn from this chart** when the returned supported history includes a lesson ticket; chart questions reuse that exact visible history and its text table, with keyboard/touch selection, retry, hint, exit and expired-ticket recovery.

The recorded lesson uses historical prices and hypothetical allocations. The local guest smoke check verified touch, keyboard grading and reflow at normal and enlarged text with reduced motion enabled. See [the 7E/7F handoff](LEARNING_7EF_STATUS.md) for test results, the unfinished dedicated chart-browser rerun and remaining release validation.

## Phase 7C · Local review pilot

The Phase 6 Nunito/Inter workspace, interactive history charts and current practice controls are the visual baseline. Learn now has one backend catalog, temporary guest checks, server-owned account progress, private course notes and a [two-pool historical mission](MARKET_MISSIONS.md). Replay has guided and exploratory entry, stepping and a cash comparison. The old browser lessons and local XP are retired; reflections remain readable. See [curriculum, evidence and limitations](LEARNING_CURRICULUM.md). The sections below are historical records.

## Phase 5 · Account and family experience

The connected Nunito/Inter interface uses the four existing destinations plus an account disclosure in the header on desktop and phones. Guests can sign in or register. Signed-in people can reach their account, family area, relevant parent dashboard and sign-out. The profile uses the owner's sign-in address and a separate server-confirmed relationship summary. An outage does not imply guest or unlinked status.

`/family` supports manual code review, consent, a linked learner's historical RAY exercise and ended lesson archives. `/parent` supports issuing and cancelling invitations, selecting linked learners and deciding requests. The starting view is editable; active membership controls each lesson. Solo portfolios, account learning, browser reflections and public replays keep their own boundaries. See [the Phase 5 walkthrough and evidence](ACCOUNT_FAMILY.md), [authentication](AUTHENTICATION.md) and [family API](FAMILY_API.md).

## Historical reference

**Historical visual baseline.** For the connected interface, actual guest/account storage, portfolio rules and Phase 4 checks, see [Paper trading](PAPER_TRADING.md). The example-mode limitations below describe the earlier build.

Implemented and visually revised December 7, 2026; checked against the pulled backend on December 9, 2026. This record describes the interface in `apps/web`; backend Phase 2 records retain their original scope. The revision follows the user's requested design-taste-frontend-v1 direction.

## Built

- A React/TypeScript/Tailwind application with a desktop navigation rail, mobile bottom navigation, active routes, self-hosted Geist typography, Phosphor icons, original artwork, and the approved Fledge visual tokens.
- Forest-green portfolio hierarchy, a pale next-lesson panel, compact market rows, a flat numbered learning path, and responsive note forms. Motion is isolated to navigation, controls, filtered list positions, and a small decorative learning bird; reduced motion and offscreen pausing are respected.
- Home with a practice portfolio summary, cash/holdings breakdown, labeled allocation, next unfinished lesson, selected assets, and a reflection form.
- Explore with all eight registry-aligned example assets, search, group filters, alphabetical ordering, counts, and an empty state with filter reset.
- Asset detail with asset-type explanations, fictional price/change labels, missing-price and missing-history states, and disabled practice trading.
- Portfolio with the fictional cash/holdings breakdown and links to the corresponding assets.
- Learn with three original short explainers, native-radio knowledge checks, feedback, completion progress, and reflection prompts. Completion records a correctly answered check, not a trade or a return.
- Your space with saved reflections, cancelable deletion, and accurate information about example mode and local storage.
- Versioned, validated local storage, corrupted-data handling, save-failure feedback, draft preservation on failed saves, and exact decimal-string formatting for the example values.

## Integration boundary

The interface makes no backend or market-data requests. All financial figures are fictional and visibly labeled; the example is not a live portfolio. Learning progress and reflections are saved only when a browser-storage write succeeds. They do not sync or form a secure account.

Accounts, guest round creation/migration, server portfolios, live market data, trade preview/confirmation, guardian controls, sharing, history/reset, and weekly recaps are not connected. Existing backend gates and all disabled instruments remain untouched. Authentication configuration alone does not enable trading. See [Phase 2 status](PHASE2_STATUS.md).

The pulled backend replaces Supabase with email/password authentication and PostgreSQL-backed HttpOnly cookie sessions. Future frontend integration uses JSON with `credentials: 'include'`, matching browser/API hostnames, and an allowed Origin. It must not store credentials or session tokens in local storage. Sign-up, sign-in, restoration, sign-out, and recovery contracts are documented in [AUTHENTICATION.md](AUTHENTICATION.md); the current example does not call them.

The pulled lockfile named `@node-rs/argon2` in the API importer but omitted its package and snapshot records. Those records and the platform binaries were regenerated at the existing 2.2.2 pin; no authentication implementation or schema was changed.

## Validation performed

- `pnpm lint`: passed, including the new TypeScript/TSX files.
- `pnpm typecheck`: passed for the existing workspace, frontend, and frontend tests.
- `pnpm test`: 107 Jest tests from the pulled backend and 10 frontend model tests passed on December 9. The changed backend suite count supersedes the earlier 119-test record.
- The frontend production build passed. Browser validation used its production preview and the installed Chrome browser.
- Nine routes checked at 1440, 1024, 768, 640, 390, and 320 CSS pixels, plus 200% text size at 390 and 320: **72 layout checks**, with no horizontal overflow, one page heading per route, and labeled form fields.
- **25 browser checks** passed: search/filter/reset, route focus, disabled trading, quiz selection/incorrect/correct states, lesson-state reset, completion persistence, empty reflection validation, saving/reloading/deleting reflections, deletion confirmation/cancellation focus, corrupt-storage recovery, failed-write draft preservation, skip-link keyboard use, reduced motion, and absence of uncaught errors or external requests.
- Desktop and phone Home screenshots were visually inspected and saved in `docs/design/`. The static reference was regenerated from the application DOM and production stylesheet, with bundled local fonts and their licenses. Eight offline layout checks plus keyboard, reduced-motion, inert-form, font, and network checks passed. Raw browser reports are under the ignored `.local/web-review/` directory.

The workspace host used Node 24.18.0 and pnpm 12.3.4 for these checks. The repository's supported toolchain remains Node 24.21.x or later within 24.x, as specified in the root package manifest; this interface change does not change that requirement. Real phone hardware, full assistive-technology testing, live API integration, and production-host rewrites were not validated by these checks.

The local manifest's pre-existing `packageManager` edit selects pnpm 12.28.0 while `engines.pnpm` still pins 12.3.4. Validation invoked the pinned version with `pnpm with 12.3.4 run <script>`; the existing manifest edit is preserved. The production build also reports a 541kB main JavaScript chunk (about 170kB compressed); route/library splitting remains a performance improvement, not a failed build.

## Continue from here

1. Wire public market browsing through the existing contract boundary, including attribution, retrieval/provider times, loading/error states, and actual unavailable results. Keep example mode explicit and isolated.
2. Implement the guest-first round journey and account migration with the agreed behavior and reviewed numeric/data policies. Only add executable practice trading when the backend permits it.
3. Add the remaining portfolio history, private learning, recap, and optional guardian flows against implemented server endpoints and permissions.

Use [PRODUCT.md](../PRODUCT.md), [DESIGN.md](../DESIGN.md), and [AGENTS.md](../AGENTS.md) when extending the interface.
