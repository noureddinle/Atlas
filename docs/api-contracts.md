# API contracts

`packages/contract` declares the v1 HTTP boundary and the current voice JSON protocol.
The catalogue includes implemented modules and declared interfaces awaiting API
wiring. Fastify mounts implemented routes in `apps/api/src/app/routes.ts`; adding a
contract does not mount an endpoint. Consumers import from the package root.

| Feature                 | HTTP operations |
| ----------------------- | --------------- |
| `api-keys`              | 6               |
| `chat`                  | 4               |
| `audit-logs`            | 1               |
| `auth`                  | 20              |
| `accounts`              | 5               |
| `account-verifications` | 3               |
| `checkout`              | 11              |
| `customers`             | 6               |
| `echo`                  | 1               |
| `events`                | 2               |
| `health`                | 2               |
| `invitations`           | 6               |
| `invoices`              | 13              |
| `ledger`                | 3               |
| `memberships`           | 5               |
| `merchants`             | 7               |
| `payment-callbacks`     | 1               |
| `payment-links`         | 6               |
| `payments`              | 5               |
| `payouts`               | 6               |
| `plans`                 | 5               |
| `prices`                | 5               |
| `products`              | 5               |
| `refunds`               | 5               |
| `sessions`              | 2               |
| `settlements`           | 3               |
| `subscriptions`         | 8               |
| `tax-rates`             | 4               |
| `users`                 | 2               |
| `verifications`         | 3               |
| `voice`                 | 1               |
| `wallets`               | 4               |
| `webhooks`              | 9               |

## File ownership

Each feature has `schemas.ts` for reusable public objects/enums, `requests.ts` for
body/params/query schemas, `responses.ts` for safe response projections, `routes.ts`
for HTTP definitions and access requirements, `stream.ts` for SSE event envelopes
where implemented, and `index.ts` for exports. Only
create files a feature needs. Types are inferred beside Zod schemas. `catalogue/`
collects routes for inspection and specification generation. Handlers use named
imports from `@atlas/contract`; the root barrel preserves each contract's concrete
Zod types and precise request/reply inference. Imports use the package root.

Verification code is grouped under `verifications/` in both `packages/contract/src`
and `packages/db/src/repositories`. The `recipients/` subfolder owns recipient
ownership checks, and `identity/` owns merchant identity checks. Each verification
root barrel exports both flows through the package root, so consumers continue to
import from `@atlas/contract` and `@atlas/db`. Public recipient and identity symbols stay distinct;
the catalogue retains separate groups for their HTTP operations.

Checkout sessions and redirect origins share `checkout/` contracts, one API
registration, and one repository entry point. Their existing HTTP paths and
distinct database tables are preserved. Main and pot accounts use `/accounts`
and `accountId`; payout destinations use `/recipients` and `recipientId`.
Migration `0066_recipient_naming` aligns private recipient tables and references
with those API names. See [accounts and recipients](accounts-and-checkout.md).

`common/` owns identifiers, dates, strings, pagination, catalogue/billing
primitives, technical metadata, authorization and idempotency headers, access
vocabulary, and error envelopes. Shared domain error codes remain in
`@atlas/shared`. Provider payloads and signature checks
belong to `gateways`; database rows and credentials never become API DTOs directly.

## Catalogue and billing

The `products`, `plans`, `prices`, `invoices`, `subscriptions`, and `tax-rates` groups
declare contracts whose runtime registration belongs to the API. Each uses merchant path
scope, verified sessions with explicit membership roles or scoped merchant API keys,
and required idempotency headers on mutations. Reads and writes require their
explicit resource permission; cross-resource lists use the returned resource's
scope as described below.

Plans and prices are nested beneath a product. Catalogue writes allow owners,
admins, and developers; billing writes allow owners and admins. Reads also allow
viewers. Amounts use decimal strings, with individual stored amounts bounded to
BIGINT and aggregate invoice capture balances retaining arbitrary precision.
The current public currency remains MAD.

