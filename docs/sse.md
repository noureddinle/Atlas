# Server-sent events

SSE exposes authorized state changes from existing background workflows.
PostgreSQL remains authoritative for status and results. Subscribing, disconnecting
or reconnecting does not submit work, retry a provider operation or change money.

## Implemented endpoints

All paths below use `GET`. `scope` means `/v1/merchants/:merchantId`.

| Path                                                                   | Authorization                                                                            | Events                                                         |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `{scope}/chat/runs/:chatRunId/events`                                  | Verified user session, current merchant access and requesting-user ownership             | `chat.run.snapshot`, `chat.run.progress`, `chat.stream.error`  |
| `{scope}/payments/:paymentId/stream`                                   | Current merchant session access, or a scoped secret API key with `payments:read`         | `payment.snapshot`, `payment.stream.error`                     |
| `{scope}/payouts/:payoutId/stream`                                     | Current merchant session access, or a scoped secret API key with `payouts:read`          | `payout.snapshot`, `payout.stream.error`                       |
| `{scope}/refunds/:refundId/stream`                                     | Current merchant session access, or a scoped secret API key with `refunds:read`          | `refund.snapshot`, `refund.stream.error`                       |
| `{scope}/invoices/:invoiceId/stream`                                   | Current merchant session access, or a scoped secret API key with `invoices:read`         | `invoice.snapshot`, `invoice.stream.error`                     |
| `{scope}/subscriptions/:subscriptionId/stream`                         | Current merchant session access, or a scoped secret API key with `subscriptions:read`    | `subscription.snapshot`, `subscription.stream.error`           |
| `/v1/public/checkout/:checkoutToken/stream`                            | Checkout capability token and current merchant eligibility                               | `checkout.snapshot`, `checkout.stream.error`                   |
| `/v1/merchants/:merchantId/verifications/cases/:verificationId/stream` | Verified owner/admin session, current merchant access and personal KYC subject ownership | `verification.case.snapshot`, `verification.case.stream.error` |

Merchant streams accept the browser session cookie or an explicit
`Authorization: Bearer ...` credential. Browser fetch streams include credentials
and their expected `X-Session-Id`; safe GET streams do not need a CSRF proof. See
[browser sessions](browser-sessions.md). Checkout uses the token in its path; never
copy merchant credentials into a checkout URL.
The checkout stream projects only `PublicCheckoutSessionResponseSchema`: quote,
display, status and recurring billing fields. `recurring` is null for one-time
payments or contains the invoice's pinned billing interval and count. It excludes
customer contact data, internal checkout/payment/wallet identifiers, provider
instructions and return URLs. Request logs use the
checkout route template, and responses include `Referrer-Policy: no-referrer`.

`GET {scope}/payments/:paymentId/events` remains paginated JSON payment history.
The chat `/events` suffix is an existing SSE endpoint; these paths intentionally
have different response types. Existing JSON resource reads remain available.

## Wire format and lifecycle

Each named SSE event contains the complete typed envelope in its JSON `data`:

```text
event: checkout.stream.error
data: {"type":"checkout.stream.error","data":{"code":"stream_unavailable"}}

```

Public envelope schemas and inferred types live in each feature's `stream.ts` in
`packages/contract/src` and are exported through `@atlas/contract`. Successful
responses use `text/event-stream; charset=utf-8`. Authentication, validation and
initial read failures remain ordinary JSON errors before the response is hijacked.
Concurrency admission also happens before opening the source: exhausted capacity
returns JSON `429` with `Retry-After`, and a failed admission backend returns `503`.
After streaming starts, a failure can emit the feature's error event with the safe
code `access_denied` or `stream_unavailable`, then close. A lost connection may close
without an error frame.

Each connection begins with the currently authorized snapshot and emits subsequent
snapshots only when their contents change. All eight streams use resource-change
notifications to wake fresh authorized reads, with a 15-second fallback read when
idle. Without a notification source, payment, payout, refund, checkout, verification, invoice and subscription services
retain two-second polling; chat services poll every two seconds while queued and every 250 ms
while running.

Every refresh rechecks access. A merchant suspension or another access change that
does not emit a resource notification is detected on the next fallback read; an idle
stream does not promise immediate revocation.

## Database wakeups

