# Checkout

`service.ts` composes merchant operations, public reads/authentication, payment
initiation and public payment-link checkout creation. Handlers translate HTTP
inputs; routes reuse `@software/contract`.
Database access stays in `@software/db`; provider I/O stays in `@software/gateways`.

`origins/` manages the merchant's approved checkout return domains. The checkout
module's `index.ts` exports both session and origin routes and service factories;
`app/routes.ts` registers them using the existing contracts. Origin approval and
activation require an owner/admin session, while checkout creation also supports
developers and API keys with `checkout:write`.

The database keeps `checkout_sessions` and `checkout_origins` separate. Sessions
store individual checkout transactions and their full return URLs; origins store
reusable merchant/mode approval settings. Deactivating an origin changes the
allowlist checked during checkout creation and payment preparation.

The composition root supplies the database, field encryptor, HTTPS checkout page
prefix, approved merchant return origins and `resolveGateway(payment)`. Resolve
the provider and credentials using the routing pinned on the stored payment.
The resolution also supplies an HTTPS callback URL and exact approved hosted-page
origins. Never derive any of these from browser input.

`app/build.ts` registers the existing access middleware with the service's
`authenticate` method before `app/routes.ts` mounts `checkoutRoutes`. This module installs no
authentication hooks. Without a configured provider resolver, `pay` returns 503
before preparing or committing a payment.
Public routes log the route template instead of the capability URL, and stored
request paths use session IDs rather than raw tokens. Public responses use
`no-store` and `no-referrer`.

The schema from migration `0024_checkout_payment_redirect` includes an encrypted
redirect column, which is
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

`links.ts` implements the callback consumed by the payment-links module. It
resolves merchant, mode, currency and fixed pricing from the stored public link;
variable-price links require a positive customer amount. The merchant is locked
before the link is rechecked and held, including before an idempotent replay.
The unique merchant/mode/currency wallet is resolved server-side and pinned on
the new session. Browsers cannot select another merchant, wallet or return URL.

Public opening keys are namespaced by stored link ID, and checkout URL responses
use the existing encrypted idempotency cache. Return URLs come from paired
configuration or an injected merchant-specific resolver. Their origins must be
active in the merchant's checkout-origin allowlist; the same policy is checked
again before payment preparation.

The worker implements callback outcomes and downstream accounting workflows.
Real provider adapters remain separately configured. The bundled CMI adapter is
synthetic and never authenticates success. Browser redirects never confirm a
payment or move balances. This module implements the six `checkoutContract`
routes, the four `checkoutOriginsContract` routes and the internal
`openPaymentLink` service operation.
