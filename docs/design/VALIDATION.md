# Design package validation

Date: December 7, 2026. Scope: the documentation and offline visual reference, not connected product acceptance.

## Completed checks

| Check | Observed result |
| --- | --- |
| DESIGN.md structure | YAML parses; the six required sections appear in order |
| Token references | All component references resolve; only supported component properties are used |
| Token parity | All 17 colors, spacing, radii, and font-size tokens match preview.css |
| Extension metadata | JSON parses; all six examples refer to declared components |
| Local references | Markdown links, HTML links, SVG references, and anchors resolve |
| Gamut | All declared colors are within sRGB gamut |
| Contrast | Nine declared text/control pairings pass their stated minimum; exact ratios are in DESIGN.md |
| Desktop and phone reflow | No horizontal overflow at browser widths 1440, 1024, 768, 640, 390, and 320px |
| Enlarged text | No horizontal overflow at 200% root text size at 390 and 320px |
| Keyboard entry | A real Tab event focuses the skip link and shows the 3px outline |
| Contextual learning | Enter opens the native learning disclosure |
| Reduced motion | Emulated reduced motion produces a zero-duration primary-button transition |
| Field labeling | The example amount input has an associated visible label |
| Offline behavior | No external HTTP requests or browser runtime errors observed |

The browser checks used locally installed headless Chrome. Requested device widths include a browser scrollbar; actual content widths were slightly narrower. The enlarged-text check doubles the root text size rather than simulating a particular OS text-size setting.

Snapshots were generated after the layout checks and inspected visually:

- [Desktop Home](home-desktop.png): full example screen at 1440px browser width.
- [Phone viewport](home-mobile.png): 390 by 1000px, with fixed bottom navigation.

## Limits and next implementation checks

This is not a complete WCAG conformance audit, a screen-reader test, a real touch-device session, or verification of every possible focus path. Financial behavior, authentication, saving, guardian permissions, and provider freshness were not exercised. No database integration tests or quota-consuming market probe was needed for this design package.

When building the connected interface, verify the actual end-to-end journeys, full keyboard order, screen-reader announcements, real-device behavior, semantic financial tables, long amounts, localization, and all relevant state transitions. Test browser zoom separately from enlarged text. The backend limits in [PHASE2_STATUS.md](../PHASE2_STATUS.md) still apply.
