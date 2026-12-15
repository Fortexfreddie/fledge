# Fledge interface

React 19, TypeScript, React Router, Vite and Tailwind v4. The connected interface uses self-hosted Nunito and Inter, Phosphor React and Pip. Native HTML provides form and navigation semantics. Provider credentials belong only on the API server.

## Development

Run commands from the workspace root with the documented Node/pnpm toolchain:

```powershell
pnpm dev:web
pnpm build:web
pnpm preview:web
pnpm --filter @fledge/web typecheck
pnpm --filter @fledge/web test
```

Open **http://localhost:5173/portfolio** with the API on port 3000 and PostgreSQL running. Vite binds to loopback and proxies `/api`. The browser origin must be allowed for account operations. Numeric loopback and localhost are different origins, including for guest data. Bundle preview uses port 4173. Configure a production static host to serve `index.html` for application paths, including directly opened asset and lesson links, while routing API requests separately.

## Structure

- `src/App.tsx`: [public entry](../../docs/LANDING_PAGE.md) at `/` and `/welcome`, workspace at `/workspace`, shared shell, navigation, skip link, and focus restoration. Old `/?asset=…` links open the corresponding workspace selection.
- `src/components/AccountControl.tsx`, `SessionProvider.tsx`, `FamilyProvider.tsx`: global sign-in and sign-out, owner-scoped session and relationship state. `src/pages/Account.tsx` manages the profile and starting view.
- `src/pages/Family.tsx`, `FamilyInvitations.tsx`, `Guardrails.tsx`, `GuidedPractice.tsx` and `src/lib/family.ts`: agreement review, scoped parent controls, requests and learner confirmation through the regular TradeTicket. `FamilyLesson.tsx` retains historical RAY. See [Phase 7D walkthrough](../../docs/ACCOUNT_FAMILY.md). After building, run `node scripts/check-family-ui.mjs` separately from other PostgreSQL tests. Guided price examples are isolated fictional fixtures; the development app requires actual eligible observations.
- `src/styles/app.css`: Tailwind theme and shared components, responsive layouts, reduced motion, and forced colors.
- `src/components`: reusable buttons/links, icons, asset rows, portfolio overview, learning state, and reflection form.
- `src/pages/PortfolioLearning.tsx`, `src/lib/portfolioLearning.ts`, `packages/simulation-core/src/portfolio-activities.ts`: owner-pinned portfolio activities, browser-local guest activities, private weekly recap, shared allocation examples and optional note/reflection entry points.
- `src/components/ChartLearning.tsx`, `apps/api/src/modules/learning/chart-study.ts`: interactive tasks on the exact returned chart history, server-side bounded ticket grading and zero XP. See the [Phase 7E/7F matrix and limitations](../../docs/LEARNING_7EF_STATUS.md).
- `src/pages`: Home, Explore, asset detail, Portfolio, Learn, lesson detail, Your space, and missing-page handling.
- `src/lib/market.ts`, `useMarketData.ts`: public market contracts, request coalescing, source expiry and visible-page refresh.
- `src/lib/trading.ts`, `guest.ts`, `src/components/PracticeProvider.tsx`: signed-in and guest clients, owner lifecycle and confirmation recovery.
- `src/lib/model.ts`: exact string-based example currency formatting, asset filtering, and validated browser-storage boundaries.
- `test/model.test.ts`: storage corruption/failure, exact decimal presentation, and discovery behavior tests using Node's built-in test runner.

## Practice and data

See [Paper trading](../../docs/PAPER_TRADING.md) for market approvals, exact settlement, rules, browser storage and recovery. The ticket needs an eligible current reference. A history point, replay outcome or display estimate cannot authorize a fill. The account client uses server previews. Guests use the same simulation package, saving atomically in IndexedDB. Signing in never imports guest history.

Open [Learn](http://localhost:5173/learn), the [portfolio recap](http://localhost:5173/learn/portfolio), or the no-registration [recorded RAY activity](http://localhost:5173/learn/portfolio/portfolio-demo). On a supported market-history response, **Learn from this chart** opens chart studies on the already returned observations. Private personal records require an account; guest financial records stay device-local. Portfolio/chart study answers grant no XP or learning-day credit. Browser-only guest reflections remain device-local. `node scripts/check-learning-ui.mjs guest` checks the previous course journeys; `node scripts/check-family-ui.mjs learningStudies` runs the disposable portfolio/chart browser journey after a build. The detailed support matrix and remaining checks are in [the implementation handoff](../../docs/LEARNING_7EF_STATUS.md). Screenshots are stored under ignored `.local/` directories.

The backend owns email/password authentication with HttpOnly cookie sessions. Follow [AUTHENTICATION.md](../../docs/AUTHENTICATION.md): send JSON with `credentials: 'include'` for account flows, use allowed same-site origins and keep session tokens out of local storage.

The offline design reference is generated from captured application markup and the production stylesheet with `node scripts/update-design-reference.cjs`; capture prerequisites and validation are documented in [the design validation record](../../docs/design/VALIDATION.md).

## Accessibility and layout

The shell uses top navigation on wider screens and labeled bottom navigation below 640px. Preserve the skip link, labeled inputs, keyboard focus, save/error feedback, text equivalents for allocation and reduced-motion styles. Validate new screens at 320px and increased text size.

See [the implementation and validation record](../../docs/FRONTEND_STATUS.md) for the checks actually performed. Accessibility features and automated checks do not constitute a conformance certification.
