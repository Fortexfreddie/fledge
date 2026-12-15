# Fledge public entry

- `/` and `/welcome` serve the same public landing page. Both use the existing session provider, outside the workspace layout, data readers and Pip tour. The landing logo links to `/`.
- `/workspace` serves the existing market workspace. Its logo, navigation tabs, guest browsing and return links lead here. A shared link such as `/?asset=solana` becomes `/workspace?asset=solana` by replacing the current history entry, retaining the query and fragment. Other routes keep their existing URLs.
- For a separate review preview, run `pnpm --filter @fledge/web exec vite --host localhost --port 5174 --strictPort` and open [the landing page](http://localhost:5174/) or [the workspace](http://localhost:5174/workspace). Vite proxies `/api` to `127.0.0.1:3000`. See the [README](../README.md) for regular startup. Guest storage is origin-specific; account submissions require an origin allowed by the API.

## Visitor journey

**Get started**, **Start practising** and the footer’s **Workspace** link open `/workspace` without requiring registration. A restored session changes **Sign in** to **My account** and stays signed in when entering the workspace. It does not redirect the visitor. **Try the $3 challenge** jumps to the on-page comparison; the result links to `/learn/three-dollars` for the full exercise. **Family & invitations** opens `/family`.

Pip and the practice note are original SVG illustrations in `apps/web/src/assets/landing/`. The layout adapts to phone and desktop widths and enlarged text. The mobile menu, skip link, choice buttons and native disclosure controls work with a keyboard. The result heading receives focus when the calculation returns.

## Challenge and attribution

Two separate portfolios start with $100 virtual USD, put $20 into one asset each, and keep $80 in cash. Revaluation uses the recorded December 5 and 6, 2026 UTC closes from the RAY/USDC and JUP/USDC pools on Solana. After the visitor picks an answer, the page requests a $3 preview from the existing public `GET /api/v1/learning/market/two-pools-v1?amountUsd=3`. It uses the API’s allowed/blocked flags and cent limits: $3 fits only in JUP’s portfolio (24.46%, $3.54 maximum); RAY would exceed the 25% example limit (25.47%, $2.51 maximum).

The page credits CoinGecko and GeckoTerminal and exposes the pool links, prices, dates, and retrieval times in the source details. These are historical observations, not executable quotes or investment recommendations. The comparison excludes fees and slippage. No account, trade, portfolio change, or XP is created by this demo. An unavailable or mismatched response shows a retry and a link to the first lesson rather than substitute values. See [Market Missions](MARKET_MISSIONS.md) for the recorded inputs, calculation policy, and data retention and distribution requirements before publication.

## Browser checks

After `pnpm build`, run `node scripts/check-market-ui.mjs` for market navigation and shared asset links. With the local test database configured, run `node scripts/check-family-ui.mjs guest localRecords startingView` separately from other database tests for guest entry, local records and signed-in navigation. `node scripts/check-learning-ui.mjs guest` starts at the workspace on localhost port 5173; set `FLEDGE_WEB_PORT` to `5174` to test the separate preview.
