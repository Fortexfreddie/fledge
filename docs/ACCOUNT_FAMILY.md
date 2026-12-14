# Guided practice · Phase 7D

The parent guides; the learner trades with virtual USD. Linking is voluntary. A starting view is a navigation preference, not proof of identity, age or guardianship. A person can guide multiple learners and also have a separate portfolio of their own. Only one active guardian per learner. Each link has its own rules, cash, holdings and requests.

## Two-browser walkthrough

1. With the migrated API and Vite running, use **http://localhost:5173** throughout. Open two separate browser profiles, not two tabs. Register fictional Parent and Teen accounts at `/sign-up` with different emails and disposable passphrases (15+ characters). No invitation email is sent.
2. Parent: open `/parent` → **Invite a learner**. Try $100 starting cash, $15 per purchase and 25% per asset. Change the example total to $120: the whole position can now be about $30. Choose eligible assets such as SOL and BTC, optionally pause at a $10 loss and allow one-time requests. Review settings and visibility. Create the code, copy it privately and hide it. Open codes can be cancelled; they work once within 72 hours. Only the creation response contains the code.
3. Learner: optionally start a signed-in round and make an eligible purchase before linking. Record cash, units, costs and history. In **Family & invitations** (`/family`) review the code. Check the inviter. Leave unaccepted and refresh the parent view: no access. Review again, then accept. Verify the same active round and receipts in `/portfolio`. If there was no active round, a new one starts at the agreed amount. A changed round or proposal requires fresh review. Guest practice stays in its browser.
4. The parent can now see the learner’s email, active round (including earlier holdings, cost, results and latest ten transactions), agreed settings, requests and deliberately shared messages. Learner reasons, notes, reflections, notebook, attempts, answers and XP are private. Previous independent rounds are outside this permission. No sharing of learning data is available.
5. On a new $100 round, open `/explore/solana`, enter $20, choose a private reason and review. Check the $5 excess and the smaller amount that fits. Ask once with a separate message. Parent: **Refresh family** → select that learner → **Decline**. Check no cash moved. Repeat, approve once, then refresh as learner. Follow **Review SOL purchase**, choose a reason and get a new price preview. Only **Confirm practice buy** spends cash. Expect $80 cash and a receipt with one-time use. If the price is unavailable wait for an eligible observation; never use a chart price. Other permitted trades remain possible while waiting.
6. Add a second learner, using different settings. Check the selected email and separate requests. Change future rules: outstanding permissions and old previews stop working. Pause purchases, check eligible sales, then review and resume. A reached loss threshold must clear or be revised first. Reset only after reading the confirmation; it archives the previous round without selling and starts a distinct balance. No top-up or profit.
7. Either participant: **End family link** → **Confirm unlink**. Refresh both profiles. The guardian loses access, requests and unused approvals close, the learner retains archived trading history and can start independently. The other learner is unaffected. Copies already viewed cannot be recalled.
8. For historical-only practice, choose **Just want a historical exercise?** instead. Existing RAY links retain their exact terms. **Offer guided practice** generates a separate code for that link’s learner to review under **Extend this link**. Until acceptance no current portfolio is shared. The optional public `/replay/guided/raydium` is also available without linking.

See [API and expiration policy](FAMILY_API.md), [paper accounting](PAPER_TRADING.md) and the [SRS](SRS.md). Updates use manual refresh and visible-page rechecks, not live notifications. No automatic guest import, identity verification, email delivery or parent access to private learning records. Browser checks cannot measure unaided comprehension.

## Historical Phase 5 acceptance record

Review against `checkpoint/phase-4-approved` (`4620c8b639505485ba04ad359506e7c99dd1c8c9`) on `work/fledge-integration`. This slice connects existing cookie accounts and the signed-in historical RAY lesson. No new profile field, schema migration, dependency, market, trading policy or XP rule is required.

## What the status means

The remainder describes the historical-only implementation prior to 7D. Current practice follows the walkthrough above.

| Session or relationship | Evidence | Next action |
| --- | --- | --- |
| Checking sign-in | Cookie lookup still pending | Browse public screens while private records are withheld. |
| Guest | No session confirmed, or sign-out succeeded | Browse, practise locally, sign in or register. |
| Session ended | A previously authenticated session was rejected | Sign in again. |
| Status unavailable | Session lookup failed | Retry the check. Do not infer logout. |
| Signed in · Teen / Parent | Saved `/auth/me` starting view | Open Your account, change the starting view or sign out. |
| Links unavailable | Owner profile or relevant relationship read failed | Refresh family status. No empty or active relationship is inferred. |
| No parent linked / No learners linked | No active link in that direction | Practise solo. Review a code, or issue one from the Parent view. |
| Invitation reviewed | Valid invitation preview for a different signed-in account | Review identity, terms and visibility. Accept explicitly or leave. |
| Parent linked | Active learner-side membership | Make a guided decision, share a request or unlink. |
| Linked learners | Active guardian-side membership(s) | Select a learner, review a request, decide or unlink. |
| Ended | Learner archive or most recent guardian-side end time | Learner can read the archive. The former guardian loses access. |

An account may have relationships in both directions. A role is neither an age check nor proof of guardianship. It changes where ordinary sign-in lands and whether a new invitation can be created. Existing participant permissions are independent of it. Server membership and command checks apply even when the other person has changed the link since the screen loaded.

