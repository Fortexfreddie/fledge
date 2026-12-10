# Fledge: Design & Product Revamp Blueprint (CoinGecko × Duolingo)

## 1. Product Vision & Core Context
**Fledge** is a practice investing app built specifically for teenage learners. It connects live **CoinGecko market data** to a simulated portfolio in **virtual USD**, allowing learners to buy and sell fractional units, journal and review their trade reasoning, and optionally follow guardrails set by a linked guardian.

### Current UI Audit & Revamp Goals
Looking at the current web prototype (`Home / Workspace Overview`):
* **What Works Well:** The dark forest-green canvas, lime accent cards (`$100.00 Practice portfolio`), and calm, non-gambling tone (*"Your space to figure it out"*, *"Grow at your own pace"*) establish trust and reduce financial anxiety.
* **What Needs a Solid Revamp:**
  1. **Low Contrast & Flat Hierarchy:** Light-on-lime text (e.g., *"Total value in virtual USD"* on the bright lime card) lacks contrast, and buttons feel flat rather than tactile and rewarding.
  2. **Disconnected Learning & Markets:** The `Explore` (CoinGecko data) and `Learn` (`2/3`) tabs feel like separate utilities rather than an integrated, progressive experience.
  3. **Missing Interactive Guidance & Guardrail Visibility:** Trade journaling, guardian rules, and interactive chart coaching are not yet surfaced as playful, guided UI loops.

---

## 2. Visual Identity & Color System (Revamped)

### Dual-Mode Palette (Calm Dark Default + Crisp Light Mode)
Retain Fledge’s signature botanical dark mode while boosting text legibility and adding Duolingo-style depth:
* **Primary Canvas (Deep Forest):** `#0B1410` (main background) and `#122019` (elevated cards/sidebar).
* **Fledge Lime (Primary Brand & Growth):** `#7CE838` (high-energy accents, progress fills, primary CTAs) paired with `#0B1410` dark ink text for WCAG AAA contrast.
* **Market Trend Colors:**
  * **Bullish / Positive (`+24h`):** `#58CC02` (Duolingo Feather Green)
  * **Bearish / Dip (`-24h`):** `#FF5A5F` (Soft Coral Red—avoids harsh casino-red panic triggers)
* **Guardian & Safety Accent:** `#38BDF8` (Sky Blue badges for guardian rules, spending caps, and safety shields).
* **Tactile 3D Buttons:** Replace flat pill buttons (like *"Start this lesson"*) with Duolingo-inspired chunky rounded buttons (`16px` radius) featuring a solid `4px` bottom lip (`#46A302` under `#7CE838`) that physically depresses on click/tap.

### Typography
* **Headings & Mascot Coaching:** **Nunito** or **Plus Jakarta Sans** (ExtraBold/Bold, rounded letterforms) for approachable headers, streak counters, and lesson prompts.
* **Financial Data & Tables:** **Inter** + **JetBrains Mono** with `font-variant-numeric: tabular-nums` so live CoinGecko prices, fractional units, and virtual USD balances align cleanly without horizontal jitter.

### Expressive Mascot ("Pip" the Fledgling Bird)
Evolve the current sprout/leaf icon into **Pip**, a flat-vector fledgling bird mascot rendered in Duolingo’s expressive geometric style:
* **On `Home`:** Celebrates streak milestones and prompts trade reflection (*"You bought 0.0015 BTC yesterday—want to review how your thesis is holding up?"*).
* **On `Explore` (Charts):** Acts as a magnifying-glass tour guide on price spikes and dips.
* **On `Trade Ticket`:** Gently checks in when a teen tries to break a personal or guardian rule.

---

## 3. Revamped 4-Pillar Workspace Architecture

Keep the clean left sidebar (`Home`, `Explore`, `Portfolio`, `Learn`) plus a dedicated **Guardian & Rules Pill** in the top utility bar (replacing the generic `Example mode` badge).

### A. `Home` (Command Center & Daily Loop)
* **High-Contrast Portfolio Hero Card:** Darkened slate-green card (`#16281F`) with a glowing lime accent border, displaying **$100.00 Virtual USD** in crisp white/lime (`#7CE838`), split clearly into **Available Cash ($70.00)**, **Invested Assets ($30.00)**, and **Active Rules Status**.
* **"Next Step" Duolingo Path Preview:** Replace the static *"Meet your practice money"* card with an interactive, visual stepping-stone progress track showing the current lesson node, XP reward, and how completing it unlocks new market tools.
* **Reflection & Journal Queue:** A bite-sized card prompting the teen to review past trades (*"2 trades ready for a 30-second check-in"*), rewarding XP for thoughtful reasoning regardless of whether the asset went up or down.

