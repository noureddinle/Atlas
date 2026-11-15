# Codebase context for Claude Code

Source snapshot: **15 November 2026**. This file is a map of the current repository
for building the UI. It describes implemented code, its boundaries, and known
gaps. Check the linked source before changing a contract; this document is not a
replacement for schemas, migrations, authorization or tests.

## 1. Product and current state

This is a merchant payments, wallets, billing and assistant platform for Moroccan
sellers, including auto-entrepreneurs and companies. Licensed payment providers
process payments and hold funds. The platform records financial state and an
append-only ledger; it is not a bank or a card-processing UI.

- The TypeScript API, repositories, contracts and internal worker workflows are
  substantial implementations, rather than UI mocks.
- The Next.js frontend has a typed API client and feature hooks, but its dashboard
  and checkout screens are still page shells. Most UI remains to be built.
- Provider-backed money movement and verification need real adapters and explicit
  deployment policies. An implemented endpoint does not prove a connected provider.
- The public static Astro site is called **interface**. Terraform hosting exists;
  an Astro application has not yet been created under `apps/`.
- Infrastructure code and local checks do not establish a production deployment.

Read [business boundaries](docs/architecture.md), [API contracts](docs/api-contracts.md),
[frontend hooks](apps/web/HOOKS.md), and [web setup](apps/web/README.md) first.
Some older README passages describe earlier scaffolding. Current source,
`apps/api/src/app/routes.ts`, package manifests and SQL migrations take precedence.

## 2. Repository and technology map

```text
apps/
  api/           Fastify business API, authentication and public SSE
  worker/        TypeScript pg-boss consumers and recovery schedules
  assistant/     Python FastAPI, Gemma/Whisper integration, chat and voice
  web/           Next.js dashboard and hosted checkout UI
packages/
  contract/      Browser-safe Zod schemas, DTOs, HTTP and job contracts
  db/            PostgreSQL SQL migrations, Kysely types and repositories
  config/        Server environment validation and logging redaction
  crypto/        Encryption, passwords, opaque tokens, signatures and key providers
  gateways/      External payment/verification provider ports and adapters
  infra/         Shared runtime infrastructure for API and workers
  shared/        Domain errors, exact money arithmetic, payment transitions, schedules
terraform/       Google Cloud modules, state bootstrap and frontend example
docs/            Architecture, auth, SSE and contract guides
scripts/         Workspace process/test runners
compose.yaml     Local PostgreSQL 16
compose.assistant.yaml  Assistant and self-hosted inference stack
```

| Area      | Current stack                                                              |
| --------- | -------------------------------------------------------------------------- |
| Workspace | pnpm `10.28.2`, Turbo, ESM, Node `>=22.12.0 <23`, TypeScript `~5.9.3`      |
| API       | Fastify `5.12.8`, Zod `4.6.7`, Kysely `0.29.8`, PostgreSQL                 |
| Jobs      | PostgreSQL-backed pg-boss `12.38.1`; Redis is not the durable job queue    |
| Web       | Next.js `16.4.6` App Router, React `19.3.1`, TanStack Query `5.105.0`      |
| Styling   | Tailwind CSS `4.3.5` through its PostCSS adapter                           |
| Assistant | Python 3.12, FastAPI, Pydantic, httpx, vLLM/Gemma and Whisper              |
| Checks    | Biome, TypeScript, Vitest, React Testing Library, happy-dom; Python pytest |

### Package responsibilities and imports