Migration `0041_resource_change_notifications` adds filtered update triggers for
payments, checkout sessions and chat runs. Migration
`0042_payout_resource_notifications` adds payout status/paid-at update notifications
using the same function. Migration `0043_refund_resource_notifications` adds refund
status notifications through that function. Payout/refund intent is immutable;
private metadata and timestamp-only updates stay quiet. These triggers publish
ID-only hints on `resource_changes`; rolled-back writes do not produce
delivered hints.
Names, tokens, contact data, amounts and chat text are absent from the payload.
Migration `0051_chat_runs_naming` renames the durable chat resource and its trigger
to `chat_runs` and publishes `chat_run` hints. Historical migration identifiers
remain unchanged. See [the coordinated chat upgrade](chat.md).
All eight consumers use the shared notification source. Migration
`0048_verification_resource_notifications` adds verification-case status and
hosted-link wakeups. Its payload uses `providerEnvironment` (`sandbox` or
`production`); other resource notifications are scoped by merchant and resource
only. Strict schemas reject mixed scopes. Verification leases, versions and
timestamp-only writes do not publish wakeups.

Migration `0054_remove_env_mode` removes the test/live partition. All hints use
`resource_changes` with `{"version":1,"resource":...,"merchantId":...,"resourceId":...}`;
verification-case hints also carry `providerEnvironment`. Publishers and listeners
use this one current schema.

Migration `0049_invoice_resource_notifications` publishes invoice hints for
public summary changes and inserted capture receipts. Receipt notifications use
the owning invoice ID, so balance-only changes wake the same subscription.
Timestamp-only and encrypted billing-detail changes stay quiet. Invoice/receipt
guards and journal rules remain authoritative; notifications do not apply payments.

Migration `0050_subscription_resource_notifications` publishes scoped ID-only
subscription hints when status, billing periods, invoice schedule, cancellation,
future-invoice tax settings, price/quantity or technical metadata changes.
Timestamp-only and unchanged writes stay quiet. Subscription notifications reuse
the existing merchant-scoped function and shared listener. Updates do not enqueue
renewals, charge a customer or authorize entitlements merely because a stream
is open.

Each API runtime owns one PostgreSQL listener, one local `ResourceChangeHub`, and
an optional dedicated Redis subscriber when `REDIS_URL` is configured. Both listeners
start after application readiness and close with the runtime. The PostgreSQL listener
needs a persistent session and uses the configured `DATABASE_URL`.
Subscribers share this connection and subscribe by resource, merchant and ID.
Verification subscriptions add the case's stored provider environment.
Notifications are ephemeral hints, not a durable event log or authorization proof.
After reconnecting and registering `LISTEN` or `SUBSCRIBE` again, each listener wakes
existing subscriptions so they reconcile current state.

Active streams perform an authorized preflight read, subscribe, then reread before
their first frame to cover changes between preflight and subscription. Changes
received during a read remain pending. The fallback also covers missed hints and
related data changes, such as merchant display details. Checkout routing comes from
the authorized repository result and stays separate from the public DTO. Returning
an unconsumed iterator allocates no watcher; disconnect, completion and shutdown
release an allocated subscription.

Accepted chat progress writes store encrypted cumulative text and publish an
ID-only wakeup in the same Lua script. Stale or duplicate sequences do not publish.
Redis channels include the client's environment key prefix and database number;
Pub/Sub itself does not isolate database numbers. The subscriber uses its own socket,
separate from command clients for cache and progress reads. Notifications contain no
text, user/session IDs or attempt data. The API reloads the current SQL job, checks
ownership and its lease, and reads/decrypts the current attempt's progress as before.
Duplicate progress sequences and older attempts remain suppressed in SSE.

Apply migrations through 0054 before deploying these consumers, and deploy API and workers with
the updated shared progress store to enable progress wakeups. SQL notifications
do not depend on Redis. Missing Redis leaves job-state notifications and final SQL
results available; missed progress hints reconcile on reconnect or fallback.

## Transport limits

The shared transport sends heartbeat comments every 15 seconds when no write is
in progress, bounds SSE handling to 60 seconds including admission and preflight
reads, bounds each write to ten seconds, and limits encoded frames to 256 KiB. It applies backpressure and stops on client
disconnect or shutdown. Responses carry `Cache-Control: no-store, no-transform`
and `X-Accel-Buffering: no`.

