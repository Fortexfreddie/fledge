# Fledge

## Register

product

## Users

Fledge serves people learning about investing, with teenagers and young adults as the design audience. Prior market knowledge is not required. A learner can practise alone or choose guidance from a parent or guardian. The audience description is not an age gate or a request to collect dates of birth.

Learners need to understand a decision before making it, see its effect on a practice portfolio, and revisit their reasoning. Guardians need clear rules and requests for each linked learner without access to private learning content unless it is explicitly shared.

## Product Purpose

Room to learn. Freedom to grow.

Fledge connects real market information to simulated portfolio decisions using virtual US dollars. The intended result is better understanding of fractional units, allocation, cost, and gains and losses. Returns, trade frequency, and time spent in the app are not learning scores.

The agreed behavior lives in [docs/SRS.md](docs/SRS.md). This file describes the design strategy; it does not change that scope. The requirements remain the authority for guest practice, optional sign-in, optional guardian guidance, privacy, and preserved practice rounds.

## Brand Personality

**Encouraging, clear, grounded.**

Speak to a capable beginner. Explain one unfamiliar concept at the moment it helps. Give a direct next step and enough information to make a choice. Use warm language without baby talk, trading bravado, urgency, or promises about future results.

Duolingo informs learning guidance and feedback. CoinGecko informs readable asset information and financial summaries. Fledge has its own color tokens, type scale, navigation, and original bird mark. References are documented in [docs/design/REFERENCES.md](docs/design/REFERENCES.md).

## Anti-references

- **Duolingo surface cloning:** copied mascots, logos, sound effects, streak mechanics, or an entire compulsory course map.
- **Professional trading terminals:** crowded tickers, order books, flashing prices, excessive chart controls, or jargon before explanation.
- **Casino-style investing:** confetti for gains, return leaderboards, rewards for trading, loss-recovery prompts, or manufactured urgency.
- **Generic dashboard bento grids:** every sentence inside a card, equal prominence for unrelated metrics, or decorative charts without data.
- **Childish school software:** baby talk, oversized characters on financial screens, or treating an adult beginner like a small child.

## Design Principles

1. **Make the decision understandable.** Use a clear amount, asset type, practice-money label, price status, and consequence before asking for confirmation.
2. **Teach in context.** Place short explanations next to allocation, fractional units, average cost, and purchase reasons. Let the user continue practising without completing a separate curriculum.
3. **Recognize reflection.** Encourage reviewing a decision or understanding a concept. Present gains and losses with the same calm hierarchy.
4. **Let practice begin independently.** Guardian linking and sign-in support the experience. They are not compulsory onboarding steps in the intended guest flow.
5. **Show the state that actually exists.** Missing values, unavailable trading, unsaved content, incomplete observations, and unimplemented capabilities need accurate visible states.
6. **Preserve ownership and context.** Keep private notes private, separate practice rounds, and make saving and sharing explicit.

## Accessibility & Inclusion

Target WCAG 2.2 AA for the implemented essential journeys. This is a design requirement, not a claim of certification. Include keyboard use, visible focus, semantic labels, readable numbers, text equivalents for charts, reduced motion, and reflow at a 320 CSS-pixel viewport.

Use at least 4.5:1 contrast for normal text and 3:1 for large text and essential control boundaries. Gains, losses, pauses, warnings, and selection need text or shape in addition to color. Design touch controls around a 44 by 44 CSS-pixel target with adequate separation.

## Delivery State

The repository contains a backend, shared contracts, a simulation engine, and a React/TypeScript consumer interface in `apps/web`. The connected interface provides guest-device and account-owned virtual practice, market browsing, simulated trading where the server reports eligibility, family controls, private learning, and interactive chart/portfolio studies. The recorded RAY walkthrough separates historical prices from its hypothetical $100 portfolio. Each implementation has its own limits; none is a real-money investing service. See [frontend status](docs/FRONTEND_STATUS.md) and the [Phase 7E/7F implementation handoff](docs/LEARNING_7EF_STATUS.md).

Provider history/retention, source/unit eligibility, live-reference availability, account/privacy release review, and educational usability retain their specific documented limitations. Authentication does not override market or execution gates; see [docs/PHASE2_STATUS.md](docs/PHASE2_STATUS.md), [market validation](docs/MARKET_DATA_VALIDATION.md), and [the 7E/7F handoff](docs/LEARNING_7EF_STATUS.md).

The design reference is [docs/design/preview.html](docs/design/preview.html). It is an original, offline visual example with fictional data. It is not a connected consumer application or evidence that backend gates have been resolved.
