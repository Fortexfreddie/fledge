# Fledge — Product Proposal

**Tagline:** Room to learn. Freedom to grow.

**Status:** Hackathon proposal; product-demand assumptions still need validation.

## Summary

Fledge is a parent-guided investing education experience for teenagers. It lets a teen practice portfolio decisions using CoinGecko market data for supported Solana assets, while a parent or guardian sets practice rules. The teen can make simulated trades independently within those rules and ask for an exception when a decision crosses a boundary.

The hackathon MVP is a simulated portfolio with paper trades only. It does not submit transactions to Devnet or Mainnet, connect a wallet, or use real money. It is an educational product, not an investment adviser, brokerage, wallet, or custody service.

## Problem

Teenagers may encounter investing as abstract theory, without seeing how choices play out, or encounter markets before they understand risk. Parents may want to encourage financial independence but lack a structured way to let a teen practice while still offering guidance.

This is a plausible product problem, not yet a proven demand claim. Interviews with teens and parents should test whether this is a real pain point and which boundaries and learning tools matter most.

## Target users

- **Primary user:** a teenager learning how investing works.
- **Supporting user:** a parent or guardian who sets practice limits and can respond to requests.

The initial experience should focus on teenagers rather than younger children. This keeps the product scope clearer and reduces unnecessary handling of sensitive information about minors.

## Proposed solution

Fledge provides a paper-trading portfolio that uses real CoinGecko market data as a reference. A parent sets a virtual starting balance and practice rules, such as which assets are available, a maximum allocation to one asset, or optional limits on trade size or frequency. The teen makes simulated buy and sell decisions within those rules. If a decision would cross a limit, Fledge explains the boundary and can let the teen request an exception.

CoinGecko prices inform the simulation; they are not executable Devnet quotes or guaranteed trade fills. The learning goal is thoughtful decision-making and understanding—not frequent trading or maximizing simulated returns. Practice balances and gains have no cash value and are not transferred to a parent.

### Core experience

1. A parent or guardian sets a virtual starting balance and practice rules.
2. The teen explores a curated set of supported Solana assets and sees CoinGecko market information.
3. The teen places a simulated buy or sell; Fledge updates the paper portfolio using its clearly disclosed pricing and fill assumptions.
4. Fledge checks each simulated trade against the parent's rules and allows actions that are within the limits.
5. If a trade would cross a limit, Fledge explains why and can offer a request-for-approval flow.
6. The teen can review portfolio changes and reflect on the decision. A loss-limit pause may stop new risk-increasing paper trades while still allowing the teen to sell or reduce a position.

## Hackathon fit

**Recommended track: Consumer Apps.** The main product is a direct-to-user learning experience, and the Consumer Apps track explicitly welcomes useful apps built around CoinGecko data. Its examples include tokenized-stock and real-world-asset experiences on Solana.

For the MVP, Fledge's Solana connection is CoinGecko's indexed on-chain market data for supported Solana assets, such as token prices, pool liquidity, and available OHLCV history. The paper trades themselves are simulated in Fledge; there are no blockchain transactions or wallet connection in this phase. Do not claim the Devnet trading feature is part of the hackathon submission.

### Hackathon constraints recorded

- Build window: **December 1–15, 2026**.
- Submission deadline: **December 15, 2026, 23:59 UTC**.
- Results announced: **December 22, 2026**.
- One project may be submitted to one track; a team may enter other tracks with different projects.
- Projects must use CoinGecko data as a core part of the product and meaningfully use Solana.
- Existing projects need a clearly separate feature built during the hackathon, described in the README.
- Submission requires a working app/demo, public GitHub repository, demo video up to three minutes, and a README with setup, API/Solana usage, screenshots, and an `.env.example` without real keys.