All endpoints share concurrency admission through `sendSseEvents`. These limits
count simultaneous requests; existing request-rate limits still apply.

| Setting                                  | Default | Shared scope                                      |
| ---------------------------------------- | ------- | ------------------------------------------------- |
| `API_SSE_MAX_CONNECTIONS_PER_MERCHANT`   | 20      | All merchant streams across API keys and sessions |
| `API_SSE_MAX_CONNECTIONS_PER_CREDENTIAL` | 5       | One API key or session across merchant streams    |
| `API_SSE_MAX_CONNECTIONS_PER_CHECKOUT`   | 3       | One public checkout session                       |
| `API_SSE_MAX_CONNECTIONS_PER_IP`         | 20      | Public checkout streams from one client IP        |

Each setting accepts integers from 1 through 1,000. Merchant streams acquire their
merchant and credential slots atomically. Public checkout acquires checkout and IP
slots atomically; rejected requests retain no slots. Session and API-key IDs use
separate namespaces. Backend scope keys contain HMAC fingerprints of identities
and IP addresses, never raw tokens. IP selection follows Fastify's existing trusted
proxy configuration; only configure known proxy addresses.

When `REDIS_URL` is configured, a dedicated command client shares these limits
across API processes using atomic Redis scripts and Redis server time. Production
requires Redis or an injected shared `ConcurrencyLimiter`; local development and
tests can use the bounded memory implementation. API instances must share the
configured Redis namespace, API-key pepper and capacity settings.

Leases expire after 75 seconds, beyond the 60-second request deadline. They release
on completion, source errors, disconnects, deadline expiry and shutdown. Shutdown
stops admission before runtime cleanup releases leases and closes the Redis client.
If a process crashes or release fails, lease expiry restores capacity; there is no
renewal loop. New requests fail with `503` while the backend is unavailable. Existing
streams continue under their acquired lease and normal deadline. `Retry-After` is
based on lease expiry; slots may become free sooner when another stream closes.

| Resource          | States that keep the stream open     | Snapshot that closes it                                                |
| ----------------- | ------------------------------------ | ---------------------------------------------------------------------- |
| Chat run          | `queued`, `running`                  | `succeeded`, `failed`                                                  |
| Payment           | `created`, `pending`                 | Any other persisted payment status                                     |
| Payout            | `requested`, `processing`            | `paid`, `failed`, `canceled`                                           |
| Refund            | `requested`, `processing`, `pending` | `succeeded`, `failed`, `canceled`                                      |
| Checkout          | `open`, `redirected`                 | `complete`, `expired`, `canceled`                                      |
| Verification case | `pending`, `in_review`               | `completed`, `verified`, `rejected`, `expired`                         |
| Invoice           | All persisted invoice statuses       | None; reconnect after connection rotation while observation is desired |
| Subscription      | All persisted subscription statuses  | None; reconnect after connection rotation while observation is desired |

A payment stream closes after its payment outcome; it does not stay subscribed for
future refunds. Checkout expiry follows persisted workflow state. Passing
`expiresAt` does not itself end a redirected checkout whose payment may still
succeed. Neither server nor consumer should invent an expired outcome from a clock.

Verification snapshots reuse `HostedVerificationCaseResponseSchema`, including
the currently authorized unexpired hosted URL. They exclude personal subject IDs,
lease credentials, raw provider status, business facts and private decision codes.
Every refresh rechecks the active session and existing case authorization. A KYB
`completed` snapshot means that case processing finished; the existing merchant
KYB JSON endpoint reports its business assessment and production approval.

Invoice snapshots combine the existing public invoice summary and capture
balance. They preserve decimal-string amounts, including aggregate captures,
and omit billing contacts and ciphertext. Each refresh checks current merchant
access and the active session or API key with `invoices:read`. Invoice and balance
queries share a read-only repeatable-read transaction to avoid mixing document versions and capture totals.
Partial balances can change while the invoice stays open. Paid and void invoices
remain observable because late receipts and reconciliation metadata can still
change; the shared transport's connection lifetime bounds each subscription.