| Package              | Responsibility and boundary                                                                                                                                                                                                                          |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@software/contract` | Public schemas, inferred types, HTTP access metadata, SSE envelopes, voice protocol and typed queue payloads. No database or provider I/O.                                                                                                           |
| `@software/db`       | Database clients, transaction-aware repositories and SQL workflows. Root exports include repository functions. Never import into browser code.                                                                                                       |
| `@software/shared`   | Framework-independent domain helpers, error codes, integer money, payment transitions and subscription calendar scheduling.                                                                                                                          |
| `@software/infra`    | pg-boss queue definitions/execution, Redis clients, application caching, rate limiting, email delivery, assistant HTTP/grants/progress, safe HTTP sending, SSE transport and resource-change listeners. It is implemented, not an empty placeholder. |
| `@software/crypto`   | Password hashing, opaque credentials, blind indexes, authenticated field encryption, HMAC, webhook signing, local/KMS key providers and masking. Server-side.                                                                                        |
| `@software/gateways` | Provider-neutral interfaces and provider-specific adapters; raw provider formats stay here.                                                                                                                                                          |
| `@software/config`   | Server environment parsing and log redaction. Never load this package into the browser to read frontend configuration.                                                                                                                               |

Import named exports from package roots, for example
`import type { ProductResponse } from "@software/contract"`. Declare direct workspace
dependencies in the consuming package. Do not reach across packages into `src/`,
`dist/` or private implementation files. Package exports point to compiled `dist`,
so build dependencies before running consumers.

Server TypeScript uses NodeNext `.js` import specifiers and public `index.ts`
boundaries between modules. The Next.js app uses extensionless relative imports
compatible with its bundler. Preserve each app's convention. Use `import type`
when importing only types.

## 3. Shared domain rules

1. **Money is integer centimes.** Internal arithmetic uses `bigint`; JSON uses
   decimal strings such as `"19900"` for MAD 199.00. Do not use floats for money,
   convert amounts to `Number` for calculations, or infer a missing balance as zero.
2. The current public currency contract is **MAD**. Do not invent multi-currency
   inputs because a database column is a free-form string.
3. Most financial/catalogue resources are isolated by merchant and
   **`mode: "test" | "live"`**. Identity, memberships and payout account records
   also have merchant-only operations. Follow each route's actual scope.
4. Identifiers and timestamp formats come from contract schemas. Database names
   are generally snake_case; JSON DTOs use camelCase. Rows are not public DTOs.
5. Public object/body schemas are strict. Query values, including pagination
   `limit`, are strings on the wire. Cursor lists return `{ items, nextCursor }`.
6. Client display state cannot authorize work. Current session, membership, role,
   merchant eligibility, mode and resource ownership are checked by the API.
7. Financial state, balanced ledger entries and public outbox snapshots commit
   together. Ledger corrections use reversing transactions, not edited history.
8. A redirect, browser success page, clock timeout or assistant proposal is not
   proof of payment, settlement, account verification or authorization.
9. Card entry belongs on the provider's hosted page. Never build a local card-number
   or CVV form. Identity documents, selfies, RIB scans and OCR uploads are outside
   the architecture; verification is performed by licensed partners.
10. Never expose encrypted data, hashes, raw provider payloads, private references
    or server secrets through UI models, logs, browser storage or public env vars.

### Current naming

- **`accounts`** means merchant payout destinations, not login identities.
  Use `accountId`, `{ account: ... }`, `api/accounts.ts` and `hooks/accounts/`.
- **`payment_providers`** identifies institutions. **`provider_accounts`** identifies
  a merchant's configured association with a provider and mode. Code uses
  `provider-accounts` and `providerAccountId` where public/internal types expose it.
- **`api-keys`** keeps its existing name; do not rename it to secrets or tokens.
- Checkout sessions and return origins share the `checkout` API, contract and
  repository module. They intentionally remain separate SQL tables and URL paths.
- Assistant HTTP contracts live in `contract/src/assistant/`; queue payloads live
  in the existing `contract/src/jobs/assistant/`. Durable persistence belongs in
  `db/src/repositories/assistant/`, not a duplicated generic jobs API.
- The Astro/public-site hosting module is `terraform/modules/interface/`, with
  `domains.interface`, `interface_aliases`, `interface_bucket` and related outputs.
- Historical migrations, queue names and encryption/fingerprint contexts can
  retain older wording for compatibility. Do not globally rename those bytes.

### Status values relevant to UI

Use the exported enum schemas when building filters, badges and allowed-action
states. Current values include:

| Resource         | Values                                                                                    |
| ---------------- | ----------------------------------------------------------------------------------------- |
| Merchant         | `draft`, `submitted`, `under_review`, `approved`, `rejected`, `suspended`                 |
| Payment          | `created`, `pending`, `succeeded`, `failed`, `canceled`, `partially_refunded`, `refunded` |
| Checkout         | `open`, `redirected`, `complete`, `expired`, `canceled`                                   |
| Payout           | `requested`, `processing`, `paid`, `failed`, `canceled`                                   |
| Refund           | `requested`, `processing`, `pending`, `succeeded`, `failed`, `canceled`                   |
| Wallet           | `active`, `frozen`, `closed`; tiers `level_1`, `level_2`, `level_3`                       |
| Verification     | `pending`, `verified`, `rejected`, `expired`                                              |
| Webhook delivery | `pending`, `succeeded`, `failed`, `gave_up`                                               |

Catalogue products/plans/prices use an `active` boolean. Archiving is not deletion.
Wallet limits come from the limits API; do not hardcode tier limits in screens.

## 4. Database

Authoritative schema evolution is under [packages/db/sql](packages/db/sql).
[Generated DB types](packages/db/src/generated/db.ts) currently expose **50 tables
and the `wallet_balances` view**. This excludes pg-boss's own queue internals and
migration tracking. Migrations currently run through `0043_refund_resource_notifications`.
Do not infer today's schema from `0001_initial.sql` alone.

### Identity, merchants and access

| Relation                 | Purpose                                                                                 |
| ------------------------ | --------------------------------------------------------------------------------------- |
| `users`                  | Login identity, password hash, email verification and disabled state.                   |
| `auth_sessions`          | Hashed opaque sessions, revocation and absolute/idle expiry.                            |
| `auth_tokens`            | Hashed, expiring email-verification/password-reset tokens.                              |
| `merchants`              | Business identity/profile, lifecycle and fiscal information.                            |
| `merchant_members`       | User-to-merchant membership and role.                                                   |
| `merchant_verifications` | Normalized partner identity-verification method, status, level and references.          |
| `onboarding_decisions`   | Recorded onboarding decisions and audit context.                                        |
| `accounts`               | Merchant payout destinations; encrypted RIB, masked suffix, default and disabled state. |
| `account_verifications`  | Provider/mode-specific ownership verification for an account.                           |
| `api_keys`               | Hashed merchant API keys, prefix, explicit permissions, expiry and revocation.          |
| `audit_logs`             | Actor/action/target records; the stored detail field is `data`.                         |

An account's legacy `verified` flag is not sufficient payout eligibility. Use the
current provider/mode verification and active account state. Merchant creation,
membership changes and last-owner protection belong to transactional repositories.

### Catalogue, customers, billing and VAT

| Relation                  | Purpose                                                                                          |
| ------------------------- | ------------------------------------------------------------------------------------------------ |
| `customers`               | Merchant/mode customer records with protected contact data and anonymization.                    |
| `products`                | Sellable catalogue entities and technical metadata.                                              |
| `plans`                   | Product-specific plan definitions.                                                               |
| `product_prices`          | Product/optional plan pricing; one-time or recurring billing terms.                              |
| `tax_rates`               | Scoped reusable exact VAT percentages, inclusive/exclusive mode and active flag.                 |
| `merchant_tax_settings`   | Default VAT selection independently per merchant/mode.                                           |
| `invoices`                | Draft/issued invoices, stored totals, tax configuration and encrypted billing snapshots.         |
| `invoice_items`           | Ordered invoice lines, quantities, amounts and optional price references.                        |
| `invoice_item_taxes`      | Frozen per-line tax selection, percentage, taxable base and amount.                              |
| `invoice_number_counters` | Transactional sequential numbering per merchant/mode.                                            |
| `invoice_payments`        | Captured payment receipts applied to invoices.                                                   |
| `subscriptions`           | Recurring price/customer binding, UTC billing anchor, periods, schedule and stored tax settings. |

### Checkout, payments and provider routing

| Relation                     | Purpose                                                                                    |
| ---------------------------- | ------------------------------------------------------------------------------------------ |
| `checkout_sessions`          | Stored checkout quote, capability, lifecycle, return URLs and payment/invoice correlation. |
| `checkout_line_items`        | Frozen checkout display/quote lines.                                                       |
| `checkout_line_item_taxes`   | Frozen tax details for checkout lines.                                                     |
| `checkout_origins`           | Approved return origins scoped to merchant/mode.                                           |
| `payment_links`              | Reusable public link configuration, slug, pricing and stored tax selection.                |
| `payments`                   | Payment intent, amount, provider routing, processing admission and confirmed outcome.      |
| `payment_events`             | Ordered payment state history.                                                             |
| `refunds`                    | Refund intent, reservations, processing and authenticated outcomes.                        |
| `payment_providers`          | External provider definitions and supported routing.                                       |
| `provider_accounts`          | Merchant/provider/mode association and protected provider credentials.                     |
| `payment_provider_callbacks` | Authenticated, normalized callback inbox and processing state.                             |
| `idempotency_keys`           | Scoped request identity, request hash, execution/replay state and stored response.         |

### Wallets, ledger, settlement and reconciliation

| Relation                   | Purpose                                                                                     |
| -------------------------- | ------------------------------------------------------------------------------------------- |
| `wallets`                  | Merchant/provider/mode/currency wallet identity and lifecycle.                              |
| `wallet_tier_limits`       | Configured limits for supported verification tiers.                                         |
| `ledger_accounts`          | Accounting accounts for merchant balances, provider receivables, safeguarding and clearing. |
| `ledger_transactions`      | Immutable business journal headers.                                                         |
| `ledger_entries`           | Append-only debit/credit entries, balanced per transaction.                                 |
| `account_balances`         | Maintained ledger-account balance state.                                                    |
| `wallet_balances` **view** | Wallet-level projection of pending, available and reserved balances.                        |
| `payouts`                  | Reserved withdrawal requests, fees, destinations and provider outcomes.                     |
| `settlements`              | Authenticated provider settlement reports and scope.                                        |
| `settlement_lines`         | Payment/report-line matching and financial attribution.                                     |
| `reconciliation_runs`      | Immutable comparisons against authenticated provider statements.                            |
| `monitoring_alerts`        | Operational findings and their review lifecycle.                                            |

### Assistant and event delivery

| Relation             | Purpose                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------ |
| `assistant_jobs`     | Encrypted requests/results, requesting user/session, attempts and fenced execution leases. |
| `events`             | Transactional public-event outbox, not a browser notification inbox.                       |
| `webhook_endpoints`  | Merchant/mode delivery targets, selected events and encrypted signing secrets.             |
| `webhook_deliveries` | Leased outbound attempts, delivery state and retry metadata.                               |

### Repository conventions

`packages/db/src/repositories/<feature>/` owns SQL reads, locks, mutations and
business integrity checks. Public indexes export callable functions. Transactions
are passed into repository and enqueue operations; do not instantiate a second
database inside a feature or browser code. Sensitive fields are encrypted before
repository writes and projected into safe DTOs on authorized reads.

Recent migration groups to recognize: `0033` naming cleanup, `0034` invoice
numbering, `0035` assistant jobs, `0036` VAT, `0037` accounts naming, `0038`
checkout/link/subscription VAT, `0039` invoice collection, `0040` provider-account
naming and `0041`–`0043` resource notifications. Existing migration files and
generated types should not be casually rewritten for UI changes.

## 5. API architecture

The browser talks to **Fastify**, not PostgreSQL, Redis or the internal Python
chat API. `apps/api/src/server.ts` owns listening/signals. `src/app/` separates
startup, runtime resources, service construction, types and route registration:

```text
HTTP request
  -> plugins and authentication/authorization/rate-limit middleware
  -> feature routes.ts
  -> handlers.ts (HTTP adapter)
  -> service.ts + reads.ts/writes.ts/workflow files
  -> transaction-aware repositories
  -> optional atomic outbox write and queue enqueue
  -> mapper -> contract DTO
