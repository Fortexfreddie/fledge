# Backend-owned authentication

Decision approved December 6, 2026: replace Supabase with NestJS email/password authentication and PostgreSQL-backed HttpOnly cookie sessions. No Supabase SDK, JWT/JWKS verification, frontend token storage, or external identity provisioning is required. Local PostgreSQL and pgAdmin remain unchanged.

## Teen and parent registration

Both people use `POST /auth/sign-up` with email and password and can choose `role: "teen"` or `role: "parent"`. Each gets their own account ID and session cookie. Omitting the role selects the teen starting view, including for accounts created before family onboarding. Sign-in takes email and password. Its response and `GET /auth/me` return the saved role so the frontend can route a parent directly to their dashboard. An account can change its starting view with `PATCH /auth/me`.

The parent proposes guidance and the signed-in learner reviews identity, financial terms, prior transaction visibility and privacy before accepting. Neither the starting view nor invitation review grants access. `GET /api/v1/parent/dashboard` lists active links. A selected guided round exposes only the agreed financial projection. The learner alone confirms. Historical RAY links need separate consent to add current practice. Owner profile counts include both types of links; `archivedLessons` counts ended learner links. [Signed-in family endpoints](FAMILY_API.md) · [Presenter replay](REPLAY_API.md)

## API contract

All routes below also exist under `/api/v1/auth`. Authentication bodies are strict JSON; they do not use the trading contract's `contractVersion` field.

| Method/path | Body | Success |
| --- | --- | --- |
| `POST /auth/sign-up` | `{ email, password, role? }` | 201, account state including the saved role and a session cookie |
| `POST /auth/sign-in` | `{ email, password }` | 200, same state + a fresh session cookie |
| `POST /auth/sign-out` | `{}` | 204, revoke current session and clear cookie; idempotent |
| `GET /auth/me` | None | 200, `{ contractVersion: "1", accountId, activeRoundId, role }` |
| `GET /auth/profile` | None | 200, owner contact and relationship summary (below); also `/api/v1/auth/profile` |
| `PATCH /auth/me` | `{ role: "parent" }` or `{ role: "teen" }` | 200, account state with the new starting view |
| `POST /auth/forgot-password` | `{ email }` | 202, identical generic message for known/unknown addresses |
| `POST /auth/reset-password` | `{ token, password }` | 204, consume link, change password, revoke all sessions; sign in again |

Use `credentials: 'include'` on account requests and `Content-Type: application/json` for mutations. Browsers supply Origin. CLI clients must explicitly supply an allowed Origin too. The account state contains only the four fields shown above. The session token is delivered in Set-Cookie. Family invite previews disclose the inviter’s email, and acceptance also shares the learner’s email with that parent.

Email is trimmed and lowercased, with a unique database constraint; no provider-specific dot/plus alias rewriting. Sign-up/reset passwords require at least 15 Unicode code points and at most 128 UTF-16 code units; no trimming, truncation or composition rules. Sign-in accepts 1–128 code units so wrong passwords receive a generic auth error. Extra fields are rejected.

Signup and sign-in commit the session change and the returned account state in one transaction. If that transaction fails, the request creates no session and preserves any previously valid cookie. For a two-person UI demo, use separate browser profiles. Signing in as someone else in the same profile rotates the presented cookie.

### Profile and account transitions

`GET /auth/profile` requires the account cookie. Its strict response is `{ accountId, email, hasParent, linkedLearners, archivedLessons, openInvitations, nextExpiry, lastLinkEndedAt }`. `email` is the owner's normalized sign-in address. `hasParent` is a boolean; the three counts are nonnegative integers. `nextExpiry` is the earliest expiry of an open **issued** invitation. `lastLinkEndedAt` is the latest time a link ended on the **guardian** side. Both are UTC timestamps or `null`. There are no other participants' names, emails, IDs, codes, balances, learning records or request messages in this projection. No display name, new personal data or migration is needed.

The browser restores `/auth/me` before reading the profile. A known `401 AUTH_REQUIRED` on restoration means no current session; after a known sign-in it shows **Session ended**. Timeouts, invalid responses and service failures instead show an unavailable state with a retry. A separate family read failure leaves the authenticated role visible and marks relationship status unknown. Public navigation stays usable.

The web client sends `X-Practice-Account` on owner-scoped calls including family, learning, role updates and sign-out. This is a stale-tab check only. A mismatch with the verified owner is rejected with `401 AUTH_REQUIRED`, including on sign-out before clearing any other account's cookie. Sign-out without a live session remains idempotent. The header cannot authenticate a request or grant permissions. Public requests omit it. Private data uses `no-store`; aborting an owner scope rejects late reads, and identity changes remount private views. Tabs exchange invalidations without identity data and recheck the cookie on focus and page restoration. See [account and family acceptance](ACCOUNT_FAMILY.md) for storage boundaries and browser verification.