Subscription snapshots reuse `SubscriptionResponseSchema`, including current
periods, next-invoice time, future tax settings and cancellation fields. Each read
checks current merchant access and the active session or API key with
`subscriptions:read`. Paused and canceled states
remain observable because existing APIs permit subsequent public-field updates;
cancellation is never inferred from the clock or `cancelAtPeriodEnd` alone.
Only persisted billing transitions change the snapshot. A positive invoice being
issued leaves its subscription pending until the existing payment flow settles
it. A fully discounted invoice follows the existing zero-total settlement path.

Payout snapshots reuse `PayoutResponseSchema` and preserve integer centimes as
strings. They contain no RIB, encrypted account data, provider reference or internal
failure diagnostic. Streaming does not require a configured fee policy or provider
adapter; requesting or processing a payout still requires the existing configuration.

Refund snapshots reuse `RefundResponseSchema` and the existing scoped DTO mapper.
Historical refunds remain readable through their owning payment, including its
currency when absent on the refund; streaming does not adopt legacy routing or
change immutable historical rows. Snapshots exclude provider references, failure
diagnostics, reservation/completion journal IDs and encrypted/private data.

## Reconnecting and provisional chat text

Consumers stop after a closing-state snapshot or `access_denied`. For a transient
disconnect or `stream_unavailable`, reconnect to the same GET with bounded backoff
and jitter after checking current credentials. Do not resubmit a creation/payment
POST to resume observation. Repeated initial authentication failures require
resolving access before reconnecting. A JSON `429` response requires waiting at
least `Retry-After` seconds before another attempt. Use bounded backoff and jitter
for `503` responses as well.

Invoice and subscription observers reconnect while observation is desired,
including paid/void invoices and paused/canceled subscriptions. Those statuses do
not close these streams. A reconnect returns the latest authorized snapshot.
Stop reconnecting on `access_denied` until current authentication or membership
is resolved.

These streams do not emit SSE event IDs or replay `Last-Event-ID`. Reconnecting
returns a fresh snapshot, not every intermediate transition. Use existing JSON
history where available when historical transitions are required. For resources
with a closing state, reconnecting after completion sends the final snapshot and
closes again.

Chat progress contains the full provisional text for one `attempt` and a
monotonic `sequence`, rather than append-only token deltas. Replace provisional
text on a newer sequence; reset it for a newer attempt and ignore older progress.
The worker reads FastAPI's private `/internal/chat/stream` and writes encrypted
attempt-scoped progress to optional Redis storage. API reads verify the SQL job
lease and ownership before exposing it. Missing progress or a Redis outage leaves
SQL snapshots and the final stored result available. The final succeeded job
snapshot is authoritative for reply text, citations and proposals. Disconnecting
an API subscriber does not cancel the durable chat run.

## Code ownership

| Layer                                                                              | Responsibility                                                                      |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Feature `stream.ts` under `packages/contract/src`, including `verifications/cases` | Strict public event schemas and inferred DTOs                                       |
| Feature `reads.ts`, or checkout `public.ts`                                        | Fresh authorization, scoped repository reads and approved projections               |
| Feature `stream.ts`                                                                | Initial read, scoped subscriptions or polling, safe errors and closing states       |
| Feature `handlers.ts`                                                              | Typed request/reply adapter through `sendSseEvents`                                 |
| Feature `routes.ts`                                                                | Contract registration, rate-limit bucket and `preClose` cancellation                |
| `apps/api/src/http/sse/response.ts`                                                | Admission, overall deadline, Fastify headers/hijack, cancellation and lease cleanup |
| `apps/api/src/http/sse/admission.ts`                                               | Authenticated scope selection, safe admission errors and tracked lease ownership    |
| `apps/api/src/bootstrap/sse.ts`                                                    | Configured memory/Redis limiter and managed backend lifecycle                       |
| `packages/infra/src/concurrency/`                                                  | Atomic capacity acquisition, owned release and expiring leases                      |
| `packages/infra/src/http/sse/`                                                     | Encoding, writes, backpressure, heartbeats and connection limits                    |
| `packages/infra/src/notifications/`                                                | Scoped local wakeups and reconnecting PostgreSQL/Redis listeners                    |
| `apps/api/src/bootstrap/notifications.ts`                                          | Per-runtime notification source and cleanup                                         |
| `apps/api/src/bootstrap/chat/`                                                     | Chat service composition and optional Redis progress reader                         |
| Worker modules and database repositories                                           | Durable claims, provider outcomes, results and business transactions                |

