# Design package validation

Date: December 9, 2026. Scope: the implemented example UI and its matching offline reference after the backend authentication pull. This supersedes the initial blue-reference record from December 7.

## Completed checks

| Check | Observed result |
| --- | --- |
| DESIGN.md frontmatter | YAML parses; 20 colors, five radii, eight spacing values, and six typography sizes match runtime tokens |
| Reference token parity | Generated preview.css begins with the exact runtime token stylesheet; all 44 custom properties are retained |
| Component references | All frontmatter token references resolve; supporting JSON and six component examples parse |
| Local assets | Referenced files and 11 bundled font files resolve; both font licenses are included |
| Local documentation links | Relative file targets in the design specification and supporting documents resolve |
| Palette | Eleven declared text/control contrast pairings meet their stated threshold |
| Production UI layouts | Nine routes at 1440, 1024, 768, 640, 390, and 320px, plus 200% text at 390 and 320px: 72 checks, no horizontal overflow |
| Production UI interactions | All 25 checks passed, including search/filter/reset, route focus, knowledge checks, persistence, deletion, corrupt storage, and failed-save draft preservation |
| Offline reference layouts | Eight viewport/text-size checks passed, including 320px and 200% text |
| Keyboard and motion | Visible 3px skip-link focus, working app focus restoration, and zero CSS transition duration with reduced motion |
| Reference limitations | No script, active form, external HTTP request, or uncaught error; reference navigation anchors resolve |
| Fonts and screenshots | Geist is actually rendered; current desktop and phone app captures were visually inspected |

The browser checks used locally installed headless Chrome against the production preview. The offline reference was also opened directly through a file URL. Enlarged-text checks double the root font size; they do not simulate every browser zoom or OS text-size setting.

## Measured contrast

| Foreground / background | Ratio |
| --- | --- |
| Ink / canvas | 13.97:1 |
| Muted / surface | 5.45:1 |
| Muted / surface-muted | 4.84:1 |
| White / primary | 6.87:1 |
| Primary / primary-soft | 5.90:1 |
| Positive / positive-soft | 5.90:1 |
| Negative / negative-soft | 5.86:1 |
| Warning / warning-soft | 6.00:1 |
| Border-strong / white | 3.33:1 |
| Feature-muted / feature | 8.70:1 |
| White / feature | 13.99:1 |

Normal text pairs use a 4.5:1 minimum. Essential control boundaries use 3:1. These values apply to the declared solid pairs, not arbitrary opacity or overlay combinations.

## Reference generation

The [HTML reference](preview.html), [stylesheet](preview.css), [desktop capture](home-desktop.png), and [phone capture](home-mobile.png) derive from the actual application. Navigation leads to reference notes and forms are disabled. This static page does not implement accounts, saving, market requests, or trading.

After building `apps/web`, capture the current Home DOM with navigation links changed to `#reference-notes`, form controls disabled, and transient inline animation styles removed. Place that DOM and the two app screenshots under `.local/web-review/` as `home-dom.html`, `home-desktop.png`, and `home-mobile.png`. Run `node scripts/update-design-reference.cjs` to regenerate the reference, local font assets, license files, and screenshots. Repeat the relevant browser and token checks after regeneration.

## Limits

These checks are not a full WCAG audit, screen-reader session, real-phone test, production security review, or connected product acceptance. Authentication endpoints were reviewed for integration requirements; no real account, recovery email, provider request, database migration, or paid market probe was performed for this UI continuation. See [frontend status](../FRONTEND_STATUS.md) for unit/build checks and current toolchain limits, and [backend status](../PHASE2_STATUS.md) for existing integration gates.
