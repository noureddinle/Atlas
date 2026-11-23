# API composition

`app/runtime.ts` owns the shared database, crypto clients, rate limiters, email
scheduler and job producer. It closes only resources owned by the application;
an injected database and rate limiters remain caller-owned.

`app/build.ts` controls startup, framework plugins, access middleware and failure
cleanup. `app/services.ts` constructs access services before middleware and the
remaining services after base routes. `app/routes.ts` explicitly mounts routes
in their established order. Callers import `buildApp` and `AppOptions` through
`app/index.ts`; `server.ts` owns listening and process signals.

Feature factories in this directory bind shared resources to module service
ports. Imports across feature modules use their public `index.ts` files.

Configured client factories live in `clients/`. This directory retains cache and
rate-limit policies, producer job registration, and crypto/service composition.
Auth receives an email publisher; the runtime closes it without closing its
shared queue a second time. Email provider transport runs only in the worker.

## Public URL configuration

The API now mounts checkout and payment-link routes. Startup requires:

```dotenv
CHECKOUT_PUBLIC_BASE_URL=https://checkout.example.com/c/
API_PUBLIC_ORIGIN=https://api.example.com
PAYMENT_LINK_PUBLIC_BASE_URL=https://checkout.example.com/l/
```

These are example domains to replace for the deployment. Checkout and link page
prefixes must be HTTPS URLs without credentials, queries or fragments. The API
origin must be an exact HTTPS origin without a path or trailing slash.

Public payment-link opening also needs return URLs, configured as a pair:

```dotenv
PAYMENT_LINK_SUCCESS_URL=https://checkout.example.com/payment-complete
PAYMENT_LINK_CANCEL_URL=https://checkout.example.com/payment-canceled
```

Alternatively, supply `paymentLinks.resolveReturnUrls` through the integration
hook below. Missing return URLs leave public link reads/management available and
make checkout opening return 503. Return URL origins must be enabled for the
merchant through the checkout-origins API and must use HTTPS. No redirect origins
are automatically granted.

These feature settings are loaded by `getCheckoutConfig` and
`getPaymentLinksConfig`, keeping unrelated worker and database CLI configuration
independent. `buildApp` also accepts validated `checkoutConfig` and
`paymentLinksConfig` values explicitly.

## Integration policies

`buildApp({ configureIntegrations })` calls the hook with the existing
`{ config, db, crypto }` resources. Return an `ApiIntegrationOptions` object:

| Port                             | Responsibility                                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `payouts.quoteFee`               | Quote the accepted fee in bigint centimes using the supplied transaction and scoped payout input.            |
| `verifications.resolveProvider`  | Resolve the configured provider's code and supported verification methods for the merchant.                  |
| `checkout.resolveProvider`       | Resolve the real gateway and approved hosted-page origins from routing pinned on the stored payment.         |
| `paymentLinks.resolveReturnUrls` | Resolve approved return URLs from the stored link and merchant context, overriding the paired configuration. |

Payout fees have no implicit zero/default rate. Without a fee policy, new quotes
and requests return 503; reads and cancellation remain available. Missing
verification/provider resolution returns unavailable errors. Checkout payment
preparation is rejected before mutation when its provider resolver is absent.
Keep provider configuration lookups local when a database transaction is supplied.
Payment callbacks resolve the synthetic `cmi_test` gateway only when the trusted
server configuration's `NODE_ENV` is not `production`; stored payment data never
enables it. Merchants must be approved for payments, checkout, payment links,
payouts, provider accounts and API keys.

## Jobs and events

The shared API producer registers auth email, chat processing, payment callback,
payment, payout, refund, account verification and outbox publication jobs. Feature bootstrap factories
pass the business transaction to `queue.send`; enqueue failure rolls the mutation
back. Job payloads carry scoped stored identifiers. Producers emit only the
current payload versions, which contain no test/live mode.

Payout and refund request/cancellation snapshots are appended transactionally.
Replays do not append events or enqueue duplicate processing. The worker's
provider-backed consumers must be configured separately with real adapters;
registering a producer does not activate those consumers.

## Chat transport

`chat/` groups configured chat dependencies. `service.ts` composes the
HTTP client from `clients/chat.ts`, read tools, signed grants, job encryption
and transactional enqueue. `progress.ts` owns a separate optional Redis reader
for encrypted, attempt-scoped provisional text. `index.ts` exports both factories.
`app/runtime.ts` closes the managed progress reader with the other shared resources.
Missing or unavailable Redis progress leaves authorized SQL snapshots and final
job results available.

Chat, voice-token and job-stream routes use the shared route limiter with separate buckets;
job creation shares the chat bucket.
`VoiceReplyDoneEventSchema` reuses `ChatResponseSchema` fields so final
voice events carry the same reply, citations and proposal cards as text chat.

## SSE composition

Chat, payment, payout, refund, checkout, verification, invoice and subscription
services are mounted through the existing
`app/services.ts` and `app/routes.ts` composition. Each feature's route plugin owns
the shutdown signal for its subscribers. `http/sse/response.ts` adapts Fastify replies to
the shared `@atlas/infra` transport. SSE GET requests do not enqueue jobs or
invoke providers. Checkout status streaming remains available without a payment
provider resolver. Payout streaming also remains available without a configured fee
policy or payout provider adapter. Refund streaming observes stored state through
the existing mapper and also needs no provider adapter.

`sse.ts` composes concurrency admission with Redis when configured and a bounded
memory backend for local development. Production requires a shared backend.
`AppOptions.sseLimiter` injects a caller-owned limiter; the runtime still releases
its own leases. Admission uses the existing API-key pepper to fingerprint scope
identities. `app/build.ts` decorates Fastify with admission and stops it in
`preClose`; runtime cleanup releases leases before closing the dedicated Redis
command client. Shared capacity and per-feature shutdown signals both reach the
HTTP adapter.

`notifications.ts` constructs the shared resource-change hub, PostgreSQL listener and
optional dedicated Redis subscriber for one API runtime. `app/build.ts` starts
the listeners after readiness, and `app/runtime.ts` awaits construction and closes
both listeners. Chat, payment, payout, refund and checkout bootstrap factories accept the
source through their service options. Checkout is created in `createAppAccessServices`,
where `resourceChanges.source` is supplied before access middleware is registered.
The internal checkout stream reader keeps its subscription target separate from
the public REST/SSE snapshot. Chat run state wakes from SQL updates; accepted
encrypted progress writes wake the same hub through Redis Pub/Sub. Progress reads
continue to use their separate command client and verify ownership and the current
attempt's SQL lease.

See the [SSE guide](../../../../docs/sse.md) for the implemented endpoints,
authorization, reconnect behavior and deployment acceptance checks.

## Browser authentication

`createAppAccessServices` passes validated idle/absolute session lifetimes to the
auth service. The HTTP cookie helper owns the transport and session-bound CSRF
proof; PostgreSQL retains session state and revocation. The app registers the
Fastify cookie plugin before access middleware, supplies the helper to middleware
and auth routes, and enables credentialed CORS for exactly `WEB_ORIGIN`. Explicit
Bearer sessions and merchant API keys keep their existing authentication path.
See [browser sessions](../../../../docs/browser-sessions.md).
