---
name: Fledge
description: A personal market-learning workspace for curious young adults.
colors:
  canvas: "#f6f7f6"
  surface: "#ffffff"
  surface-muted: "#f0f2f0"
  ink: "#1f2923"
  muted: "#626c65"
  border: "#dfe5e0"
  border-strong: "#849085"
  primary: "#236645"
  primary-hover: "#1d5539"
  primary-pressed: "#17442f"
  primary-soft: "#e7f0e8"
  positive: "#236645"
  positive-soft: "#e7f0e8"
  negative: "#a8323b"
  negative-soft: "#fbefed"
  warning: "#795622"
  warning-soft: "#faf3e4"
  feature: "#1c3027"
  feature-muted: "#c0d0c5"
  feature-accent: "#d1edbd"
typography:
  amount:
    fontFamily: "'Geist Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "3rem"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.065em"
  title:
    fontFamily: "'Geist Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.05em"
  heading:
    fontFamily: "'Geist Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.375
    letterSpacing: "-0.025em"
  body:
    fontFamily: "'Geist Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
  label:
    fontFamily: "'Geist Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.5
    letterSpacing: "normal"
  caption:
    fontFamily: "'Geist Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
rounded:
  sm: "6px"
  md: "10px"
  lg: "14px"
  xl: "20px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  2xl: "32px"
  3xl: "48px"
  4xl: "64px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    rounded: "{rounded.md}"
    padding: "10px 16px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-primary-active:
    backgroundColor: "{colors.primary-pressed}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.primary}"
    rounded: "{rounded.md}"
    padding: "10px 16px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "12px 16px"
  panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.xl}"
    padding: "24px"
  learning-panel:
    backgroundColor: "{colors.primary-soft}"
    textColor: "{colors.ink}"
    rounded: "{rounded.xl}"
    padding: "24px"
  portfolio-panel:
    backgroundColor: "{colors.feature}"
    textColor: "{colors.surface}"
    rounded: "{rounded.xl}"
    padding: "24px"
---

# Design System: Fledge

## Overview

**Direction: a personal market-learning workspace.** A forest-green portfolio anchor, pale learning surface, original paper-and-sprout illustration, compact market rows, and space to read form one identity. Learning feels approachable; financial information remains precise. Duolingo informs optional, short learning steps; CoinGecko informs information alignment. Neither supplies Fledge's visual theme.

Revised December 7, 2026 against the working React interface after the initial blue layout was rejected. This revision follows the user's requested `design-taste-frontend-v1` direction. [PRODUCT.md](PRODUCT.md) defines strategy, [the SRS](docs/SRS.md) defines behavior, and [reference notes](docs/design/REFERENCES.md) record source boundaries.

The YAML frontmatter is normative for primitive tokens. Explicit sRGB hex values match `apps/web/src/styles/tokens.css` and [preview.css](docs/design/preview.css). [.impeccable/design.json](.impeccable/design.json) contains supporting metadata, not another primitive token set. Implement shared components with React, Tailwind v4, Phosphor icons, and isolated Motion components.

The [offline Home reference](docs/design/preview.html) demonstrates the current visual direction. Its links lead to reference notes and its form cannot save. Use the React app for working navigation, filtering, lessons, and reflections. [Validation](docs/design/VALIDATION.md) records what was actually checked.

Use this hierarchy: current practice portfolio and data state; one next lesson matched to actual progress; compact markets; real learning progress and private reflection. Group meaningful tasks without enclosing every sentence or statistic in a card. Recognition belongs to completed learning, never trading frequency or returns.

## Colors

Use a cool off-white canvas, white working surfaces, deep forest for the portfolio, and pale green for learning. One brand hue identifies controls and selection. Gains, losses, warnings, and selected states also need wording, a sign, or shape.

| Role | Tokens | Application |
| --- | --- | --- |
| Brand | `primary`, `primary-hover`, `primary-pressed` | Controls, links, selection, and focus |
| Learning | `primary-soft` | Next lesson, learning cues, and selected navigation |
| Neutral | `canvas`, `surface`, `surface-muted` | Page, panels, quiet regions |
| Text | `ink`, `muted` | Main copy and readable supporting copy |
| Boundaries | `border`, `border-strong` | Decorative grouping and essential input boundaries |
| Semantics | `positive`, `negative`, `warning` and their soft variants | Explicit signed changes, save results, errors, data limits |
| Portfolio | `feature`, `feature-muted`, `feature-accent` | Featured surface, secondary copy, allocation mosaic |

Color never replaces a label. Green controls do not imply positive returns. Use `border-strong` for input outlines and a 3px primary focus outline with a 3px surface separation. Keep disabled controls readable with an adjacent explanation; do not rely on opacity.

