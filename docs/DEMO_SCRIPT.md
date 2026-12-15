# Fledge demo — 1:30 screen recording

A single-take walkthrough of the running app, narrated live. No editing, no
video tool: you record your screen while clicking and talking. Total 90 seconds.

---

## Before you record (5 minutes, off camera)

1. Start everything (two terminals, leave them running):
   ```bash
   node scripts/local-postgres.cjs start      # once per reboot
   pnpm --filter @fledge/api dev              # backend
   pnpm dev:web                               # frontend
   ```
2. Open **http://localhost:5173** — use `localhost`, not `127.0.0.1`
   (`ALLOWED_ORIGINS` only allows the former, so sign-in and mutations fail
   on the IP address).
3. If you want XP/streak visible, **sign in beforehand** with a test account.
   Never type a password on camera.
4. Visit every stop once so pages are warm and load instantly:
   `/` → `/workspace` → `/explore/raydium` → `/portfolio` → `/learn`.
5. Dismiss Pip's greeting ("I'll explore") so its bubble doesn't sit over the
   chart mid-take.
6. Maximise the browser (not F11 — you want the header visible) and zoom to
   **125–150 %** so text is legible in the recording.
7. Focus Assist on, other terminals/apps closed, **`.env` never on screen**.
8. Record with **Win + G**, then **Win + Alt + R** to start/stop
   (saved to `Videos\Captures`). Test the mic level first.

---

## The script

Timestamps are cumulative. Say roughly **2.3 words per second** — if you fall
behind, drop the second sentence rather than speeding up.

| Time | Click / do | Say |
|---|---|---|
| **0:00–0:07** | Stay on the landing page (`/`), hero visible | "This is Fledge — learn investing with virtual money. Real prices, no real money." |
| **0:07–0:09** | Click **Start practising** | *(no talking — let the page load)* |
| **0:09–0:20** | Workspace. Drag slowly across the chart | "The workspace opens on live market data. Drag across the chart to scrub any moment — exact price and time." |
| **0:20–0:30** | Click the **7D** pill, then point at the axis labels | "Range pills slice the same history — a day, a week, a year. Every chart also has a text table equivalent." |
| **0:30–0:40** | Scroll to **Market watch**, click the **RAY** row | "Market watch lists every asset. Click any row and it swaps into the chart — no page reload." |
| **0:40–0:52** | Asset page. Scroll to **"What this asset represents"**, then to the replay card | "Each asset explains what it actually represents. This replay card asks: what if you'd practised this buy? Rounded numbers, plain language." |
| **0:52–1:02** | Click the **Markets** tab, type `sol` in the search box, click a group filter | "Markets is the full registry — search, filter by group, sort by change, with live prices and sparklines." |
| **1:02–1:14** | Click the **Portfolio** tab, point at the cash / holdings / total figures | "Portfolio shows cash and holdings together, and where the total comes from. It's an example, not advice." |
| **1:14–1:26** | Click the **Learn** tab, point at the next-step card, then **The $3 challenge** card | "Learning is the loop: short missions, a three-dollar challenge, and reviews that come back later. XP comes from learning — never from trading." |
| **1:26–1:30** | Click **Your notebook** in the header, then stop recording | "Everything you notice can be saved privately. Practice money, real learning." |

**Total: 1:30** (≈ 300 spoken words).

---

## If something stalls

Never go silent, and never wait on a spinner on camera.

- **Chart slow to load:** keep narrating ("…and here comes the history"), then
  move on to Market watch; come back after the next tab.
- **An API call fails:** say "this panel is having a moment" and move to the
  next stop. Do not explain internals or read error text aloud.
- **Sign-in state looks wrong:** reload once before recording; don't debug live.
- **Hard fallback:** the recording is a sequence, so plan to cut at 0:52 (Markets)
  and jump straight to Learn if the middle section misbehaves.

---

## What not to say

These are product constraints, not style preferences:

- Don't say "you should buy / sell", "this will go up", "guaranteed", or
  "predict". Say *practice*, *example*, *recorded past price, not a forecast*.
- Don't imply real money, deposits, withdrawals, or cash-value rewards.
- Don't claim the trade ticket places trades — practice trading is disabled
  server-side; the ticket shows real reasons instead.
- Don't claim XP or streaks for trading, returns, or frequency. XP is for
  learning only.
- Don't state why a price moved.

---

## While recording

- Move the mouse to each control **before** naming it; slow, direct paths read
  well, fast jitter does not.
- Pause about one second on each reveal (replay card, portfolio total, $3
  challenge) — those are the beats people remember.
- No long typing: pre-write any sentence you want to paste, and never type a
  password.
- End with a static frame for a second before stopping, so the last words land.