See the [official Consumer Apps listing](https://superteam.fun/earn/listing/long-tail-consumer-apps-with-coingecko-data) for the full and current rules.

## Data and feasibility check

CoinGecko documents:

- Current on-chain token prices by network and token address, including Solana.
- Token OHLCV history for charting, subject to pool tracking and plan limits.
- On-chain token and pool data that can help display context such as liquidity.

The hackathon listing offers registered builders complimentary Analyst API access through **December 31, 2026**. Its access form is due **December 12, 2026, 23:59 UTC**. API access is therefore available for a hackathon build, subject to successfully claiming it and complying with the access terms.

**Asset-coverage caveat:** CoinGecko's support for on-chain tokens and the track's RWA examples do not guarantee that every desired stock-linked token has suitable Solana data. Before committing to a stock-focused asset list, verify the exact token addresses and confirm that the API returns usable prices and historical data. Show token market prices as token market prices; do not imply that they guarantee the value of an underlying stock.

**Simulation caveat:** CoinGecko market data represents indexed market activity, not a Fledge order book or an executable quote on Solana Devnet. Any assumed trade fill, fees, or slippage must be disclosed as part of the simulation. The MVP does not require or use Devnet tokens.

### What CoinGecko does not provide for Fledge

CoinGecko provides market data, not the product's parent controls, simulated portfolio ledger, rule checks, age-appropriate explanations, or approval workflow. Those are Fledge product responsibilities and should be described as such. Parent rules constrain Fledge's simulated trades only; they do not control funds or protect real capital.

## MVP scope

- Parent/guardian-set virtual starting balance and a few understandable practice rules (for example, an allowed asset list, maximum position size, optional trade-size/frequency limits, or a pause after a defined simulated loss).
- Simulated portfolio with a small, verified list of assets.
- CoinGecko-powered current price and, where available, historical chart data.
- Simulated buys and sells, with clear price, timestamp, and fill assumptions.
- A clear explanation and optional parent-request flow when a rule is reached.
- A simple portfolio review focused on learning and risk awareness; a loss pause can block new risk-increasing simulated trades while leaving sells available.

## Out of scope for the hackathon MVP

- Real-money investing or trading.
- Custody, brokerage, or execution of transactions.
- Devnet transactions, Devnet swaps, wallet connection, and Devnet test-token balances. These may be explored as a separate future phase after the paper-trading experience; Devnet tokens have no real-world value.
- Claims that Fledge gives personalized investment advice.
- Public rankings or rewards based on portfolio returns.
- Putting children's identities, family messages, or learning history on-chain.
- A large catalog of assets before data coverage is verified.

## Key risks and open assumptions

1. **Need validation:** interview teens and parents to check whether the problem and proposed workflow matter to them.
2. **Asset availability:** verify exact Solana tokenized-asset coverage and data quality before promising stock support.
3. **Price interpretation:** token prices can differ from the value of a referenced asset; label this clearly.
4. **Youth privacy and safety:** minimize personal data and keep real funds and trading out of scope.
5. **Educational quality:** explanations should support learning without presenting simulated performance as a prediction or recommendation.

6. **Simulation confidence:** simulated fills do not reproduce real liquidity, execution, or emotional stakes. Explain those limits and avoid presenting practice returns as proof of trading skill.

## Future direction (not part of this MVP)

After the paper-trading experience is established, Fledge could explore signed practice transactions on Solana Devnet using test assets and parent-defined rules. This would still involve no real funds. Solana's documentation notes Devnet tokens are not real and the ledger can reset. Jupiter's official swap programs are deployed on Mainnet, so Devnet swaps would require verifying another compatible venue or designing a Fledge sandbox; no Devnet trading integration is assumed in this proposal.

## Proposed positioning

> **Fledge helps teenagers learn investing through simulated portfolios using real Solana market data, with parent-set boundaries that let them practice independently and ask for guidance when they reach a limit.**

## Sources

- [Long Tail hackathon overview](https://superteam.fun/earn/hackathon/long-tail)
- [Consumer Apps track: requirements, judging, access, and submission details](https://superteam.fun/earn/listing/long-tail-consumer-apps-with-coingecko-data)
- [CoinGecko on-chain token price endpoint](https://docs.coingecko.com/reference/onchain-simple-price)
- [CoinGecko token OHLCV endpoint](https://docs.coingecko.com/reference/token-ohlcv-token-address)
- [Solana clusters: Devnet is for testing](https://solana.com/docs/core/clusters)
- [Jupiter development basics: deployment is Mainnet-only](https://developers.jup.ag/docs/get-started/development-basics)
- [FINRA on frequent intraday trading risks](https://www.finra.org/investors/insights/frequent-intraday-trading)
- [SEC Investor Advocate remarks on trading gamification](https://www.sec.gov/newsroom/speeches-statements/fleming-sec-speaks-101321)
- [Anginer et al., Trading Simulations and Real Money Outcomes](https://doi.org/10.1080/15427560.2023.2203496)

## Planned project documents

These are the next planning artifacts; they are not drafted yet:

1. Product requirements / SRS.
2. Hackathon roadmap and scope priorities.
3. User workflows and low-fidelity wireframes.

Visual design and UI technology choices can be discussed after the workflows and wireframes are agreed.