The palette is sRGB. Normal text pairs must reach 4.5:1 and essential control boundaries 3:1. Check any new background, opacity, or overlay rather than assuming the base token passes everywhere. See the measured pairs in [VALIDATION.md](docs/design/VALIDATION.md).

The allocation mosaic uses `feature-accent` for cash, `#7da58b` for Tesla xStock, and `#496354` for SOL. These are decorative subdivisions of an explicitly labeled diagram; no financial meaning depends on distinguishing their colors.

## Typography

Use self-hosted Geist Variable for interface text and Geist Mono Variable for compact market quotes, counters, and supporting balance figures. Fontsource packages supply local files; no font-provider request is made at runtime. Keep system fallbacks. The primary portfolio amount uses Geist with tabular numerals.

| Style | Use |
| --- | --- |
| `amount`, 48px | Main portfolio total; 44px compact variant |
| `title`, 32px | One screen heading, naturally wrapping |
| `heading`, 18px | Section headings; 24px for the featured next lesson |
| `body`, 16px | Reading text and input fields |
| `label`, 14px | Navigation and concise explanations |
| `caption`, 13px | Supporting copy and compact controls |

Short metadata may use 11-12px; section eyebrows may use 9-10px. Neither replaces essential explanations or form labels. Keep values in rem so text enlargement works. At 200% text size, reflow controls and amounts. Long reading text stays within roughly 65 characters per line.

Use sentence case and plain copy. Financial values use `font-variant-numeric: tabular-nums lining-nums`. Show currency, unit, and period. Remaining cash, portfolio value, round return, and an asset's market change are different measures. Missing amounts are `Unavailable`, never zero. Format exact decimal-string contracts without converting stored or submitted trade amounts to binary floating point.

## Elevation

Ordinary panels are flat, with a fine border or a contrasting surface. Create hierarchy through type, spacing, and meaningful color. A primary button has only a subtle inset highlight. Press feedback is a restrained scale change. Reserve soft shadows for genuine floating surfaces; a mobile sheet still needs dialog semantics and focus management.

## Components

### Layout and navigation

- Desktop uses a fixed 228px left rail from 1024px, a compact workspace header, and a content maximum of 1400px excluding the rail.
- Below 1024px, use labeled bottom navigation with safe-area padding. Product destinations are **Home, Explore, Portfolio, Learn**. Keep Your space secondary. The active route has tint, text, and `aria-current`.
- Outer padding is 20px on phones, 32px on tablet, and 40px on wide screens. The featured pair uses a 20px gap; larger content sections use 28-32px.
- Below 768px, content becomes one column. From 768px, the featured pair uses `1.45fr 1fr`. From 1280px, the market and learning columns use the same proportions. Match keyboard, reading, and visual order.
- Keep account and optional guardian tools subordinate. Do not add permanent navigation for planned features. Learning is optional; no compulsory lesson tree blocks browsing.

### Controls, fields, and feedback

Links navigate; buttons perform actions. Primary controls use green with white text, a 10px radius, 10px by 16px padding, and a minimum 44px target. Use one primary action per decision group. Secondary controls use white, primary text, and a strong border. Hover is supplemental; all essential actions work by touch and keyboard.

Fields have visible labels, 16px text, a strong border, helper text, and an adequate target. Placeholders are examples. Errors include text, `aria-describedby`, and `aria-invalid` where applicable. Saving succeeds only after the actual write. Failed saves preserve drafts. Pending server actions retain their label, announce status, and block duplicate submissions.

Currency input uses text plus `inputmode="decimal"`, explicit `Virtual USD`, and schema validation. Preserve decimal strings. A currency symbol is presentation, not part of a stored amount.

### Panels, icons, and illustration

Use the shared panel shape with 24px padding, reduced to 20px for compact phone features. Market rows form one bordered surface. The learning path uses a flat numbered list. Neutral chips identify fixtures or classifications; only working filters are buttons.

Use Phosphor React icons at regular weight, usually 20px or 14-16px for metadata. Decorative icons are hidden from assistive technology; icon-only controls have accessible names. Never substitute emoji. The original folded Fledge bird belongs with the wordmark. A small original paper-and-sprout illustration belongs in the learning panel. Do not copy reference mascots or animate characters beside financial changes.

### Portfolio and market information

The featured portfolio shows `Practice portfolio`, virtual USD, available cash, holdings value, and actual asset count. Its example allocation mosaic is exactly 70% cash, 20% Tesla xStock, and 10% SOL, with a text equivalent. It is an allocation diagram, not historical performance. A connected total requires complete eligible valuations; round change requires actual complete observations.