## Further candidates

The following resources currently have JSON APIs rather than SSE endpoints. This
is a suggested order for later work, not an implemented stream surface.

| Priority | Resource                                                                                             | Change worth observing                                                                |
| -------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 1        | Partner account and merchant/payment-provider verifications when asynchronous results are integrated | Partner verification moves from pending to verified, rejected or expired              |
| Optional | Settlements and wallet balances                                                                      | Partner settlement changes available funds while a caller is observing balances       |
| Optional | Webhook deliveries                                                                                   | Pending delivery succeeds, fails or exhausts retries during developer troubleshooting |

Catalogue CRUD such as products, plans, prices and tax rates has no current need
for a dedicated stream. Payment links already lead to the public checkout stream.
Additional stream implementations should reuse the existing transport and fresh
read authorization; queue payloads, internal callback rows and provider diagnostics
are not public events. Do not treat the declared merchant `events` JSON contract
as an already mounted general event stream.

## Verification and deployment

HTTP tests cover request metadata, headers, safe errors, token log redaction,
concurrency rejection before opening, preflight deadlines, disconnects and plugin
shutdown. Unit tests cover merchant/credential/checkout/IP isolation and pending
admission cleanup. Opt-in Redis tests use independent clients to verify shared
capacity, atomic acquisition, expiry and owner-safe release. Opt-in PostgreSQL
acceptance tests create, migrate and drop uniquely named child databases. They exercise full application middleware
and committed capture workflows with synthetic provider outcomes. Checkout coverage
also verifies fallback access revocation, rollback isolation, listener reconnection
and subscription release after disconnect. Payout coverage exercises real reservation,
claim, paid, failure and cancellation journals using synthetic opening funds and
provider outcomes. It verifies commit-only notifications, quiet private submission
updates, scoped access, revocation, and reconnecting to a terminal snapshot. Refund
coverage captures and settles real fixture payments before requesting refunds,
then verifies reservation, processing, pending and success/failure/cancellation
workflows, commit-only notifications, and partial/full payment refund counters.
Provider results in these tests are synthetic; no external transfer is performed.

Set `SSE_TEST_ADMIN_DATABASE_URL` to an explicitly selected disposable PostgreSQL
instance whose login has `CREATEDB`. The following command refuses an unset URL:

```sh
: "${SSE_TEST_ADMIN_DATABASE_URL:?Set a disposable PostgreSQL admin URL}"
PAYMENTS_TEST_ADMIN_DATABASE_URL="$SSE_TEST_ADMIN_DATABASE_URL" \
CHECKOUT_TEST_ADMIN_DATABASE_URL="$SSE_TEST_ADMIN_DATABASE_URL" \
PAYOUTS_TEST_ADMIN_DATABASE_URL="$SSE_TEST_ADMIN_DATABASE_URL" \
REFUNDS_TEST_ADMIN_DATABASE_URL="$SSE_TEST_ADMIN_DATABASE_URL" \
pnpm --filter @atlas/api exec vitest run \
  tests/modules/payments/stream.integration.test.ts \
  tests/modules/checkout/stream.integration.test.ts \
  tests/modules/payouts/stream.integration.test.ts \
  tests/modules/refunds/stream.integration.test.ts
```

Chat PostgreSQL/Redis acceptance uses the separate explicit
`CHAT_TEST_DATABASE_URL` and optional `CHAT_TEST_REDIS_URL` settings.
Use an already-migrated disposable database for that suite. Shared listener tests
use `INFRA_TEST_ADMIN_DATABASE_URL` (unique PostgreSQL child database) and
`INFRA_TEST_REDIS_URL` (unique Redis key/channel prefixes).

The [API Terraform module](../terraform/modules/api/README.md) defaults to a
300-second request timeout, exceeding the application's 60-second stream lifetime.
Actual environment overrides and any external gateway still need verification.
With synthetic staging data, check that the first snapshot arrives immediately,
heartbeats arrive without buffering, an authorized committed outcome arrives before
closure, reconnect returns the current snapshot, and disconnect/shutdown releases
the subscription. Keep gateway idle/request timeouts compatible with the shared
transport and preserve its no-store/no-transform headers. Local tests and module
defaults do not establish deployed streaming behavior.
