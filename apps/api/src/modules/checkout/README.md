# Checkout

`service.ts` composes merchant operations, public reads/authentication and payment
initiation. Handlers translate HTTP inputs; routes reuse `@software/contract`.
Database access stays in `@software/db`; provider I/O stays in `@software/gateways`.

The composition root supplies the database, field encryptor, HTTPS checkout page
prefix, approved merchant return origins and `resolveGateway(payment)`. Resolve
the provider and credentials using the routing pinned on the stored payment.
The resolution also supplies an HTTPS callback URL and exact approved hosted-page
origins. Never derive any of these from browser input.

Register the existing access middleware with `checkout: service`, then register
`checkoutRoutes` with `{ service }`. This module installs no authentication hooks.
Keep these routes unmounted until application middleware/configuration is wired.
Public routes log the route template instead of the capability URL, and stored
request paths use session IDs rather than raw tokens. Public responses use
`no-store` and `no-referrer`.

Apply migration `0024_checkout_payment_redirect` before serving checkout payment
requests. The generated schema includes its encrypted redirect column, which is
excluded from default repository projections and all public DTOs.

Payment initiation commits the payment, attachment and pending admission before
calling the provider. HTTP keys are namespaced by checkout session, keeping two
public capabilities independent even when customers choose the same key. The
shared idempotency executor caches the encrypted HTTP response. A separate,
record-bound encrypted redirect preserves recovery after cache expiry or a crash
between the provider response and HTTP response persistence.

Only the first durable claim calls `createPayment`. Uncertain retries invoke the
adapter's side-effect-free `recoverPayment` for the same order reference and
provider idempotency key. Missing/unknown recovery returns 503; it never fabricates
a failed payment, releases pending funds or submits another instruction. A new
attempt requires a definitively failed/canceled prior payment and a new key.

The bundled CMI adapter remains synthetic: it constructs forms locally and never
authenticates success. Provider adapters, callback processing and settlement are
separate integrations. Browser redirects never confirm payment or move balances.
The worker currently has placeholder handlers, so do not treat it as an outcome
processor. Payment-link checkout opening remains owned by its existing injected
callback; this module implements the six routes in `checkoutContract`.
