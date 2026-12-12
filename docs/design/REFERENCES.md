# Fledge design references

Revised December 7, 2026. The current specification is [DESIGN.md](../../DESIGN.md); product behavior comes from [the SRS](../SRS.md). This document records influence and limitations, not a claim to have extracted either reference product's private interface.

## Original direction

The user's initial brief combined Duolingo's short learning steps with CoinGecko's organized market information. After reviewing the first blue interface, the user rejected its sparse layout and explicitly requested `design-taste-frontend-v1`. The implemented revision uses a forest palette, Geist typography, a desktop navigation rail, a dark portfolio anchor, compact market rows, and an original paper-and-sprout learning illustration.

Fledge's palette, spacing, dimensions, copy, artwork, and layout are original decisions. Neither reference brand supplies Fledge assets or an imported token set. The system is one interface across learning and markets.

## Product references

- [Duolingo](https://www.duolingo.com/) and its [official design guidance](https://design.duolingo.com/): approachable guidance, a clear next step, and consistency. Fledge uses optional short lessons and real completion; it does not adopt trade streaks, rankings, loss recovery prompts, or the owl mascot.
- [CoinGecko](https://www.coingecko.com/) and its [brand assets](https://www.coingecko.com/en/branding): aligned names/symbols, compact rows, and clear data context. Fledge's example prices are fictional, not provider responses. Future real data must use returned attribution and actual timestamps.
- [WCAG contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html), [non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html), [reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html), and [focus visibility](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html) inform implementation requirements. Selected checks do not establish full accessibility conformance.

The earlier research located an [independent public-homepage Duolingo analysis](https://getappdesign.md/designs/duolingo). It is not an official specification or the signed-in learning experience. Fledge does not depend on a public DESIGN.md directory containing either brand.

## Local assets and implementation

Geist and Geist Mono are self-hosted through the pinned Fontsource packages. Icons use the installed Phosphor React package at regular weight. Package licenses accompany the installed dependencies. The bird mark and learning illustration are original SVG artwork in the application. No third-party mascot or source screenshot is bundled.

The [static reference](preview.html) is generated from the implemented Home DOM and production stylesheet, with local font files. Controls are disabled and links point to reference notes; it performs no saves or network calls. Run `pnpm dev:web` to use the functional interface. Desktop and phone screenshots show the actual React app, rather than a separate concept: [desktop](home-desktop.png), [phone](home-mobile.png).

## Fictional fixture

The portfolio has $100.00 total virtual USD: $70.00 cash, $20.00 Tesla xStock exposure, and $10.00 SOL exposure. Two asset types are held. The 100-cell mosaic maps exactly to those proportions; it is not a performance chart.

The compact discovery list separately demonstrates fictional quotes: Tesla xStock $274.50, NVIDIA xStock $138.20, Bitcoin $64,123.50, and SOL $142.60. These catalog quotes do not revalue the standalone portfolio fixture or feed executable trades. The Portfolio page explicitly explains that separation. Raydium has no example price, to exercise the unavailable state. No historical curve is drawn because the fixture has no time series.

The static reference begins with zero completed lessons and no saved reflections. The app records actual local knowledge-check completion and explicitly saved notes; it does not invent progress for the screenshot. Notes stay in browser storage and are not shared with a guardian.

## Maintaining the package

Keep DESIGN.md frontmatter, runtime tokens, generated reference CSS, and rendered screenshots aligned. `.impeccable/design.json` holds supporting metadata and small examples. After changing tokens or layout, rebuild the app, regenerate the reference, and repeat relevant contrast, layout, interaction, and visual checks. See [VALIDATION.md](VALIDATION.md) and [frontend status](../FRONTEND_STATUS.md).

The backend's trading gates remain authoritative. A visual reference never authorizes enabling an operation, creating a fake receipt, or presenting a local quote as a server preview.
