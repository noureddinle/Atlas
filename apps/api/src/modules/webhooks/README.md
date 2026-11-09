# Merchant webhooks API

Nine routes manage endpoints, secret rotation, delivery history and manual retry.
Handlers reuse `@software/contract`; all queries/mutations use `@software/db`.
This module configures outbound merchant notifications, separate from incoming
payment-provider callbacks. No notification is sent by these API methods.

Supply `db` and the configured field encryptor. New secrets are envelope-encrypted
with `webhookSecretEncryptionOptions` from `@software/crypto`, bound to the stored
merchant, mode and endpoint UUID. The optional server-generated repository UUID
allows encryption before insertion. Existing repository callers retain database
UUID defaults. Credential reads are explicit and scoped, only for trusted rotation
code. Default projections and normal DTOs never contain a secret or ciphertext.

Creation and rotation return the secret in an encrypted idempotent response.
Same-key retries recheck current access and replay that response; GET/list never
recover the secret. Rotation uses the current encrypted value as its concurrency
fence. Future claims use the new secret; an already in-flight request may carry
the previous secret. Do not log signing secrets or delivery payloads.

HTTPS destinations are resolved outside mutation transactions. Every returned
address must be public unicast; private, loopback, link-local, reserved and IPv6
transition/mapped addresses are rejected. DNS errors/timeouts fail closed with
503. Registration validates DNS again on a replay, so DNS failure can temporarily
block replay without creating another endpoint. The delivery worker must resolve
again and PIN a validated address while retaining the original TLS hostname, and
must refuse redirects. Registration validation alone cannot prevent DNS rebinding
at send time. Only isolated tests inject `lookupHost`; there is no private-network
bypass flag.

Changing a URL or enabling an endpoint revalidates it. Enabling an existing URL
checks that it did not change between DNS validation and the transaction. Updates
that disable an endpoint abandon pending deliveries in the same transaction.
DELETE performs the same soft removal, preserving history. Endpoint lists default
to active entries; `includeInactive=true` allows managing disabled endpoints.

Delivery IDs/cursors are lossless BIGINT strings and are bound to the endpoint in
the path as well as merchant/mode. Manual retry only schedules an eligible failed
or abandoned delivery and invalidates an older claim through the existing repo.
A worker still has to claim, sign, send and record the HTTP result. Consumers must
deduplicate by event ID because delivery is at least once.

No new SQL migration or application hook registration is included. Install the
already-locked ipaddr.js dependency and rebuild crypto, contract and db before
using the module's public exports.
