# Backend-owned authentication

Decision approved December 6, 2026: replace Supabase with NestJS email/password authentication and PostgreSQL-backed HttpOnly cookie sessions. No Supabase SDK, JWT/JWKS verification, frontend token storage, or external identity provisioning is required. Local PostgreSQL and pgAdmin remain unchanged.

## API contract

All routes below also exist under `/api/v1/auth`. Authentication bodies are strict JSON; they do not use the trading contract's `contractVersion` field.

| Method/path | Body | Success |
| --- | --- | --- |
| `POST /auth/sign-up` | `{ email, password }` | 201, account/selected-round state + session cookie |
| `POST /auth/sign-in` | `{ email, password }` | 200, same state + a fresh session cookie |
| `POST /auth/sign-out` | `{}` | 204, revoke current session and clear cookie; idempotent |
| `GET /auth/me` | None | 200, `{ contractVersion: "1", accountId, activeRoundId }` |
| `POST /auth/forgot-password` | `{ email }` | 202, identical generic message for known/unknown addresses |
| `POST /auth/reset-password` | `{ token, password }` | 204, consume link, change password, revoke all sessions; sign in again |

Use `credentials: 'include'` and `Content-Type: application/json` for frontend mutations. Browsers supply Origin; CLI clients must explicitly supply an allowed Origin too. No bearer/query/owner/role header authenticates a user. Responses never include passwords, password hashes, raw session tokens, recovery tokens, email/profile metadata or guardian authority. The session token is delivered only in Set-Cookie.

Email is trimmed and lowercased, with a unique database constraint; no provider-specific dot/plus alias rewriting. Sign-up/reset passwords require at least 15 Unicode code points and at most 128 UTF-16 code units; no trimming, truncation or composition rules. Sign-in accepts 1–128 code units so wrong passwords receive a generic auth error. Extra fields are rejected.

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

Each recovery link contains a new 256-bit token in the **fragment** of the configured reset-page URL, never a caller-supplied redirect. PostgreSQL retains only its SHA-256 hash. Issuing a new link invalidates older links without changing the password or logging out the user. The frontend must read then immediately remove the fragment (`history.replaceState`), avoid third-party scripts/analytics on the reset page, and submit the token only in the reset JSON body. No reset page is implemented in this backend-only repository.

Recovery uses an in-memory queue with up to 20 requests or pending deliveries per process and two SMTP connections. The backend reserves capacity before replacing a reset link. When the queue is full, the API returns a generic 503 and preserves any existing link. Delivery runs asynchronously and logs only a safe failure code. Process interruption or SMTP failure may require another request. Verify mailbox delivery separately from the HTTP 202.

Reset consumes the token and updates the password/revokes every session in one transaction. Sign-in and reset serialize on the credential row; sign-in rechecks that its verified password hash has not changed. Token expiry and single-use consumption are checked again after lock waits. No reset can reactivate rounds, change ownership, bypass trading policy or clear a trading loss pause.

## Migration and private environment cleanup

`0002_local_auth.sql` adds `account_credentials`, `auth_sessions`, `password_resets`, and `auth_rate_limits`. It makes legacy issuer/subject fields nullable **without deleting their values or changing account IDs, rounds, balances, fills or private learning records**. SQL foreign keys are search-path-relative so the exact migration also runs in isolated test schemas. Readiness requires the new tables.

Old external-identity accounts have no local password/email credential. They cannot authenticate through the removed bearer flow, and sign-up never merges with them. If such users exist, establish a separately reviewed proof-of-ownership migration before rollout. Do not guess an email, attach an account based on caller-provided IDs, or copy balances into a new account. The usual guest-import feature is separate and remains unimplemented.

`node scripts/update-auth-env.cjs` explicitly removes obsolete `SUPABASE_*` settings and their known obsolete comments, adds missing auth settings, and preserves unrelated lines/credential values and existing auth overrides. It processes the private file internally, without printing it. It is idempotent and was run with permission; `.env` stays Git-ignored. `.env.example` contains only blank credentials and intentionally public local database defaults.

## Evidence and remaining release work

Tests use fictional addresses/passwords and mocked mail delivery; no real provider/key inspection is needed. Real PostgreSQL integration covers sign-up uniqueness/rollback, cookie restoration across instances, owner isolation, expiry/rotation/sign-out, CSRF, strict bodies, recovery hash storage/expiry/single use, concurrent resets, post-lock expiry, stale-password sign-in versus reset and shared auth rate limits. Existing migration/accounting/lifecycle tests remain enabled.

This is not a production security certification. Before real-user release: validate actual HTTPS/browser/proxy/cookie behavior, configure and test SMTP/DNS delivery, decide email verification and compromised-password/abuse policy, review retention/deletion and expired-row housekeeping, choose recovery delivery reliability/monitoring, assess XSS/CSP and multi-instance general rate limits, and complete OPEN-06. MFA, email changes, account-deletion UI and an account-administration/disable flow are not implemented. No deployment or new live market-data probe was performed for this migration.