### Failure responses

Read `code` in the JSON response and keep `requestId` for troubleshooting. The same ID is in the `x-request-id` header. A typical failed sign-in returns HTTP 401 with this body.

```json
{
  "code": "INVALID_CREDENTIALS",
  "message": "Email or password is incorrect.",
  "requestId": "3b848722-bd5c-4167-ad95-be06ac97b15d"
}
```

| HTTP | Code | When it occurs |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR`, `INVALID_REQUEST` | Invalid email, weak registration password, unsupported signup role, extra fields, or malformed JSON. A sign-in body must contain just email and password. |
| 400 | `INVALID_RESET_TOKEN` | A well-formed reset token is unknown, expired or already used. |
| 401 | `INVALID_CREDENTIALS`, `AUTH_REQUIRED` | Wrong sign-in credentials, an invalid cookie format, or a protected account read without a valid session. |
| 403 | `CSRF_REJECTED`, `ORIGIN_NOT_ALLOWED` | A mutation is missing its allowed origin, the browser identifies it as cross-site, or the origin is outside the allowlist. |
| 409 | `ACCOUNT_UNAVAILABLE` | The normalized signup email is already registered. |
| 413 / 415 | `PAYLOAD_TOO_LARGE`, `UNSUPPORTED_MEDIA_TYPE` | The body exceeds 32 KiB, or the mutation uses an unsupported content type. |
| 429 | `RATE_LIMITED` | An authentication or general request limit was reached. |
| 500 | `INTERNAL_ERROR` | An unexpected backend failure. Use the request ID when reporting it. |
| 503 | `AUTH_RECOVERY_UNAVAILABLE`, `DATABASE_UNAVAILABLE`, `AUTH_CAPACITY` | Recovery mail is unconfigured or busy, persistence is unavailable, or authentication capacity is exhausted. |

Sign-out and a successful reset return HTTP 204 with an empty body. Parse JSON only when there is a body. A reset revokes sessions belonging to the reset account. Other accounts keep their sessions.

## Security boundary

- **Passwords:** Argon2id v19, 64 MiB, 3 iterations, parallelism 1, independent library-generated salts, 32-byte output. At most four native password jobs per process; excess work receives a safe temporary 503 rather than an unbounded memory queue. Unknown-user sign-in performs a dummy verification and returns the same 401 message as a wrong password.
- **Sessions:** 32 cryptographically random bytes; PostgreSQL stores only SHA-256 hashes, account IDs, creation and absolute expiry. Default lifetime is seven days (configurable 5 minutes–30 days). Every protected request checks PostgreSQL; no positive session cache. Sign-in rotates/revokes the presented session; other devices remain signed in until expiry/sign-out/reset. Revocation affects subsequent checks, not already-authorized in-flight requests.
- **Cookies:** production `__Host-fledge_session`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, no Domain. Development/test use `fledge_session` without Secure for local HTTP. Duplicate/malformed session cookies are rejected. Cookie clearing uses the same scope/security attributes.
- **CSRF/CORS:** every auth mutation and authenticated business mutation requires JSON and an exact allowed Origin. Missing/null/disallowed Origin, form/text bodies and browser `Sec-Fetch-Site: cross-site` mutations are denied. Credentialed CORS has no wildcard. Production origins must be HTTPS. This deliberately supports same-site frontend/API deployments only; localhost and 127.0.0.1 must not be mixed in browser URLs.
- **Rate limits.** Database-backed atomic counters cover all API instances. Sign-in allows 30 attempts per IP and 10 per normalized email per 15 minutes. Sign-up and recovery requests allow 10 per IP and 3 per email per hour. Reset submission allows 20 per IP per hour. Failed and successful attempts both count. General limits of 60 per IP and 120 per account per minute remain process-local. IP and email bucket identifiers are hashed. The API trusts forwarded client addresses only through proxies listed in `TRUSTED_PROXY_CIDRS`. Verify client IP handling at the deployed ingress.
- **Errors/logging:** generic sign-in/recovery messages, stable safe error codes, no SQL/provider messages or credentials in logs. Sign-up conflicts return a generic 409; unlike sign-in/recovery, success versus conflict can reveal an address's registration status. Account creation abuse and verification policy remain release work.

## Recovery and email configuration

Configure `SMTP_URL`, `SMTP_FROM` (email address) and `AUTH_RESET_URL` together. In production the reset page’s HTTPS origin must be in `ALLOWED_ORIGINS`. Leave all three blank to disable recovery. Unconfigured recovery gives a uniform `AUTH_RECOVERY_UNAVAILABLE` 503. Session and reset lifetimes use `AUTH_SESSION_TTL_SECONDS` and `AUTH_RESET_TTL_SECONDS`. Reset links default to 30 minutes with an allowed range of 5–60 minutes.

`smtps://` uses implicit TLS; `smtp://` requires STARTTLS. Certificate checks cannot be disabled by URL parameters. Timeouts and SMTP connection concurrency are bounded; file/URL attachment loading is disabled. Credentials stay in private `.env` only. No SMTP service was provisioned or real recovery email delivered in this change.

