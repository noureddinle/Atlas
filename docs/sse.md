# Server-sent events

SSE exposes authorized state changes from existing background workflows.
PostgreSQL remains authoritative for status and results. Subscribing, disconnecting
or reconnecting does not submit work, retry a provider operation or change money.

## Implemented endpoints

All paths below use `GET`. `scope` means `/v1/merchants/:merchantId/:mode`.

| Path | Authorization | Events |
| --- | --- | --- |
| `{scope}/assistant/jobs/:assistantJobId/events` | Verified user session, current merchant access and requesting-user ownership | `assistant.job.snapshot`, `assistant.job.progress`, `assistant.stream.error` |
| `{scope}/payments/:paymentId/stream` | Current merchant session access, or a scoped secret API key with `payments:read` | `payment.snapshot`, `payment.stream.error` |
| `/v1/public/checkout/:checkoutToken/stream` | Checkout capability token and current merchant eligibility | `checkout.snapshot`, `checkout.stream.error` |

Merchant streams require the existing `Authorization: Bearer ...` header. Checkout
uses the token in its path; never copy merchant credentials into a checkout URL.
The checkout stream projects only `PublicCheckoutSessionResponseSchema`: quote,
display and status fields, without customer contact data, internal checkout/payment/
wallet identifiers, provider instructions or return URLs. Request logs use the
checkout route template, and responses include `Referrer-Policy: no-referrer`.

`GET {scope}/payments/:paymentId/events` remains paginated JSON payment history.
The assistant `/events` suffix is an existing SSE endpoint; these paths intentionally
have different response types. Existing JSON resource reads remain available.

## Wire format and lifecycle

Each named SSE event contains the complete typed envelope in its JSON `data`:

```text
event: checkout.stream.error
data: {"type":"checkout.stream.error","data":{"code":"stream_unavailable"}}

```

Public envelope schemas and inferred types live in each feature's `stream.ts` in
`packages/contract/src` and are exported through `@software/contract`. Successful
responses use `text/event-stream; charset=utf-8`. Authentication, validation and
initial read failures remain ordinary JSON errors before the response is hijacked.
After streaming starts, a failure can emit the feature's error event with the safe
code `access_denied` or `stream_unavailable`, then close. A lost connection may close
without an error frame.

Each connection begins with the currently authorized snapshot and emits subsequent
snapshots only when their contents change. Access is refreshed on each poll. Payment
and checkout polling runs every two seconds; assistant polling runs every two seconds
while queued and every 250 ms while running.

The shared transport sends heartbeat comments every 15 seconds when no write is
in progress, bounds a connection to 60 seconds, bounds each write to ten seconds,
and limits encoded frames to 256 KiB. It applies backpressure and stops on client
disconnect or shutdown. Responses carry `Cache-Control: no-store, no-transform`
and `X-Accel-Buffering: no`.

| Resource | States that keep the stream open | Snapshot that closes it |
| --- | --- | --- |
| Assistant job | `queued`, `running` | `succeeded`, `failed` |
| Payment | `created`, `pending` | Any other persisted payment status |
| Checkout | `open`, `redirected` | `complete`, `expired`, `canceled` |

A payment stream closes after its payment outcome; it does not stay subscribed for
future refunds. Checkout expiry follows persisted workflow state. Passing
`expiresAt` does not itself end a redirected checkout whose payment may still
succeed. Neither server nor consumer should invent an expired outcome from a clock.

## Reconnecting and provisional assistant text

Consumers stop after a closing-state snapshot or `access_denied`. For a transient
disconnect or `stream_unavailable`, reconnect to the same GET with bounded backoff
and jitter after checking current credentials. Do not resubmit a creation/payment
POST to resume observation. Repeated initial authentication failures require
resolving access before reconnecting.

These streams do not emit SSE event IDs or replay `Last-Event-ID`. Reconnecting
returns a fresh snapshot, not every intermediate transition. Use existing JSON
history where available when historical transitions are required. A reconnect
after completion sends the final snapshot and closes again.