Tax rates are scoped by merchant and expose exact decimal-string percentages.
The existing merchant profile PATCH accepts a complete optional `taxProfile`;
merchant tax-settings GET/PATCH reads or changes the merchant's default.
Only owners/admins change these defaults. See the [VAT wire conventions](../packages/contract/README.md#merchant-vat)
for inheritance, explicit opt-out, legacy manual compatibility, issuer snapshots,
checkout quote semantics, and remaining runtime integration requirements.

Prices are either one-time or recurring. Recurring prices require an interval
and count; one-time prices may reference a plan for lifetime offers. Amount,
currency, plan binding, and billing terms are immutable after creation. Updates
replace technical metadata, and separate status operations archive/reactivate.

`POST /v1/merchants/:merchantId/checkout-sessions` accepts a saved-price purchase:

```json
{
  "walletId": "00000000-0000-4000-8000-000000000001",
  "customerId": "00000000-0000-4000-8000-000000000002",
  "priceId": "00000000-0000-4000-8000-000000000003",
  "quantity": 1,
  "successUrl": "https://shop.example/success",
  "cancelUrl": "https://shop.example/cancel"
}
```

The referenced customer, wallet and price must belong to the merchant. The API
resolves the active product, optional plan and price, then derives amount,
currency and billing terms. Quantity defaults to one. The price request rejects
amount, currency, invoice and line-item overrides; optional `taxCalculation` and
`defaultTaxRateId` follow the existing tax selection rules. Monthly and yearly
offers use separate prices with `billingInterval: "month"` or `"year"` and
`intervalCount: 1`.

A one-time price creates a quoted checkout with its final total after tax. A
recurring price creates a pending subscription, issues its first invoice and
creates an invoice-backed checkout in the same authorized, idempotent transaction.
Failure rolls back all records, numbering and audits. Matching retries replay the
original checkout response. Payment confirmation activates the subscription;
renewals follow the existing invoice-and-payment workflow.

Public checkout GET and `checkout.snapshot` SSE responses include a required
`recurring` field: `null` for one-time payments, or
`{"billingInterval":"month","intervalCount":1}` for a monthly subscription.
These terms come from the immutable price pinned to the invoice, including after
the price is archived or the subscription selects another price. A missing or
invalid recurring price fails the read rather than advertising a one-time payment.

Invoice drafts support manual lines and referenced prices. Referenced-price
lines accept a price ID, description, and quantity; the API resolves their
amounts. Whole-line replacement supports up to 200 items. Issuing freezes the
document. Invoice party snapshots are validated as plaintext, then encrypted by
the API before repository writes. Default responses omit billing details; the
authorized detail response contains the decrypted issuer/recipient snapshot.
Ciphertext, internal actors, and caller-supplied payment status are rejected.

The invoice `/stream` GET exposes the public invoice summary and collection
balance through SSE. It uses the existing session read roles and omits decrypted
billing details. Each refresh checks the active session and merchant access,
then reads invoice and balance in one read-only repeatable-read transaction.
See [SSE](sse.md) for notifications, reconnection and late-capture behavior.

Subscriptions start pending. Their create request selects the customer, price,
quantity, currency, and optional billing anchor. The service derives period
boundaries and the invoice schedule from the stored recurring price. Public
mutations update metadata, cancel immediately, or set/clear end-of-period
cancellation. Renewal, receipt recording, capture confirmation, and billing
status transitions belong to internal application flows.

The subscription `/stream` GET exposes the existing authorized subscription
response through SSE, including persisted status, billing periods, future tax
settings and cancellation configuration. It uses session read roles and rechecks
the active session and merchant permissions on every refresh. Paused and canceled
states remain observable for later metadata/configuration updates. Observation
does not issue invoices, retry jobs or collect money. See [SSE](sse.md).

## Authentication and authorization

Browser sessions use an HttpOnly cookie backed by the existing hashed-session
repository. `/v1/auth/browser/login` returns metadata and a CSRF proof;
`/v1/auth/browser/session` restores them after reload. Explicit API clients retain
`Authorization: Bearer <session token>` and the existing `/v1/auth/login` response.
Cookie mutations require a trusted Origin and session-bound CSRF proof. See
[browser sessions](browser-sessions.md) for configuration and lifecycle details.
The declared login contracts also include an MFA challenge.
The declared MFA flow requires challenge completion before session creation; its
additional routes remain separate from the mounted password-session flow. Registration,
reset requests and verification resends use generic acknowledgments to avoid
account enumeration. Passwords are never trimmed or normalized.

The MFA surface covers TOTP enrollment/confirmation, login challenges, status,
disabling, and recovery-code regeneration. Enrollment secrets/URIs and recovery
codes are one-time responses. Email change requires current-password proof before
an email token can be issued. Password reset/change and confirmed email change
must revoke all old sessions, including the caller's session. Clients then log in
again. Session revocation is always scoped to the authenticated user.

Invitation acceptance requires a verified login matching the invited email.
Invitations cannot grant `owner`; existing owner membership changes are explicit,
owner-only operations. Services preserve the last-owner invariant transactionally.

`config.access` is declarative metadata. Fastify and OpenAPI do not enforce it.
Before mounting a route, its handler/plugin must authenticate and authorize the
principal, verify current membership/role, reject disabled or revoked identities,
and apply email verification/MFA/reauthentication policy. Path merchant ids select
a resource; they never establish authority. API keys are accepted only on routes
with `apiKeyPermission`, must match the path merchant, and need that exact
permission. Write permissions do not imply read permissions. Keys cannot manage
other keys, invite members, access identity/bank secrets, or call the chat.

Secret keys have the form `sk_<32 base62 characters>` (publishable keys use `pk_`);
the first the first 16 characters are the stored, displayable prefix and only an HMAC of the
full key is stored. Keys have no environment segment.
Creating a key and authenticating with one both require an approved merchant.

## Merchant scope

Each merchant has one financial dataset. Merchant business routes have the form
`/v1/merchants/:merchantId/<resource>`, for example
`/v1/merchants/:merchantId/payments`. Requests, responses, jobs and webhook
snapshots carry no test/live `mode`. Webhook payloads use one `apiVersion: "v1"`
contract. Financial operations (API keys, provider accounts, payments, checkout,
payment links and payouts) require an approved merchant.

HTTP idempotency compares the current request hash and path before returning a
stored response. There is one receipt format and one encryption binding.

## Wire conventions

- JSON fields use camelCase. Existing Python voice messages retain `turn_id`.
- Money is decimal integer centime strings; JSON numbers/floats are rejected.
  Amount range, arithmetic, balance limits, fee computation, and account eligibility
  remain transactional service/ledger rules. Never use `Number` for money.
- UUIDs remain UUID strings; BIGSERIAL identifiers remain decimal strings.
- Timestamps are ISO strings with timezone; settlement dates are `YYYY-MM-DD`.
- Query `limit` is a string from `1` through `100`, defaulted to `50` by services.
  Cursors are opaque, bounded strings. Responses are `{ items, nextCursor }`.
  Services translate cursors to the scoped repository key and validate ownership.
- Query booleans are the literal strings `true` and `false`; no truthiness coercion.
- Bodies/responses reject unknown fields. HTTP header objects allow transport fields.
  POST action endpoints with `EmptyBodySchema` require a JSON `{}` body.
- Validation errors never echo input, Zod issues, credentials or database errors.
  Conflict responses allow the stable `conflict` and `idempotency_conflict` codes.

## Money and partner boundaries

Money mutations require `Idempotency-Key`, scoped by authenticated merchant,
method and route, with canonical-body fingerprints and transactional replay/storage.
Public checkout keys must instead be scoped to that checkout capability; public
payment-link keys must be scoped to that link and request intent. Never reuse the
merchant-only idempotency repository directly for anonymous requests. Fresh secret
issuance and credential actions are deliberately not generic idempotent mutations;
services must never persist raw secrets in ordinary replay records. API-key and
webhook-secret creation/rotation need a separate short-lived encrypted one-time
response mechanism or a documented conflict on a lost response.

Payout fees, actors, partner references, statuses and ledger ids are derived by
services. Merchants create payment requests and request/cancel eligible refunds or payouts; they do
not mark outcomes successful. No public endpoint posts/reverses journal entries,
changes wallet tiers/balances, approves verification, or records settlement.
Verification accepts only the partner flow choice; the partner supplies results.
No ID cards, selfies, RIB scans, company-document fields or upload endpoints exist.
A typed RIB is accepted only when adding a bank destination, encrypted by the
service and returned solely as its last four digits.

Public checkout projections exclude merchant credentials, customer data and internal
payment/wallet identifiers. Product image URLs are product display assets. Card
entry remains on the partner's hosted page, reached by a validated GET or POST
redirect. Provider form fields must be allowlisted by the gateway. Services must
validate configured partner destinations and merchant redirect origins, which must
use HTTPS. The synthetic `cmi_test` gateway is available only when the server's
`NODE_ENV` is not `production`. URL syntax
schemas do not prevent SSRF: webhook delivery needs DNS/IP validation, redirect
controls, timeouts and network egress restrictions before it can run.

Webhook payloads use typed resource projections, not raw outbox/callback JSON.
Receivers must verify signatures against the original bytes and deduplicate event
ids. Billing webhooks include `invoice.issued`, `invoice.paid`,
`subscription.activated`, `subscription.past_due` and `subscription.canceled`.
Their payloads contain the existing invoice or subscription DTO, excluding
decrypted billing details and customer contact fields.

Invoice issuance through the invoice API, checkout and renewal worker records
events in the same transaction as issuance. A zero-total invoice emits both issued
and paid events. Captured-payment callbacks compare the locked invoice and
subscription states before and after recording the receipt; partial payments,
overpayments of an already-paid invoice and matching retries do not repeat the
paid or activation event. Recovery that actually changes a subscription still
emits its transition. Scheduling end-of-period cancellation emits no canceled
event until the cancellation takes effect.

API mutations enqueue publication in their transaction. Subscription and callback
workers wake the existing outbox publisher after processing, including on an idle
retry after a committed batch. Delivery uses the existing signing and retry flow.
Receivers should fetch the current subscription before changing access when
events arrive out of order.

Ordinary API-key/webhook reads exclude secrets. Responses containing tokens,
key secrets, MFA setup URIs, recovery codes or signing secrets require `Cache-Control:
no-store` and must never be logged. Checkout capability URLs also require log and
referrer redaction before their routes are exposed.

Platform-wide reconciliation, safeguarding/receivable provisioning, raw callback
inbox, outbox publishing, monitoring-alert review and operator approvals remain
internal. They need a distinct operator authority; merchant `admin` is not platform
staff. Adding HTTP endpoints for those tables would incorrectly expose authority.

## Chat and voice

Chat requests contain message text and optional untrusted user/chat history.
They accept no merchant id, system role, tool calls or write authority. The service
resolves the authenticated path scope and supplies only read tools. Citations are
public HTTPS links. Action cards are proposals requiring user confirmation; only
normal authenticated money endpoints may execute a confirmed request.

Background requests use `POST .../chat/runs` with `Idempotency-Key` and return
`202 { run }`. The requesting user polls `GET .../chat/runs/:chatRunId`
or streams `GET .../chat/runs/:chatRunId/events` for status, provisional
progress and the existing chat result. Input/results are encrypted; the durable
row and scoped ID-only queue message commit together. The TypeScript worker owns
retries and recovery and calls FastAPI's private `/internal/chat/stream` endpoint
with a fresh read grant. Optional Redis stores encrypted attempt-scoped provisional
text; SQL owns the final result. See the [SSE guide](sse.md) for event schemas,
ownership checks, reconnect behavior and the worker/API boundary.

The voice token endpoint is a declared browser-session endpoint. Browser sockets
connect to `/voice/stream`, authenticate in the first JSON frame, and send mono
16 kHz signed little-endian 16-bit PCM in binary frames. JSON control/event schemas
match `apps/chat/src/voice/contracts.py`; limits match `voice/audio.py`. Tokens last
60 seconds. Use WSS in deployed environments. Tokens never go into socket URLs.

## Server-sent events

Implemented streams are chat run events, merchant payment snapshots and
public checkout snapshots. Success uses `text/event-stream`; errors before streaming
remain JSON. Payment `/events` remains JSON history. The strict SSE envelopes reuse
existing response DTOs and are exported through `@atlas/contract`.

See the [SSE guide](sse.md) for exact paths, authorization, safe errors, heartbeat
and lifetime limits, closing states and reconnect rules. Streams observe committed
state and do not replace queues, financial transactions or durable history.

## Runtime and integration boundaries

`apps/api/src/app/routes.ts` is the source of truth for mounted modules; the
catalogue also declares merchant `events` and `invitations` interfaces that are
not registered there. Authentication/authorization middleware, DTO mappers,
idempotent business orchestration and the API's PATCH/DELETE CORS configuration
are implemented. A declared contract alone still provides none of those behaviors.

`apps/worker/src/modules/README.md` describes implemented background workflows.
The worker's bootstrap separately enables provider-backed payment, payout, refund,
verification, settlement and reconciliation processors when real operations are
injected. The API's integration hook supplies provider resolution, payout fees and
payment-link return policies. See the [API composition guide](../apps/api/src/bootstrap/README.md)
for configuration and unavailable behavior when these policies are missing.

Provider adapters, deployment configuration and live acceptance remain separate
from local contract/service validation. Synthetic PostgreSQL tests establish
repository and HTTP behavior, not connectivity to a real payment provider.

## Specification and checks

```sh
pnpm --filter @atlas/api... build
pnpm --filter @atlas/contract --filter @atlas/api typecheck
pnpm --filter @atlas/contract --filter @atlas/api test
```

`apps/api/src/documentation/register.ts` registers Swagger for mounted routes;
tests inspect `app.swagger()` after the application is ready. There are currently
no `openapi:contracts` or `openapi:export` package scripts. The complete declared
catalogue and voice JSON schemas are named exports from `@atlas/contract`.
WebSocket framing is not OpenAPI HTTP.

Zod JSON Schema conversion supports the wire schemas used here. Custom refinements
such as unique permissions and nonempty PATCH bodies are also runtime checks;
OpenAPI tooling cannot fully express every cross-field/business invariant. See
[Zod JSON Schema documentation](https://zod.dev/json-schema).

## Merchant API-key permissions

Customer, product, price, plan, invoice, subscription and tax-rate routes accept
server-side merchant API keys with an explicit resource `:read` or `:write`
permission. Writes do not grant reads. Existing keys retain their explicit grants.
Merchant isolation, approval, expiry and revocation checks use the shared
authentication and service authorization helpers. Mutations reauthorize in their
transaction before execution or an idempotent replay; cached reads reauthorize
before accessing the cache.

Nested routes use the returned resource's scope: customer and invoice payment
lists require `payments:read`, and subscription invoice lists require
`invoices:read`. `GET /v1/merchants/:merchantId/subscriptions/:subscriptionId/invoices`
checks the scoped subscription and delegates to the existing invoice list reader.
Invoice and subscription streams use the corresponding read scope and refresh
credential authorization on every snapshot read. Session role policies continue
to apply to browser and bearer-session callers.
