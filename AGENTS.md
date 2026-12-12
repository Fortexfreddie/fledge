# Working on Fledge

## Read before changing the interface

1. [PRODUCT.md](PRODUCT.md): users, tone, design principles, and anti-references.
2. [docs/SRS.md](docs/SRS.md): required product behavior and acceptance scenarios.
3. [DESIGN.md](DESIGN.md): normative visual tokens, components, layouts, and states.
4. [docs/PHASE2_STATUS.md](docs/PHASE2_STATUS.md): current integration limits.
5. [docs/design/REFERENCES.md](docs/design/REFERENCES.md) and [the visual reference](docs/design/preview.html): rationale and a concrete example.

These instructions apply to this repository. More specific instructions in a nested AGENTS.md apply within that directory. The user's current task defines the authorized scope.

## Authority and scope

- Use the SRS for product behavior, `packages/contracts/src/index.ts` for API payloads, PRODUCT.md for design strategy, and DESIGN.md for visual decisions. Visual references do not override behavior or contracts.
- Reuse the existing toolchain and components when implementing an interface. The design package does not select a frontend framework or authorize replacing backend code.
- Keep changes focused on the requested task. Do not promote planned features into claims of implemented behavior.
- Preserve existing private configuration. Do not inspect, print, or copy `.env`, credentials, bearer tokens, or API keys into design artifacts or logs.

## Visual implementation

- Use DESIGN.md tokens for color, typography, spacing, radii, and component variants. Reuse one shared implementation of each component.
- Keep a single Fledge visual language across learning and market screens. Duolingo and CoinGecko are research references, not separate themes to switch between.
- Keep numerical information readable with tabular numerals and explicit units. Apply the approved numeric policy when formatting amounts; formatting must not change stored or submitted decimal strings.
- Implement phone and desktop layouts. Essential actions must work without hover, retain visible keyboard focus, and remain reachable at narrow widths and increased text size.
- Implement relevant default, hover, focus, pressed, selected, disabled, pending, error, and success states. Use semantic HTML before ARIA.
- Respect reduced motion. Use motion for feedback or a state change, not page-load choreography or financial excitement.
- Use original artwork or appropriately licensed assets. The local bird mark is original; it is not either reference product's mascot.
- Keep normative values in DESIGN.md frontmatter. When changing tokens, update `docs/design/preview.css` and the rendered reference in the same task. `.impeccable/design.json` contains supporting metadata and examples, not a competing token set.

## Product constraints for every screen

- Label balances and transactions as practice using virtual USD. Do not introduce deposits, withdrawals, wallet connection, swaps, or cash-value rewards.
- Support the intended guest-first solo journey. Sign-in, guardian linking, and migration must have the permissions and saving behavior specified in the SRS.
- A guardian cannot place a trade on a learner's behalf. Pairing does not grant access to private reasons or reflections. Permission checks belong on the server as well as in the interface.
- Do not reward returns, trading frequency, daily trading streaks, or trading to regain losses. Learning acknowledgements must describe a real completed learning action.
- Identify tokenized equity exposure accurately. BTC and ETH coin references are not Solana-native tokens. Render the returned CoinGecko attribution wherever its market data is shown.
- Display missing data as unavailable, not zero. Distinguish provider update time from retrieval time. Never invent prices, chart history, valuations, or saved observations.
- Treat archived rounds as preserved history. A reset starts a distinct round; it is not a cash top-up, sale, or investment gain.

## Backend integration boundary

All instruments currently return `tradeEnabled: false`; `TradingRuntime` rejects live-policy-dependent operations with `LIVE_TRADING_DISABLED`. Authentication configuration alone does not enable those operations. See `apps/api/src/modules/trading/runtime.ts` and `apps/api/src/modules/market/registry.ts`.

- Render unavailability states using the API's actual result. Do not enable confirmation based on a locally calculated price or change backend gates to make a screen work.
- Use server previews and returned terms for signed-in confirmations. Prevent repeated submissions and preserve the same idempotency key when retrying the same confirmation or lifecycle command.
- Handle expired previews, changed round/rule versions, insufficient data, failed requests, and account changes explicitly. Do not display success until the relevant save or confirmation succeeds.
- A loss pause blocks new buys while eligible sells remain available. Resuming requires the specified review; price recovery alone does not resume practice.
- An explicit fixture preview must be visibly labeled, isolated from connected mode, and perform no real trading or provider requests. Never use a silent mock fallback after an API error.

## Verification and handoff

- For interface changes, check phone and desktop layouts, narrow reflow, keyboard navigation, focus visibility, reduced motion, and relevant empty/error/pending states.
- For chart changes, verify the text/table equivalent, currency, coverage period, and missing-data behavior.
- For this documentation package, validate local links, machine-readable tokens, token parity with reference CSS, contrast pairs, and `git diff --check`. Browser screenshots verify the reference rather than backend functionality.
- Run tests appropriate to behavior changes. Documentation-only changes do not require database integration tests or quota-consuming market probes.
- Report what changed, what was verified, and remaining integration limitations. Do not claim that static reference screens are a working application.