Each recovery link contains a new 256-bit token in the **fragment** of the configured reset-page URL, never a caller-supplied redirect. PostgreSQL retains only its SHA-256 hash. Issuing a new link invalidates older links without changing the password or logging out the user. The web app supports `/forgot-password`, `/reset-password` and `/reset`. It reads and clears the fragment (`history.replaceState`) and submits the token only in the reset JSON body. Keep third-party scripts and analytics off this page. Family invitations use a separate manual code and never use a URL fragment.

Recovery uses an in-memory queue with up to 20 requests or pending deliveries per process and two SMTP connections. The backend reserves capacity before replacing a reset link. When the queue is full, the API returns a generic 503 and preserves any existing link. Delivery runs asynchronously and logs only a safe failure code. Process interruption or SMTP failure may require another request. Verify mailbox delivery separately from the HTTP 202.

Reset consumes the token and updates the password/revokes every session in one transaction. Sign-in and reset serialize on the credential row; sign-in rechecks that its verified password hash has not changed. Token expiry and single-use consumption are checked again after lock waits. No reset can reactivate rounds, change ownership, bypass trading policy or clear a trading loss pause.

## Migration and private environment cleanup

`0002_local_auth.sql` adds `account_credentials`, `auth_sessions`, `password_resets`, and `auth_rate_limits`. It makes legacy issuer/subject fields nullable **without deleting their values or changing account IDs, rounds, balances, fills or private learning records**. SQL foreign keys are search-path-relative so the exact migration also runs in isolated test schemas. Readiness requires the new tables.

Old external-identity accounts have no local password/email credential. They cannot authenticate through the removed bearer flow, and sign-up never merges with them. If such users exist, establish a separately reviewed proof-of-ownership migration before rollout. Do not guess an email, attach an account based on caller-provided IDs, or copy balances into a new account. The usual guest-import feature is separate and remains unimplemented.

`node scripts/update-auth-env.cjs` explicitly removes obsolete `SUPABASE_*` settings and their known obsolete comments, adds missing auth settings, and preserves unrelated lines/credential values and existing auth overrides. It processes the private file internally, without printing it. It is idempotent and was run with permission; `.env` stays Git-ignored. `.env.example` contains only blank credentials and intentionally public local database defaults.

## Evidence and remaining release work

`pnpm test:e2e` starts the API on a loopback TCP port with isolated PostgreSQL schemas. Independent teen and parent clients register, restore their sessions, and use their cookies to invite, review terms, accept and complete a shared paper decision. The suite checks rejected actions, private-note visibility, sibling isolation and loss of guardian access after unlinking. Additional cases cover invalid credentials, recovery, session revocation and the public presenter replay. The recovery test captures reset emails in memory. [Signed-in family scenarios](../apps/api/test/family.e2e.integration.spec.ts) · [Account, recovery and presenter scenarios](../apps/api/test/personas.e2e.integration.spec.ts)

Tests use fictional addresses/passwords and mocked mail delivery; no real provider/key inspection is needed. Real PostgreSQL integration covers sign-up uniqueness/rollback, cookie restoration across instances, owner isolation, expiry/rotation/sign-out, CSRF, strict bodies, recovery hash storage/expiry/single use, concurrent resets, post-lock expiry, stale-password sign-in versus reset and shared auth rate limits. Existing migration/accounting/lifecycle tests remain enabled.

This is not a production security certification. Before real-user release: validate actual HTTPS/browser/proxy/cookie behavior, configure and test SMTP/DNS delivery, decide email verification and compromised-password/abuse policy, review retention/deletion and expired-row housekeeping, choose recovery delivery reliability/monitoring, assess XSS/CSP and multi-instance general rate limits, and complete OPEN-06. MFA, email changes, account-deletion UI and an account-administration/disable flow are not implemented. No deployment or new live market-data probe was performed for this migration.
