# Webhook endpoints and deliveries

Import from `@atlas/db`. Endpoint commands lock the
merchant, append their audit record in the same transaction and require the
merchant from authentication. Each merchant has a single endpoint/delivery
dataset.

## Endpoints

`createWebhookEndpoint` takes an HTTPS URL without credentials, a
subscription (`["*"]` alone, or event types from the outbox catalogue) and the
signing secret already encrypted by the service. The service generates the
secret (packages/crypto `generateWebhookSecret`), shows it once and must check
that the URL resolves to a public address before any delivery (SSRF). Only
approved merchants can create or re-enable endpoints. At most 16 active
endpoints per merchant.

`updateWebhookEndpoint` changes URL and/or subscription.
`rotateWebhookEndpointSecret` is optimistic on the secret the caller read.
`disableWebhookEndpoint` abandons the endpoint's pending deliveries
(`failed`, `endpoint_disabled`) so nothing reaches a URL the merchant turned
off; `enableWebhookEndpoint` does not resend them. The default projection never
includes the secret. `findWebhookEndpointCredentials` returns the encrypted
secret. Encryption binds the secret to its merchant and endpoint UUID.

## Deliveries

`enqueueWebhookDeliveries` (called by the outbox publisher) creates one
delivery per active endpoint of the SAME merchant that subscribes to the
event type and existed when the event was created. It is idempotent and
takes the same merchant lock as endpoint lifecycle commands. Disable therefore
waits for in-flight fan-out, then abandons its deliveries before committing.

The delivery worker:

1. `claimDueWebhookDeliveries` in a SHORT transaction, then COMMIT. The claim
   increments `attempt`, issues a fresh `claim_token` (migration 0017) and
   pushes `next_retry_at` forward by a lease (default 120 s). If the worker
   dies, the delivery becomes due again when the lease ends; a delivery whose
   final attempt's lease expires becomes `gave_up` (`lease_expired`). The
   result includes the encrypted secret and event payload for trusted worker code
   only. Decrypt using the merchant and endpoint binding.
2. Sign (packages/crypto `signWebhook`) and send outside any transaction.
3. Record with `recordWebhookDeliverySucceeded` (2xx) or
   `recordWebhookDeliveryFailed` (technical code only, never the response
   body), passing the claim's `claim_token` and `attempt`. Only the current
   claim can record an outcome, once. A late result after a lease expiry,
   re-claim or manual resend returns `undefined`.

Retries follow `WEBHOOK_RETRY_SCHEDULE_SECONDS` (1 min, 5 min, 30 min, 2 h,
12 h, 24 h); `Retry-After` can lengthen but never shorten a delay. After
`MAX_WEBHOOK_DELIVERY_ATTEMPTS` (7) the delivery is `gave_up`.
`retryWebhookDelivery` lets a merchant resend a failed or abandoned delivery of
an active endpoint with a fresh set of attempts (audited with the delivery ID).
Any claim held by an older worker is invalidated.

Merchants must de-duplicate on the event ID: a request can be delivered more
than once (timeouts, lease expiry, manual resend).
