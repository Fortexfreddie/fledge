# Fledge interface

React 19, TypeScript, React Router, Vite, and Tailwind v4. The interface follows the tokens and patterns in the root [DESIGN.md](../../DESIGN.md). Geist fonts are self-hosted through Fontsource; icons use Phosphor React. Isolated Framer Motion components handle active navigation, filtered lists, pointer feedback, and the small learning illustration. Native HTML provides form and navigation semantics. No image service, runtime font provider, account, or API key is needed.

## Development

Run commands from the workspace root with the documented Node/pnpm toolchain:

```powershell
pnpm dev:web
pnpm build:web
pnpm preview:web
pnpm --filter @fledge/web typecheck
pnpm --filter @fledge/web test
```

Development listens on `127.0.0.1:5173`; production preview uses `127.0.0.1:4173`. Both require the port to be free. The production output is `apps/web/dist`. Configure a production static host to serve `index.html` for application paths, including directly opened asset and lesson links. Assets and missing static files should retain their normal responses.

## Structure

- `src/App.tsx`: shared shell, routing, navigation, skip link, and focus restoration.
- `src/styles/tokens.css`: the exact normative DESIGN.md tokens; update the design reference together with any future token change.
- `src/styles/app.css`: Tailwind theme and shared components, responsive layouts, reduced motion, and forced colors.
- `src/components`: reusable buttons/links, icons, asset rows, portfolio overview, learning state, and reflection form.
- `src/pages`: Home, Explore, asset detail, Portfolio, Learn, lesson detail, Your space, and missing-page handling.
- `src/lib/content.ts`: explicitly fictional example catalog, portfolio, and original lesson content.
- `src/lib/model.ts`: exact string-based example currency formatting, asset filtering, and validated browser-storage boundaries.
- `test/model.test.ts`: storage corruption/failure, exact decimal presentation, and discovery behavior tests using Node's built-in test runner.

## Example mode and data

Example mode is always visibly labeled. Financial fixtures are isolated from the backend; they are not fallback quotes or trade inputs. Raydium intentionally has an unavailable price. No history curve is fabricated. The displayed decimal strings are formatted without floating point conversion or rounding; this does not establish a live numeric policy.

Only actual completed knowledge checks and explicitly saved reflections persist, under `fledge.example-learning.v1` in local storage. Records are versioned and validated on read and write. Storage failure shows an error and preserves the reflection draft. The example holds at most 20 reflections of 1,000 characters each. Deletion requires a second action. Nothing is sent to a server or a guardian, and no credentials are stored. People with access to the browser can access these notes; browser data deletion removes them.

Guest round setup, accounts, live market data, server-backed portfolios, trading previews/confirmations, round history/reset, guardian pairing, migration, and sharing remain integration work. Preserve the backend's existing trading gates. Do not turn a local calculation or example quote into an executable trade.

The backend now owns email/password authentication with HttpOnly cookie sessions. When adding account flows, follow [AUTHENTICATION.md](../../docs/AUTHENTICATION.md): send JSON with `credentials: 'include'`, use allowed same-site browser/API origins, and keep session tokens out of local storage. The current example remains independent of those endpoints.

The offline design reference is generated from captured application markup and the production stylesheet with `node scripts/update-design-reference.cjs`; capture prerequisites and validation are documented in [the design validation record](../../docs/design/VALIDATION.md).

## Accessibility and layout

The shell uses a 228px navigation rail from 1024px and labeled bottom navigation below it, with safe-area padding. Featured content becomes one column below 768px. At wide sizes, the market list sits beside learning and reflection. Components wrap at narrow widths and enlarged text sizes. Focus follows route changes; a visible skip link, labeled inputs, native radios, live save/error feedback, text equivalents for allocation, and reduced-motion/forced-colors styles are included. Decorative illustration motion stops offscreen or when reduced motion is requested. Validate new screens at 320px and at 200% text size.

See [the implementation and validation record](../../docs/FRONTEND_STATUS.md) for the checks actually performed. Accessibility features and automated checks do not constitute a conformance certification.
