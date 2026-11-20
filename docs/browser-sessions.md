# Browser sessions

Browser authentication reuses the existing PostgreSQL `auth_sessions` records.
Session credentials are random opaque tokens; only their hashes are persisted.
There is no access JWT or refresh-token family to maintain.

## HTTP boundary

| Operation                       | Behavior                                                                                                                                                                                                                                                |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /v1/auth/browser/login`   | Requires the exact configured web Origin and valid login details. Creates a session, sets the HttpOnly cookie, returns `{ user, session, csrfToken }`. A valid previous browser session is revoked in the same transaction, including account switches. |
| `GET /v1/auth/browser/session`  | Authenticates the cookie, refreshes idle activity and returns current metadata and CSRF proof. Used after reload.                                                                                                                                       |
| `GET /v1/auth/session`          | Existing current-session DTO, available with a cookie or explicit Bearer credential.                                                                                                                                                                    |
| `POST /v1/auth/logout`          | Revokes the selected session and clears its cookie scope when cookie authenticated.                                                                                                                                                                     |
| `POST /v1/auth/logout-all`      | Revokes all user sessions and clears the current browser cookie.                                                                                                                                                                                        |
| `POST /v1/auth/password/change` | Checks the current password, changes it, revokes all user sessions and clears the current browser cookie.                                                                                                                                               |
| `POST /v1/auth/login`           | Existing Bearer login remains available for explicit API clients. It does not set a browser cookie.                                                                                                                                                     |

Browser responses contain session metadata and a CSRF proof, never the session
credential. Public checkout capability authentication, merchant API keys and internal
chat tool grants keep their existing credential boundaries. MFA and email-change
contracts remain separate from the currently mounted authentication routes.

## Cookie policy

`apps/api/src/http/session-cookie.ts` owns issuance, parsing, clearing and CSRF checks.
Production uses `__Host-software-session`, `HttpOnly`, `Secure`, `Path=/` and no
`Domain` attribute. Development/test with lax or strict SameSite uses
`software_session` for HTTP loopback compatibility. `SameSite=None` always enables
Secure, including development. Cookie expiry matches the stored absolute expiry;
the server independently enforces idle expiry and revocation.

| Setting                             | Default  | Validation                                               |
| ----------------------------------- | -------- | -------------------------------------------------------- |
| `AUTH_SESSION_IDLE_TTL_SECONDS`     | `1800`   | Integer seconds, 1–2592000, no greater than absolute TTL |
| `AUTH_SESSION_ABSOLUTE_TTL_SECONDS` | `86400`  | Integer seconds, 1–2592000                               |
| `AUTH_COOKIE_SAME_SITE`             | `lax`    | `lax`, `strict` or `none`                                |
| `WEB_ORIGIN`                        | Required | One exact origin; HTTPS in production                    |

Use same-site frontend/API domains with HTTPS in production where possible.
Unrelated frontend/API sites require the explicit `none` policy and HTTPS; browser
third-party-cookie restrictions can still prevent authentication. Verify the actual
hosting arrangement before release.

## CSRF and request isolation

Cookie-authenticated POST/PATCH/DELETE requests require the exact `WEB_ORIGIN` and
`X-CSRF-Token`. The server derives a separate CSRF key from `API_KEY_PEPPER` using
HKDF with the `software:session-csrf:v1` purpose. The proof is an HMAC bound to the
stored session ID, verified with the shared constant-time comparison helper. A
proof from another/replaced session is rejected. Signing-key material stays on the
server; multiple API instances produce the same proof for the same active session.

Browser client requests also send `X-Session-Id`. The server rejects a mismatch
between this client binding and the cookie's actual session, so an old scoped
request cannot execute under a newly signed-in account. Bootstrap reads may omit
that binding. Safe reads do not require a CSRF proof; a supplied foreign Origin is
still rejected for cookie authentication. Duplicate session cookies are rejected.
Explicit Bearer authentication takes precedence and never falls back to a cookie
if the supplied Bearer credential fails.

CORS allows only `WEB_ORIGIN`, enables credentials and exposes `Retry-After`.
Cookie-authenticated GET streams use the same middleware and fresh authorization
checks as JSON reads. Checkout capability requests do not use the browser cookie.

HttpOnly limits JavaScript access to the credential. It does not prevent injected
scripts from acting through the application; XSS defenses remain necessary.
SameSite supplements CSRF checks. See [OWASP's session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
and [CSRF guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).

## Browser client lifecycle

`useLogin` calls the browser endpoint. The in-memory session store holds only
session identity and its CSRF proof for cookie sessions; query keys and cached
user/session results contain neither proof nor session credential. Nothing is
written to localStorage or sessionStorage. Explicit Bearer credentials remain
supported by the API client for compatibility.

`SessionProvider` restores metadata after reload. Private queries remain disabled
until restoration succeeds. A generation check and cancellation prevent delayed
bootstrap responses from replacing a later login or reviving a locally ended
session. Standalone consumers can opt out of restoration through the provider.

The API client uses `credentials: include` for browser login/bootstrap and bound
cookie requests; public capability and Bearer requests use `omit`. Mutations add
the CSRF header. API redirects are rejected. Cookie-changing login/logout/password
requests are serialized per client to keep a delayed response from clearing a newer
login. Session-end signals still abort requests and clear that session's caches.
CSRF proofs are hidden behind credential methods and redacted from server logs.

A failed logout reports `serverRevoked: false`; clearing local state alone cannot
remove an HttpOnly cookie or guarantee server revocation while the API is unreachable.

## Verification

Unit tests cover cookie flags, duplicate parsing, credential precedence, Origin,
CSRF proof binding, client cancellation and restoration races. Opt-in PostgreSQL
acceptance creates/migrates/drops a unique child database and exercises real login,
hashed storage, expiry, replacement, logout, password change and cookie-authenticated
payment SSE with revocation. The admin connection needs `CREATEDB`:

```sh
: "${AUTH_TEST_ADMIN_DATABASE_URL:?Set a disposable PostgreSQL admin URL}"
pnpm --filter @atlas/api exec vitest run tests/modules/auth/browser.integration.test.ts
```

Before release, check cookie flags and reload persistence through the deployed
HTTPS URLs, valid/invalid CSRF requests, account switches, logout/revocation and SSE
without proxy buffering. Local acceptance does not verify browser cookie policy
through your production gateway.