Shared asset rows show identity, quote, signed change, and a navigation indicator. Keep asset name, symbol, and classification distinct. At tablet sizes align quotes to the trailing edge. Below 480px place price and change beneath the name, wrapping naturally. Secondary classifications remain available in details. Rows are at least 72px and grow with content.

Use accurate classifications: `Tokenized equity exposure`, `Native SOL reference`, `Crypto reference`, and `Solana protocol token`. BTC and ETH references are not Solana mints; an xStock is not direct share ownership. Real CoinGecko data needs returned attribution, provider time, and retrieval time. Example fixtures are labeled fictional and are never attributed as a live provider response.

Charts require actual covered history, a title, currency, period, timestamp, and text/table equivalent. Asset price history is not portfolio history. Missing intervals stay missing. No invented curves, flashing prices, or animated financial numbers.

### Learning and private reflection

The next lesson comes from actual unfinished lessons. Numbered chapters remain browsable in any order. Completion means a correctly answered knowledge check, persisted successfully. Use no fake streak, experience, ranking, or reward for buying. When all lessons are complete, offer revisiting rather than inventing progress.

Reflections are private to the learner. Current notes are saved only in this browser, with that limitation stated visibly. Pairing never implicitly shares reasons or reflections. An explicit future share action must identify content and recipient; do not show an unimplemented share control. A purchase reason follows the SRS; additional reflection is optional.

### Current screens and integration boundary

| Screen | Current implementation |
| --- | --- |
| Home | Fictional portfolio, next lesson, four example assets, real local progress, reflection |
| Explore | Eight example assets, search, category filters, ordering, reset, missing data |
| Asset detail | Classification, example quote, honest missing history, disabled trading |
| Portfolio | Fictional cash and holdings, allocation, linked asset identities |
| Learn | Three original lessons, knowledge checks, saved local completion |
| Your space | Browser-local notes, cancelable deletion, saving/privacy explanation |

The frontend currently makes no backend or market-data requests. Accounts, guest round creation/migration, server portfolios, trading previews and confirmation, history/reset, guardian flows, sharing, and recaps remain integration work. All instruments stay disabled. Authentication configuration alone does not enable trading.

Future confirmation uses the server preview, returned terms, explicit confirmation, and the same idempotency key on retries. Preserve backend gates. An expired preview or changed round/rule requires a new preview. A loss pause blocks new buys while eligible sells remain available; resuming requires the specified review. Archived rounds are preserved history; reset begins a distinct round, never a cash top-up or gain.

### States and accessibility

| State | Treatment |
| --- | --- |
| Loading | Static skeleton, reserved space, explicit loading text; preserve known facts |
| No assets or notes | Explain the empty state and offer a working next action |
| Unavailable quote/history | Explicit unavailable copy; no zero, invented chart, or bypass |
| Stale or unknown freshness | Exact known timestamps and honest freshness label |
| Incomplete total | Known cash/units with total unavailable |
| Trading disabled | Explain practice trading availability beside the disabled control |
| Save failed | Preserve draft, explain failure, never show saved success |
| Corrupt local storage | Explain recovery and show valid empty learning state |
| Selection or success | Text/checkmark plus color, announced when relevant |

Use native links, buttons, labels, radios, and headings. Provide a skip link, clear focus, route focus restoration, and polite status messages. Deletion confirmation focuses the keep action, allows cancellation, and restores useful focus. Support 320px reflow, 200% text enlargement, forced colors, and reduced motion. Do not conceal page overflow to mask layout faults.

CSS feedback uses 180ms; small state changes use 240ms and `cubic-bezier(0.16, 1, 0.3, 1)`. Motion springs use stiffness 280 and damping 28 for active navigation, modest pointer feedback, and filtered-list positioning. Exiting search rows fade over 140ms. Keep animation in isolated leaf components and use motion values for pointer position.

One decorative bird may move by 5px over five seconds while the lesson illustration is visible. This exception to the initial static guidance follows the user's requested design skill. Disable it out of view or with reduced motion. No price pulsing, fake live indicators, trade confetti, or orchestrated page entrances.

## Do's and Don'ts

- Do keep one original visual language across learning and markets, align exact numbers, expose honest data states, and make one useful next step clear.
- Do verify phone and desktop layouts, keyboard behavior, enlarged text, and actual storage results after changing shared components.
- Do keep this specification, runtime tokens, the offline reference, and rendered screenshots aligned.
- Do not copy reference mascots, gamify returns, pressure a trade, fabricate saved progress, or promote planned integrations into implemented behavior.
- Do not add deposits, withdrawals, wallet connection, swaps, or cash-value rewards. A guardian cannot trade for the learner or read private reflections by pairing.
- Do not enable confirmation using a locally calculated quote, change backend safety gates for a screenshot, or invent charts to fill space.