Assistant progress contains the full provisional text for one `attempt` and a
monotonic `sequence`, rather than append-only token deltas. Replace provisional
text on a newer sequence; reset it for a newer attempt and ignore older progress.
The worker reads FastAPI's private `/internal/chat/stream` and writes encrypted
attempt-scoped progress to optional Redis storage. API reads verify the SQL job
lease and ownership before exposing it. Missing progress or a Redis outage leaves
SQL snapshots and the final stored result available. The final succeeded job
snapshot is authoritative for reply text, citations and proposals. Disconnecting
an API subscriber does not cancel the durable assistant job.

## Code ownership

| Layer | Responsibility |
| --- | --- |
| `packages/contract/src/{assistant,payments,checkout}/stream.ts` | Strict public event schemas and inferred DTOs |
| Feature `reads.ts`, or checkout `public.ts` | Fresh authorization, scoped repository reads and approved projections |
| Feature `stream.ts` | Initial read, change detection, polling, safe errors and closing states |
| Feature `handlers.ts` | Typed request/reply adapter through `sendSseEvents` |
| Feature `routes.ts` | Contract registration, rate-limit bucket and `preClose` cancellation |
| `apps/api/src/http/sse.ts` | Fastify headers/hijack, cancellation and safe transport failure handling |
| `packages/infra/src/http/sse/` | Encoding, writes, backpressure, heartbeats and connection limits |
| `apps/api/src/bootstrap/assistant/` | Assistant service composition and optional Redis progress reader |
| Worker modules and database repositories | Durable claims, provider outcomes, results and business transactions |

## Further candidates

The following resources currently have JSON APIs rather than SSE endpoints. This
is a suggested order for later work, not an implemented stream surface.

| Priority | Resource | Change worth observing |
| --- | --- | --- |
| 1 | Payouts | Requested/processing payout reaches paid, failed or canceled |
| 1 | Refunds | Requested/processing/pending refund reaches succeeded, failed or canceled |
| 2 | Account verifications; merchant identity verification when asynchronous results are integrated | Partner verification moves from pending to verified, rejected or expired |
| 3 | Invoices and subscriptions | A background-issued invoice is paid or a subscription's stored billing status changes |
| Optional | Settlements and wallet balances | Partner settlement changes available funds while a caller is observing balances |
| Optional | Webhook deliveries | Pending delivery succeeds, fails or exhausts retries during developer troubleshooting |

Catalogue CRUD such as products, plans, prices and tax rates has no current need
for a dedicated stream. Payment links already lead to the public checkout stream.
Additional stream implementations should reuse the existing transport and fresh
read authorization; queue payloads, internal callback rows and provider diagnostics
are not public events. Do not treat the declared merchant `events` JSON contract
as an already mounted general event stream.

## Verification and deployment

HTTP tests cover request metadata, headers, safe errors, token log redaction,
disconnects and plugin shutdown. Opt-in PostgreSQL acceptance tests create, migrate
and drop uniquely named child databases. They exercise full application middleware
and committed capture workflows with synthetic provider outcomes.

Set `SSE_TEST_ADMIN_DATABASE_URL` to an explicitly selected disposable PostgreSQL
instance whose login has `CREATEDB`. The following command refuses an unset URL:

```sh
: "${SSE_TEST_ADMIN_DATABASE_URL:?Set a disposable PostgreSQL admin URL}"
PAYMENTS_TEST_ADMIN_DATABASE_URL="$SSE_TEST_ADMIN_DATABASE_URL" \
CHECKOUT_TEST_ADMIN_DATABASE_URL="$SSE_TEST_ADMIN_DATABASE_URL" \
pnpm --filter @software/api exec vitest run \
  tests/modules/payments/stream.integration.test.ts \
  tests/modules/checkout/stream.integration.test.ts
```

Assistant PostgreSQL/Redis acceptance uses the separate explicit
`ASSISTANT_TEST_DATABASE_URL` and optional `ASSISTANT_TEST_REDIS_URL` settings.

The [API Terraform module](../terraform/modules/api/README.md) defaults to a
300-second request timeout, exceeding the application's 60-second stream lifetime.
Actual environment overrides and any external gateway still need verification.
With synthetic staging data, check that the first snapshot arrives immediately,
heartbeats arrive without buffering, an authorized committed outcome arrives before
closure, reconnect returns the current snapshot, and disconnect/shutdown releases
the subscription. Keep gateway idle/request timeouts compatible with the shared
transport and preserve its no-store/no-transform headers. Local tests and module
defaults do not establish deployed streaming behavior.