### B. `Explore` (Progressive CoinGecko Data Tables)
Integrate live CoinGecko market data without overwhelming beginners using **Level-Gated Columns**:
* **Starter View (Units 1–2):** Displays only **Asset Name/Ticker**, **Live Price (USD)**, **24h Change (%)**, and a thick, rounded **7-Day Sparkline**.
* **Intermediate View (Units 3–4 Unlocked):** Unlocks **Market Cap**, **24h Volume**, and **Category Tags** (Layer 1, DeFi, Stablecoins) with interactive "Tap-to-Translate" tooltips explaining each metric in plain English.
* **Guided Trade Ticket (Fractional Buying/Selling):**
  * Lets learners enter a virtual USD amount (e.g., `$5.00`) and see the exact **fractional units** calculated in real time.
  * **Mandatory "Why This Trade?" Chip Selector:** Before confirming a simulated order, the teen taps 1–2 quick reason tags (e.g., *Long-term conviction*, *Testing a dip*, *Diversifying*) or writes a 1-sentence note—saving directly to their trade journal.
  * **Live Guardian Check:** Displays a friendly status bar (*"Within your $15/trade limit • 3/3 trades remaining this week"*).

### C. Interactive "X-Ray" Trading Chart Guide
Transform raw CoinGecko price charts into a playful, interactive learning canvas:
1. **Progressive Chart Modes:**
   * *Beginner:* Smooth rounded area/line chart with clean price callouts.
   * *Unlocked (Level 3+):* Rounded OHLC candlesticks with toggleable **Volume** and **7-Day Moving Average** overlays.
2. **Interactive "Hotspot" Pins:** Pulsing Pip mascot pins anchored to notable historical moves on the chart (e.g., a 12% rally or sharp pullback). Clicking a pin opens a speech bubble explaining *what happened* in plain, non-jargon language.
3. **"Predict the Next Candle" Mini-Game:** A toggleable **Practice Mode** on historical charts that hides the final 5 candles and asks the learner to predict **Up** or **Down** based on trend clues, awarding XP and explaining the outcome immediately.
4. **Long-Press Candle Anatomy:** Hovering or pressing any single candlestick opens an X-ray tooltip visually labeling the **Open, High, Low, and Close** so teens learn chart mechanics organically.

### D. `Portfolio` (Allocation, Trade Journal & Guardian Rules)
* **Diversification Health Shield:** A gamified meter that visualizes concentration risk. If a learner puts >50% of their virtual USD into one volatile coin, the shield cracks and Pip suggests a 2-minute lesson on diversification.
* **Decision Replay Log:** Pairs every fractional holding with the learner's original purchase note, entry price, and current performance—teaching teens to evaluate *process over luck*.
* **Guardian Guardrails Panel (Transparent & Collaborative):**
  * Clearly displays optional rules set with a linked guardian (e.g., *Max 25% per asset*, *24-hour cooldown after a 10% loss*, *Max 5 trades per week*).
  * Breaking or approaching a rule triggers a friendly coaching pause rather than a punitive error screen.

### E. `Learn` (Winding Duolingo Curriculum Path)
Organize lessons into a vertical winding path where each completed unit unlocks real capabilities inside `Explore` and `Portfolio`:

| Unit | Lesson Theme | Interactive Exercise | Unlocked Platform Feature |
|---|---|---|---|
| **Unit 1** | **Practice Money & Fractional Units** | Calculate how much `0.0025` of a coin costs at different prices | Unlocks **Fractional Buy/Sell Ticket** |
| **Unit 2** | **Reading Price & 24h Sparklines** | Spot uptrends, downtrends, and sideways chop on mini-charts | Unlocks **7-Day & 30-Day Chart Toggles** |
| **Unit 3** | **Market Cap vs. Coin Price** | Compare a $0.50 coin with huge supply vs. a $100 coin with low supply | Unlocks **Market Cap & Supply Columns** |
| **Unit 4** | **Candlesticks & Volatility** | Complete 3 rounds of *"Predict the Next Candle"* | Unlocks **Candlestick Chart Mode** |
| **Unit 5** | **Risk, Position Sizing & Journaling** | Balance a $100 virtual portfolio against a simulated 20% market drop | Unlocks **Diversification Shield & Custom Alerts** |

---

## 4. UI Component Upgrade Checklist (From Current Screenshot to V2)

| Current UI Element (`127.0.0.1:5173`) | V2 Revamp Specification |
|---|---|
| **Bright lime `$100.00` card with faint green sub-labels** | Switch to deep forest-slate card (`#16281F`) with crisp white numbers (`#FFFFFF`), high-contrast lime badges (`#7CE838` fill + `#0B1410` text), and a live **Diversification Shield** pill. |
| **Decorative pixel-grid square on portfolio card** | Replace with an interactive **7-Day Portfolio Sparkline** or **Asset Allocation Mini-Ring** that links directly to `Portfolio`. |
| **Flat `"Start this lesson →"` pill button** | Upgrade to a tactile 3D button (`border-bottom: 4px solid #46A302`) with XP badge (`+20 XP`) and lesson node preview dots. |
| **Top-right `"Example mode"` badge** | Replace with a dual status pill: **Sandbox Mode (`$100 Virtual USD`)** + **Guardian Rules (`Active` / `Self-Guided`)**. |
| **Sidebar `"Grow at your own pace"` box** | Upgrade into an interactive **Pip Mascot Coach Widget** showing the teen's active learning streak, weekly reflection count, and contextual market tip. |