The **Parent starting view does not replace or disable that account’s own Markets, solo portfolio, learning or notebook. A practice buy shown on Markets or in a solo portfolio belongs to the signed-in person and changes only their own virtual balance.** “No learners linked” means no learner currently shares a guided family exercise with this account. It does not mean the account cannot practise solo or view public material. A family link exposes only the learner’s separate guided lesson; it does not grant access to the learner’s solo portfolio or authority to confirm the learner’s purchase.

## Historical two-browser walkthrough (Phase 5)

1. On the configured development installation, run `pnpm db:start`, `pnpm build`, `pnpm start`, then `pnpm dev:web` in a second terminal. Use [localhost:5173](http://localhost:5173/). Do not mix loopback hostnames. Use separate browser profiles for different people; two normal tabs share the same cookie. Use fictional addresses and unique disposable passphrases of at least 15 characters.
2. Open **Guest · Sign in** on Workspace. Test Tab, Enter and Escape. Visit Learn and Portfolio while signed out. Guest rounds stay in this origin's IndexedDB. Guest reflections stay in this browser. Sign-in never copies them into the account.
3. In one profile create a **Parent** account. Expect `/parent`, no learners and no requests. Set a 25% limit. Create an invitation. Share the code privately with one learner. The parent email appears on review. Hide the code after copying it; the server cannot return it again. If lost, cancel the open invitation and create another.
4. In the other profile create a **Teen** account. Expect `/account`, your own sign-in email and no parent linked. Reload, then open **Family & invitations**. Paste the code. Check the inviter, cap, starting amounts and sharing terms. Leave unaccepted once and refresh the parent dashboard: no relationship. Review again and accept explicitly. Check the link after reload and use **Refresh family** in the other profile.
5. In `/family` preview a $5 buy. The guided exercise starts at $100 virtual USD including $20 in RAY. The second historical close leaves $80 cash and the proposed buy exceeds 25%. Request an exception. On `/parent`, choose the learner and decline. Refresh the learner and request again. Approve once. Neither decision spends cash. Refresh the learner, get a **new preview**, select a private reason, add a private note and confirm. Expect $75 guided cash. Check the parent receipt contains no private content. **Keep cash** is also a final learner decision.
6. Repeat with a second learner and a different cap. Verify the two balances, decisions and messages are separate. Switch the saved view on an already linked account. Check that it retains only its accepted relationship permissions. `/portfolio` remains the current user's solo practice. The public `/replay` and `/replay/guided/raydium` exercises do not act on this link.
7. Select **End family link**, read the consequences and confirm. Refresh both clients. A pending request or unused approval is cancelled. Check the learner archive, revoked guardian access and unaffected sibling. Sign out from the dashboard or another route, use Back and sign in again. Private records should only appear for the current account.

## Boundaries

- [Authentication](AUTHENTICATION.md) documents the new owner summary, session transitions, expected-account header and recovery. [Family API](FAMILY_API.md) documents invitation terms, current relationships, versions and errors. [Paper trading](PAPER_TRADING.md) covers solo data and existing confirmation recovery.
- Short lessons and standalone reflections remain browser-local under the existing guest or owner key. Account course attempts, XP and course notes are private server records. Local records are unsynced and subject to device access and browser clearing. No new account, family, invitation or identity data is persisted by this UI. The system clipboard is controlled by the person copying a code.
- One active parent per learner, multiple learners per parent, one historical decision per accepted link. The accepted cap applies to the exercise only. No real-time feed, invitation inbox, email delivery, recipient-decline record, time-based approval expiry, guardian controls on solo rounds, guest import or age/guardianship verification. Invalid, used, cancelled and expired invitations deliberately share one unavailable result. Use manual refresh after another person acts.

## Verification · December 14, 2026

`pnpm typecheck`, `pnpm lint`, `pnpm test` (189 Jest and 72 browser-library tests), `pnpm build` and `git diff --check` passed. Vite reported the size warning for the main bundle. `pnpm test:integration` passed 115 tests across ten suites. The separate `pnpm test:e2e` rerun passed 13 of those tests in three suites. These PostgreSQL runs were sequential.

After building, run `node scripts/check-family-ui.mjs` separately with Chrome installed, port 4175 free and the repository's isolated `TEST_DATABASE_URL` configured. Each journey starts the local Nest API on a loopback port, uses the existing migration workflow for a fresh test schema, and opens disposable, independent Chrome contexts. Expiry uses a test clock. The outage cases interrupt browser requests. Live market credentials are not supplied to the test app, so unavailable quotes on Workspace are expected. Development database records are outside these tests.

The ten Chrome journeys passed: guest navigation, guest round and reflection isolation, account restoration and switching, Parent access to personal practice, explicit consent and learner confirmation, decline and sign-in again, siblings with different limits, private learning and notebook content, revocation with an open preview, and unavailable or expired states. The review included Tab/Enter/Escape, visible focus and focus return, reduced motion, automated axe checks on captured account/family states, Back after sign-out and cross-tab sign-out. These checks used Chrome, not a physical phone or assistive technology user study.

Compared before/after screenshots at 1440, 390 and 320 CSS pixels for Workspace, Learn, guest and signed-in Portfolio, the notebook, public RAY replay, sign-in and account. All 24 pairs were checked for horizontal overflow. The comparison is visual; the market data and loading states varied. Local comparison images use the `fledge5-` prefix in the OpenCode temporary folder. The Chrome suite writes redacted family captures to the ignored `.local/family-review/` directory. Full-page captures can show the fixed phone navigation over part of the page; controls are reached by scrolling.