```

- `app/build.ts`: Fastify, validation, cookie/CORS/security plugins, startup and cleanup.
- `app/runtime.ts`: owned database, crypto, jobs, cache and notification resources.
- `app/services.ts`: constructs shared access and feature services.
- `app/routes.ts`: actual registration; a declared contract alone is not a mounted route.
- `clients/`: configured external/shared clients, including assistant and email publishing.
- `bootstrap/`: dependency composition and feature policies; assistant setup is grouped
  under `bootstrap/assistant/`.
- `middleware/`: trusted request context, session/API-key access, memberships and rate limits.
- `idempotency/`: scoped execution, encryption and replay lifecycle.
- `http/`: browser cookies and Fastify SSE adaptation.
- `documentation/`: OpenAPI 3.1 from registered routes via `app.swagger()`; do not
  assume a Swagger UI URL or an export script exists.

Feature modules expose their public `index.ts`. Common files are `routes.ts`,
`handlers.ts`, `service.ts`, `reads.ts`, `writes.ts`, `mappers.ts`, `access.ts`,
`validation.ts` and `errors.ts`; create only responsibilities the feature needs.
Read-only features have no invented mutation facade. Business logic, SQL and
provider calls do not belong in a route file or UI component.

### Wire contracts and endpoints

`packages/contract/src/<feature>/` separates `schemas.ts`, `requests.ts`,
`responses.ts`, `routes.ts`, optional `stream.ts`, and `index.ts`. Types are
inferred from Zod. The frontend API client derives params/query/body/response
types from the route rather than maintaining parallel DTO definitions.

Below, **`M` = `/v1/merchants/:merchantId`** and **`S` = `M/:mode`**.

| Mounted area          | Main paths / operations                                                                                                          |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Auth                  | `/v1/auth/*`: browser/bearer login, current session, register, logout/all, password reset/change and email verification.         |
| Current user/sessions | `/v1/users/me` GET/PATCH; `/v1/sessions` list and scoped session DELETE.                                                         |
| Merchants             | `/v1/merchants` create/list; `M` read/profile PATCH; `M/draft`; `S/tax-settings` GET/PATCH.                                      |
| Memberships           | `M/members` and `M/members/:userId`: list/get/add/change role/remove.                                                            |
| Customers             | `S/customers`: create/list/get/update/anonymize and customer payment history.                                                    |
| Products              | `S/products`: create/list/get/update and status PATCH.                                                                           |
| Plans                 | `S/products/:productId/plans`: create/list/get/update/status.                                                                    |
| Prices                | `S/products/:productId/prices`: create/list/get/update/status.                                                                   |
| Tax rates             | `S/tax-rates`: create/list/get/PATCH mutable labels/description/active status.                                                   |
| Invoices              | `S/invoices`: create/list/detail, draft/items/metadata PATCH, finalize/void/uncollectible, balance and receipts.                 |
| Subscriptions         | `S/subscriptions`: create/list/get/update, immediate/period-end cancellation and invoice history.                                |
| Accounts              | `M/accounts`: create/list/get, set default and disable. These paths have no mode segment.                                        |
| Account verification  | `S/accounts/:accountId/verifications`: start/list/get; provider resolution is required.                                          |
| Wallets               | `S/wallets`: list/get/balance/limits; financial writes remain internal.                                                          |
| Ledger                | `S/ledger/transactions` list/get; `S/wallets/:walletId/entries`. Read-only.                                                      |
| Payments              | `S/payments`: create/list/get; `/:paymentId/events` is JSON history; `/:paymentId/stream` is SSE.                                |
| Refunds               | `S/refunds`: request/list/get/cancel and `/:refundId/stream`.                                                                    |
| Payouts               | `S/payouts`: quote/request/list/get/cancel and `/:payoutId/stream`.                                                              |
| Settlements           | `S/settlements`: list/get/report lines. Read-only public surface.                                                                |
| API keys              | `S/api-keys`: create/list/get/rename/revoke/rotate.                                                                              |
| Checkout              | `S/checkout-sessions`: create/list/get/expire; `S/checkout-origins`: create/list/get/update. One checkout module.                |
| Payment links         | `S/payment-links`: create/list/get/update.                                                                                       |
| Webhooks              | `S/webhook-endpoints`: CRUD, rotate secret, delivery list/detail/retry.                                                          |
| Audit logs            | `M/audit-logs`: paginated reads, without a mode segment.                                                                         |
| Assistant             | `S/assistant/chat`, `S/assistant/jobs` POST, job GET, job `/events` SSE, `S/assistant/voice-token`.                              |
| Public payer          | `/v1/public/checkout/:checkoutToken` GET, `/stream` GET, `/pay` POST; `/v1/public/payment-links/:slug` GET and `/checkout` POST. |
| Provider callback     | `POST /v1/callbacks/payments/:paymentId`; gateway signature verification, not browser session authority.                         |
| Operational           | `/health`, `/health/db` and the echo route.                                                                                      |

**Declared but not mounted:** MFA and email-change auth operations; merchant
identity-verification HTTP operations; invitations; public event-history routes.
The mounted verification module currently serves account verification. Do not
build working screens on catalogue entries alone. There are also no merchant
CRUD endpoints for every internal table or worker operation.

### Access, errors and idempotency

- Roles are `owner`, `admin`, `developer`, `viewer`. Catalogue writes allow
  owner/admin/developer; billing writes generally allow owner/admin. Inspect the
  individual contract for exact permission and API-key eligibility.
- Merchant API keys are explicitly permission-scoped, mode-bound, expiring and
  revocable. A write permission does not imply its read permission. Not every
  feature accepts an API key.
- Errors use `{ error: { code, message } }`. The frontend distinguishes `ApiError`,
  `ApiConfigurationError`, `NetworkError`, `RequestAbortedError`,
  `ResponseValidationError` and `ScopeUnavailableError`.
- Honour `Retry-After` and distinguish validation, denied access, conflicts,
  rate limits and unavailable provider/policy responses. Do not turn them all into
  empty tables, successful toasts or arbitrary automatic retries.
- Required mutation idempotency is defined by the route headers. Authorization is
  rechecked before replay. A deliberate retry must keep the original scope,
  input and key; a new action gets a new key.

## 6. Browser authentication

Browser auth uses an opaque, database-backed **HttpOnly session cookie**, not a
browser access-JWT/refresh-token pair. Production cookie:
`__Host-software-session`, Secure, Path `/`, no Domain, default SameSite `lax`.
Defaults are a 30-minute idle lifetime and 24-hour absolute lifetime; deployment
configuration can change them. The separate voice admission token is not browser
session authentication.

1. `useLogin` calls `POST /v1/auth/browser/login`. The cookie is set server-side;
   JSON returns sanitized user/session metadata and a CSRF proof.
2. `SessionProvider` restores through `GET /v1/auth/browser/session` in an effect
   after hydration. Private queries remain disabled until a session is installed.
3. `api/client.ts` sends cookie requests with `credentials: include` and an
   expected `X-Session-Id`; cookie mutations also send `X-CSRF-Token`.
4. Fastify validates the exact configured `WEB_ORIGIN`, session binding and CSRF
   proof. Explicit Bearer requests do not fall back to cookie authentication.
5. Session end aborts in-flight requests and clears the session's private query
   and mutation caches. Password changes revoke all sessions.

Do not persist tokens, CSRF proofs or copied auth state in localStorage,
sessionStorage, query keys, server-wide stores or URL parameters. Cookie-changing
requests are serialized by the API client. Logout can return
`{ serverRevoked: false }` when server revocation failed; local clearing is not
proof that the cookie or server session was revoked.

`useSession()` currently exposes `anonymous`, `expired` or `authenticated`; it
does not expose an explicit bootstrap-loading status. Initial anonymous state
during restoration is not proof that restoration has completed. Account for this
when introducing route guards instead of immediately redirecting on first render.
Login also has a typed `mfa_required` outcome, but MFA completion is not mounted.

See [browser session details](docs/browser-sessions.md).

## 7. Frontend architecture and hooks

```text
apps/web/src/
  app/                Next.js routes, root layout and client providers
  api/                React-free typed HTTP functions, client and error types
  hooks/<feature>/    keys.ts, queries.ts, mutations.ts, public index.ts
  lib/                session, scopes, query/runtime helpers and submissions
  styles.css          global Tailwind import and minimal body styling
apps/web/public/      public microphone AudioWorklet
```

`app/layout.tsx` wraps the app in `AppProviders`. `lib/runtime.ts` creates one
browser runtime across navigation and a fresh runtime for each server render.
The runtime holds the query client, API client and session store. Server rendering
does not bootstrap cookies or perform private Fastify reads.

Page shells/layouts can remain Server Components. Components consuming hooks need
`"use client"`. If future server-side reads are required, use request-scoped
clients, explicitly forward the current cookie, and disable private response/data
caching. Never make the server runtime singleton or pass non-serializable runtime
objects from a Server Component to a Client Component.

### Routes and environment

| Frontend route | Current implementation                          |
| -------------- | ----------------------------------------------- |
| `/`            | Redirects to `/dashboard`.                      |
| `/dashboard`   | Dashboard heading/page shell.                   |
| `/c/[token]`   | Public checkout heading/page shell.             |
| `/health`      | JSON process liveness, no backend dependencies. |
| Unknown route  | Next.js not-found response.                     |

There is no implemented login screen, dashboard navigation system or payment-link
page yet. Do not assume API public-page URLs are already rendered by Next.js.

Local Next.js uses port **5173**; Fastify uses **3000**. Copy only the public
example settings from `apps/web/.env.example` into local frontend configuration.
`NEXT_PUBLIC_API_BASE_URL` is optional: development defaults to Fastify's local
origin; production defaults to the browser origin, where the edge routes `/v1`
to Fastify. Public Next env values are baked into the image at build time.
Changing runtime Terraform env variables cannot rewrite those browser bundles.

### Hook module inventory

Import hooks from each module's `index.ts`. Existing hooks return TanStack Query
results/mutations and infer their inputs from the real contracts.

| Module          | Existing capabilities / representative exports                                                                             |
| --------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `auth`          | `useRegister`, `useLogin`, `useCurrentSession`, `useLogout`, `useLogoutAll`, password reset/change and email verification. |
| `users`         | `useCurrentUser`, `useUpdateCurrentUser`.                                                                                  |
| `sessions`      | `useUserSessions`, infinite sessions, `useRevokeUserSession`.                                                              |
| `merchants`     | Create/list/detail, draft/profile updates, `useMerchantTaxSettings`, `useUpdateMerchantTaxSettings`.                       |
| `memberships`   | List/detail/add/change role/remove members.                                                                                |
| `customers`     | Create/list/detail/update/anonymize and payment history.                                                                   |
| `products`      | `useProducts`, `useProduct`, `useCreateProduct`, `useUpdateProduct`, `useChangeProductStatus`, infinite lists.             |
| `plans`         | Product-scoped list/detail/create/update/status and infinite lists.                                                        |
| `prices`        | Product-scoped list/detail/create/update/status and infinite lists.                                                        |
| `tax-rates`     | `useTaxRates`, `useTaxRate`, `useCreateTaxRate`, `useUpdateTaxRate`, infinite lists.                                       |
| `invoices`      | List/detail/items/balance/receipts, create/update/replace items, metadata, finalize/void/uncollectible.                    |
| `subscriptions` | List/detail/create/update/cancel and period-end cancellation.                                                              |
| `accounts`      | Account list/detail/create/default/disable and start/list/detail ownership verification.                                   |
| `wallets`       | List/detail/balance/limits and infinite lists.                                                                             |
| `ledger`        | Journal list/detail and wallet entries, with infinite variants.                                                            |
| `payments`      | List/detail/create and JSON event history, with infinite variants.                                                         |
| `refunds`       | List/detail/request/cancel, with infinite lists.                                                                           |
| `payouts`       | List/detail/quote/request/cancel, with infinite lists.                                                                     |
| `settlements`   | List/detail/report lines, with infinite variants.                                                                          |
| `api-keys`      | List/detail/create/rename/revoke/rotate.                                                                                   |
| `checkout`      | Merchant sessions, public checkout read/pay, expiry and approved-origin CRUD reads/writes.                                 |
| `payment-links` | Merchant list/detail/create/update, public link read/open checkout.                                                        |
| `webhooks`      | Endpoint management, secret rotation, delivery list/detail/retry.                                                          |
| `audit-logs`    | Paginated/infinite merchant audit history.                                                                                 |
| `assistant`     | `useAssistantChat`, `useCreateAssistantJob`, `useAssistantJob` bounded polling, `useAssistantVoice` and PCM helpers.       |

Many modules also export query-option factories for reuse and typed cache keys.
Read the actual public index rather than guessing a hook name or signature.
Not every mounted route has a web wrapper: subscription invoice history, for
example, is not currently exposed by the subscription hooks.

### Scoping, cache and mutation rules

- Components select `{ merchantId, mode }`; `useMerchantModeScope` adds the current
  session ID. Merchant-only hooks use merchant scope; user hooks use session scope.
- Private keys are rooted at `['session', sessionId, 'merchant', merchantId, mode]`
  as appropriate. A session ID is metadata, not the opaque session credential.
- Hooks accept `null`/missing scope or IDs to disable requests. Do not conditionally
  call hooks or fetch unscoped data while waiting for a merchant selection.
- Placeholder data is retained only within the same session/merchant/mode/resource.
  Do not show another merchant's cached rows during navigation or mode switches.
- Public checkout tokens use opaque in-memory capability handles in query keys;
  do not expose the raw capability in devtools, analytics, logs or cache keys.
- Freshness defaults: session 60 seconds; configuration 5 minutes; records
  30 seconds; financial data 0. Zero stale time means revalidation, not continuous
  polling or live SSE by itself.
- Read retries are bounded to transient failures and respect `Retry-After`.
  Mutations do not automatically retry.
- `lib/submission.ts` captures mutation input, scope and idempotency key together.
  `resubmit()` retries that same logical submission. Do not replace it with a new
  write after an uncertain network outcome.
- Existing mutation hooks update detail caches and invalidate related queries.
  Reuse this behavior rather than duplicating local API state in each screen.
- One-time API keys/signing secrets and MFA material require sensitive handling;
  do not persist them in generic query caches or logs.

Minimal client consumption, using an existing hook without a parallel fetch:

```tsx
"use client";

import { useProducts } from "../../hooks/products";
import type { MerchantModeTarget } from "../../lib/scope";

export function ProductsPanel({ target }: { target: MerchantModeTarget | null }) {
  const products = useProducts(target, { limit: "20" });
  if (!target) return <p>Select a merchant and mode.</p>;
  if (products.isPending) return <p>Loading products…</p>;
  if (products.isError) return <p>Products could not be loaded.</p>;
  return (
    <ul>
      {products.data.items.map((product) => (
        <li key={product.id}>{product.name}</li>
      ))}
    </ul>
  );
}
```

The relative imports above assume a component two folders below `src/`; adjust
paths for its actual location. Full coverage and hook semantics are in
[HOOKS.md](apps/web/HOOKS.md).

## 8. UI and design-system state

There is **no established component library or complete design system yet**.
Do not assume shadcn/ui, Radix, an icon library, chart library, form framework,
theme switcher, design tokens or `packages/ui` already exists.

Current styling is Tailwind v4 through `postcss.config.mjs`. `src/styles.css`
imports Tailwind and sets body margin `0`, background `#fafafa`, text `#171717`,
and `system-ui, sans-serif`. The two page shells use simple width/padding/type
utilities. Root metadata title is `Software`, HTML language is `en`, and referrer
metadata is `no-referrer`.

For UI work, establish reusable visual primitives in the frontend and keep
feature-specific composition separate. Preserve the existing API/hooks/runtime
layers while adding layouts, navigation, tables, forms, dialogs and feedback.
Visual choices are new design work, not an already approved brand system.
Follow repository/AGENTS design instructions when doing that work.

UI behavior must include loading, empty, failure, unavailable, permission-denied,
disabled/pending and completed states. Render backend DTO statuses; do not invent
optimistic financial success. Hide/disable actions appropriately, while treating
the server as the final authority.

Supported locale values are `fr`, `ar`, `ary`, `en`; this does not mean a complete
translation or RTL system is implemented. Introduce locale/layout support
deliberately rather than hardcoding assumptions across feature components.

## 9. Billing, tax and collection behavior

- Products, plans and prices are distinct resources. Plans and prices are nested
  under a product. A price can be one-time or recurring; recurring prices require
  stored interval/count. Amount, currency and billing/plan binding are immutable.
- Invoice lifecycle: `draft`, `open`, `paid`, `void`, `uncollectible`. Issuing
  freezes document/line/fiscal snapshots. Billing details are encrypted at rest;
  authorized invoice details expose approved decrypted snapshots.
- Invoice numbers are sequential per merchant/mode. UI must not allocate numbers
  or let the browser mark an invoice paid.
- Subscription lifecycle: `pending`, `active`, `past_due`, `paused`, `canceled`.
  The recurring worker creates and automatically issues invoices using stored
  billing configuration and a stable UTC anchor.
- A pending subscription becomes active **after its first invoice is paid**.
  Renewals **wait for payment of the preceding invoice**. Immediate cancellation
  and end-of-period cancellation are different operations. Do not advance periods
  or activate subscriptions based on local timers or invoice creation alone.
- Tax rates use exact percentage strings, e.g. `"20.00"`, with one selected VAT
  rate per line. Rate percentage/inclusive configuration is immutable; archive a
  rate and create another to change calculation behavior.
- Merchant VAT status supports `unknown`, `registered`, `exempt`, `out_of_scope`.
  Fiscal details are supplied through `taxProfile`; mode-specific defaults use
  merchant tax-settings routes. Exemption is not the same as selecting no rate.
- Wire fields are `taxCalculation`, `defaultTaxRateId`, and line `taxRateId`.
  They are not the earlier proposed `default_tax_rates`/`tax_rates` array API.
  Explicit `null` opts out; omitted create selections inherit their containing
  default; omitted PATCH fields preserve stored configuration.
- `taxCalculation: "rates"` opts into exact calculation. Legacy manual invoice
  `taxMinor` remains supported but cannot be mixed with rate selectors. Calculated
  documents cannot revert to manual mode through a patch.
- Tax is calculated per line using exact half-up rounding and frozen snapshots,
  including zero-percent rates. Inclusive tax is already in the quoted price;
  invoice totals do not add it twice. Server/repository calculations are authoritative.
- Checkout `amountMinor` is the expected payable total. Payment-link amounts are
  quoted prices; exclusive VAT is added and inclusive VAT extracted when quoted.
  Tax settings are stored for future subscription renewals, not applied retroactively.
- Invoice collection uses checkout creation with the existing invoice ID, wallet
  and approved return URLs. It rejects client-supplied amount/customer/lines/tax
  overrides, collects the remaining original capture balance and does not tax again.
- Only one unsettled payment collects an invoice at a time. Unknown provider
  outcomes recover the existing instruction; a timeout is not a failed payment.
  Checkout completion, receipt recording and subscription activation come from
  authenticated capture, together in a transaction.

See [VAT and collection contracts](packages/contract/README.md#merchant-vat).

## 10. Workers and asynchronous state

`apps/worker/src/app.ts` owns startup/shutdown. `bootstrap/modules.ts` composes
typed consumers; `bootstrap/jobs.ts` selects periodic recovery jobs.
`packages/contract/src/jobs/` owns names/payload schemas;
`packages/infra/src/jobs/` owns job definitions/options;
`apps/worker/src/modules/` owns business processors and handlers.

| Queue name                  | Work / activation                                                                                                                 |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `emails.send`               | Encrypted auth-email delivery through the configured email transport. Default consumer.                                           |
| `process-assistant-job`     | Claim the durable assistant job, authorize, call Python, store encrypted result/progress. Default.                                |
| `recover-assistant-jobs`    | Recover expired/abandoned assistant attempts. Default periodic recovery.                                                          |
| `process-payment-callbacks` | Drain authenticated callback inbox and apply outcomes. Default; callback ingestion still needs valid provider routing/signatures. |
| `publish-outbox`            | Create webhook deliveries and mark public events published atomically. Default periodic recovery.                                 |
| `deliver-webhook`           | Lease, sign and deliver outbound webhook attempts. Default periodic recovery.                                                     |
| `expire-checkout-sessions`  | Discover eligible expired sessions in stored state. Default periodic wakeup.                                                      |
| `process-subscriptions`     | Discover due billing/cancellation work and issue renewal invoices. Default periodic wakeup.                                       |
| `process-payment`           | Submit/recover provider payment admission. Requires injected provider processing.                                                 |
| `process-payout`            | Submit/recover reserved payouts and apply authenticated outcomes. Requires injected processing.                                   |
| `process-refund`            | Submit/recover reserved refunds and financial accounting. Requires injected processing.                                           |
| `process-bank-verification` | Durable historical queue name for current account-verification work. Requires injected processing; do not rename the queue.       |
| `import-settlement`         | Import a stable authenticated provider report. Requires injected processing.                                                      |
| `reconcile-provider`        | Compare an authenticated provider statement to a bounded ledger snapshot. Requires injected processing.                           |

The six recovery jobs are registered once, scheduled every minute in UTC and
also sent an initial wakeup. Request-specific jobs carry stored scoped IDs;
periodic discovery jobs use `{ version: 1 }`. Do not put browser credentials or
private assistant input directly in generic queue payloads.

The worker waits for the database before starting consumers. Claims commit before
external provider I/O; uncertain outcomes recover with the same provider
idempotency key. Leases/fencing prevent stale attempts from overwriting newer
results. Pending payout/refund/account-verification acknowledgments schedule
another lookup; unknown outcomes preserve financial holds. Webhooks use signed
requests and a public-HTTPS destination policy. Reconciliation reports findings;
it does not silently repair balances.

Provider-backed consumers are enabled through `configureProcessing` on
`createWorkerApp`. The default entry point does not magically enable these adapters.
The UI submits business requests to Fastify and observes stored state; it never
calls queues directly or treats a `202` as completed processing.

See [worker implementation guide](apps/worker/src/modules/README.md).

## 11. Assistant, SSE and notifications

### Assistant execution

- Fastify owns authentication, merchant/mode access, read grants and all writes.
- TypeScript workers own durable background requests, retries, encrypted results
  and recovery. `assistant_jobs` stores domain state; pg-boss transports work.
- Python owns bounded inference, conversation/tool orchestration, public-topic
  search/citations, proposal cards and voice. It has no direct database access.
- Internal endpoints include `/internal/chat`, `/internal/chat/stream`, and
  `/internal/voice-token`; they require the internal service secret.
- Python reads authorized merchant projections through Fastify's
  `POST /internal/assistant/tools` with a dedicated expiring read-only grant.
  The browser must never receive or call this internal interface.
- Interactive and background workloads share the engine with explicit capacity
  bounds; background throughput is limited to preserve interactive capacity.
- Model endpoints must be configured. The real assistant is not evidence that
  inference servers or external search are deployed and reachable.

For asynchronous chat, submit `useCreateAssistantJob(target)` once, retain the
job ID and observe `useAssistantJob(target, jobId)` or a separately implemented
SSE consumer. Job states are `queued`, `running`, `succeeded`, `failed`. Current
input is a message, optional locale and at most eight history messages; no durable
conversation-thread CRUD UI should be inferred from this job API.

The response is `{ reply, citations, actions }`. Refund/payout actions are
**confirmation proposals** grounded by read tools; the user must explicitly
confirm via ordinary mutation hooks, with current permissions, balance/fee checks
and idempotency. Do not execute actions while rendering assistant text.

`useAssistantVoice` requests a short-lived admission token, uses the returned
WebSocket URL, authenticates in the first JSON frame, and exchanges control JSON
and mono 16 kHz signed little-endian PCM. Microphone capture uses the same-origin
public AudioWorklet. Tokens never go in socket URLs. Disconnect, unmount and scope
changes abort/clean up capture and socket state. Final voice results reuse the
chat result shape. Speech synthesis is not part of the current contract.

See [assistant service](apps/assistant/README.md) and
[integration details](apps/assistant/INTEGRATION.md).

### Public API SSE

Implemented streams: assistant job `/events`, merchant payment `/stream`, payout
`/stream`, refund `/stream`, and public checkout `/stream`. Payment `/:id/events`
is ordinary JSON history, not SSE. Full paths are in [docs/sse.md](docs/sse.md).

- Streams start with an authorized snapshot, wake on relevant changes, refresh
  authorization and close on terminal state/access loss/disconnect/shutdown.
- Heartbeats are every 15 seconds; a connection is bounded to 60 seconds. Reconnect
  to the GET with bounded backoff; never repeat the creation/payment POST to resume.
- There are no replay event IDs or `Last-Event-ID` history guarantees. Reconnect
  returns the current snapshot; JSON history remains separate where available.
- Assistant progress is full provisional text for an attempt/sequence. Replace it
  on a newer sequence, reset for a new attempt, ignore older attempts, and treat
  the final stored successful result as authoritative.
- Cookie fetch streams need credentials and the expected session binding. A
  generic `EventSource` does not supply custom headers; follow the auth contract.
- **Web SSE subscriptions are not implemented yet.** Current web API functions
  use the strict JSON transport, financial hooks are query-based, and assistant
  jobs have bounded polling. Do not send an SSE route through `client.request()`
  or assume the hooks already create live subscriptions. A browser SSE adapter
  must use existing envelopes, scope/cancellation and cache conventions.

### Internal notifications and Redis

PostgreSQL remains authoritative. Migrations `0041`–`0043` send ID-only commit
hints on `resource_changes_v1` for payment/checkout/assistant/payout/refund changes.
Each API instance shares one PostgreSQL listener and a local resource hub across
subscribers, plus an optional dedicated Redis subscriber for assistant progress.
Fallback reads recover missed notifications and recheck authorization.

These hints are neither a durable event log nor a user-facing notification
center. There is no built-in notifications table, unread-count API or bell UI
to wire up from this mechanism.

Redis has separate roles: catalogue data caching, rate-limit storage and encrypted
assistant progress with Pub/Sub wakeups. `products`, `plans`, and `prices` API
caches are scoped, validated and invalidated after writes; their data TTL is
30 seconds. Cache failures can fall back to authoritative reads. This is separate
from browser TanStack Query caching, Turbo build caching and the static-site CDN.
Never cache authorization decisions or financial truth as catalogue data.

## 12. Infrastructure and deployment

[Terraform](terraform/README.md) defines reusable Google Cloud modules for network,
private PostgreSQL, TLS/auth Redis, identities, KMS, secrets, Artifact Registry,
Fastify Cloud Run, continuous worker pool, migration job, Next.js web runtime,
static Astro `interface` bucket and HTTPS edge. `examples/frontend/` composes
frontend hosting. `terraform/environments/dev/` is the actual dev foundation root.

On 15 November 2026, the private network and PostgreSQL foundation were deployed
to `savvy-primacy-514816-p8`, `europe-west9`: Cloud SQL `checkout-dev-postgres`
reports `RUNNABLE`, and the `software` database exists. Bootstrap and dev states
are stored in the private GCS bucket, and both post-deployment plans are clean.
Database users/grants, secrets, schema migrations and application connectivity
remain separate steps. This deployment did not deploy the API, worker, assistant,
Next.js or static interface runtimes. See the
[dev deployment status](terraform/environments/dev/README.md#deployment-status).

```text
https://app.example.com/v1/* -> Fastify Cloud Run
https://app.example.com/*   -> Next.js Cloud Run
https://example.com/*       -> static interface bucket + CDN
www alias                  -> canonical interface hostname
```

These are example domains, not configured production addresses. Runtime API/web
backends disable CDN; only the public interface bucket enables it. The edge does
not expose Fastify `/internal/*` routes. The assistant needs its separate private
callback route to Fastify and its configured voice endpoint.

Next.js has a standalone multistage `apps/web/Dockerfile`, includes public/static
assets, runs unprivileged and listens on `0.0.0.0:$PORT` (8080 by default).
`/health` is process-only. Turbo caches `.next/**` excluding `.next/cache/**` and
includes the public API build variable in its cache key. API, worker and database
migration images have their own Dockerfiles.

Build/publish images, populate secrets outside Terraform, execute controlled DB
migrations, review the actual environment plan, apply the reviewed changes,
publish DNS and wait for certificate activation. No UI task should silently
change production state, deploy infrastructure or claim that resource creation
proves connectivity. Staging must verify cookies, CSRF, SSE and provider flows
through the real HTTPS edge.

## 13. Known gaps and instructions for UI work

1. Build screens on existing hook/contract capabilities. Do not replace the data
   layer with mock APIs, another auth system, direct database access or Next.js
   route handlers that duplicate Fastify business logic.
2. Preserve explicit merchant/test/live selection and scope isolation. Surface
   role/status restrictions and distinguish missing data from zero money.
3. Implementing navigation, auth screens, forms and a visual component system is
   new frontend work. The existing two page shells are not a completed UI.
4. Browser SSE integration, full i18n/RTL and some endpoint wrappers remain UI/data
   integration work. Extend the existing layer when needed; do not pretend these
   capabilities already exist.
5. MFA, email-change, invitations, event-history and merchant identity-verification
   contracts are not all mounted. Do not advertise an operational flow without
   tracing it through API registration and services.
6. The CMI adapter is a test stub with explicit hosted-page configuration,
   non-authenticating placeholder callback verification and a synthetic pending
   refund. Real integrations, payout fee policy, verification routing and hosted
   checkout provider policy must be configured separately. Some operations
   intentionally return 503 when these dependencies are missing.
7. Payment-link checkout needs configured paired return URLs (or its injected
   resolver) and approved merchant origins. Public link and checkout pages still
   need real UI. A successful browser return is not settlement proof.
8. Keep SQL migrations, frozen billing snapshots, legacy durable queue names,
   signed/encrypted contexts and public contract names intact during UI changes.
9. Show sensitive creation responses once without logging/persisting credentials.
   Keep public checkout capabilities and internal assistant grants out of telemetry.
10. Use synthetic fixtures for development. Current source and tests establish
    implementation behavior; this context-writing pass did not run a fresh test
    suite, exercise a live provider or validate production deployment.

## 14. Development commands and source entry points

Run from the repository root unless noted:

```bash
pnpm install --frozen-lockfile
docker compose up -d postgres
pnpm --filter @software/db... build
pnpm db:migrate
pnpm db:codegen
pnpm build
pnpm --filter @software/api dev
pnpm --filter @software/worker dev
pnpm --filter @software/web dev
```

Database commands need the intended configured database. Do not run migrations or
code generation against an unknown environment just to work on UI. Root `.env`
contains server configuration; the frontend uses its own public env configuration.
Never copy real secret payloads into this document or commit them.

For frontend changes after dependencies are built:

```bash
pnpm --filter @software/web typecheck
pnpm --filter @software/web lint
pnpm --filter @software/web test
pnpm --filter @software/web build
```

Workspace checks are `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`.
The root test runner can load `.env`; opt-in database suites need disposable
databases and appropriate privileges. From `apps/assistant`, use
`uv sync --frozen` and `uv run --frozen pytest`. Terraform format/validate/mock
tests are separate from real plans and applies.

| Question                                       | Read first                                                                                                                                       |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Which endpoints really exist?                  | [API route registration](apps/api/src/app/routes.ts), then that module's `routes.ts`.                                                            |
| What body/response/role does an operation use? | [Contract source](packages/contract/src), feature `routes.ts`, `requests.ts`, `responses.ts`.                                                    |
| Which hooks already exist?                     | [Hook guide](apps/web/HOOKS.md), then `apps/web/src/hooks/<feature>/index.ts`.                                                                   |
| How do sessions and scoped caches work?        | [Session guide](docs/browser-sessions.md), [web runtime](apps/web/src/lib/runtime.ts), [submission helper](apps/web/src/lib/submission.ts).      |
| What SQL exists today?                         | [Generated DB types](packages/db/src/generated/db.ts), [migrations](packages/db/sql), [repositories](packages/db/src/repositories).              |
| How are background jobs enabled?               | [Worker composition](apps/worker/src/bootstrap/modules.ts), [worker guide](apps/worker/src/modules/README.md).                                   |
| How do streaming and reconnects work?          | [SSE guide](docs/sse.md) and feature stream contracts.                                                                                           |
| How does the assistant access merchant data?   | [Integration guide](apps/assistant/INTEGRATION.md), assistant grants/tools and worker processing.                                                |
| What is the visual baseline?                   | [Global CSS](apps/web/src/styles.css), [root layout](apps/web/src/app/layout.tsx); no complete component system exists yet.                      |
| How will this be hosted?                       | [Terraform overview](terraform/README.md), [frontend example](terraform/examples/frontend/README.md), [web container guide](apps/web/README.md). |
