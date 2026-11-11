# Payment provider callback inbox

Import from `@software/db`. The API resolves the gateway from the stored payment's
pinned provider/account and verifies the original bounded UTF-8 request body.
It records the callback and enqueues processing in the same PostgreSQL transaction,
then responds to the provider after commit. Enqueue failure rolls back recording.
Payment outcome processing happens in a worker.

## Recording

`RecordPaymentProviderCallbackInput` carries the trusted provider ID, routed payment
ID, original body and the adapter's `PaymentCallbackVerification` result:

- `verified`: authentication succeeded and the normalized callback satisfies the
  shared contract. The API also checks its order reference against the routed
  payment. The stored `signature_valid` is true.
- `invalid_signature`: authentication failed. The stored `signature_valid` is false.
- `invalid_payload` or `unsupported_event`: the adapter must provide `signatureValid`.
  It is true only after successful authentication and false when authentication
  was not established. The repository persists this explicit decision. A verified
  callback rejected by the API for an order-reference mismatch retains true.

Every rejected result is terminal on arrival, with `process_error` set to its kind,
a random `rejected:` key, no payment binding and no normalized payload. Rejections
are never enqueued, including authenticated but unusable events. They cannot
occupy the stable identity of a genuine notification that follows.

For a verified callback, `dedupe_key` is the stable notification identity computed
by the adapter after authentication. The unique `(payment_provider_id, dedupe_key)`
identifies retries. `payload_matches` compares the normalized JSONB snapshot and
the routed payment ID. Authenticated retries may have different raw serialization
and still match. A different normalized event or payment binding returns
`payload_matches: false`; the API rejects that conflict without overwriting the row.
Matching retries do not enqueue another job. The first snapshot, receipt time and
body fingerprint remain unchanged.

New-format records retain only `body_sha256`, `body_bytes` and, for verified events,
`normalized_payload`. The legacy `raw_body` and `headers` columns remain empty for
these records, for every outcome. Headers are available to the verifier but are
not stored. All incoming bodies are limited to 256 KiB; the API rejects invalid
UTF-8 and rate-limits the callback route.

Migration 0018 introduced invalid-signature body redaction. Migration 0025 added
the normalized snapshot and separate fingerprint fields used by new records.
Historical raw bodies and signature metadata are not reconstructed by recording
new callbacks.

## Processing

Process ONE callback per transaction (the claim's default limit is 1):

1. `claimPendingPaymentProviderCallbacks` locks a signature-valid, due, pending row with
   `FOR UPDATE SKIP LOCKED`; concurrent workers take other rows.
2. Process it in the SAME transaction: validate the stored normalized snapshot,
   payment/provider/order binding, amount and currency; then apply `confirmPayment*`,
   checkout completion and outbox events. Processing is database-only.
3. Finish with `markPaymentProviderCallbackProcessed` (optionally linking the payment,
   which must belong to the same payment provider) or `rejectPaymentProviderCallback` with a
   technical code for notifications that can never succeed as-is. Commit.

If processing throws, roll back before recording its classified failure in a NEW
transaction. Terminal failures use `rejectPaymentProviderCallback`. Retryable
failures use `recordPaymentProviderCallbackFailure`, with backoff
(`CALLBACK_RETRY_SCHEDULE_SECONDS`: 30 s up to 24 h) and dead-lettering after
`MAX_CALLBACK_ATTEMPTS` (8) failures. If another worker completed the callback
after rollback, the service reports the attempt as stale. Retry scheduling uses
the `attempts` and `next_attempt_at` columns from migration 0017.

The gateway supplies an authenticated normalized snapshot; the worker validates it
again before deriving payment outcome commands. Raw bodies, authorization codes
and provider messages never enter those commands.

## Operations

`listPaymentProviderCallbacks` (pending oldest first; rejected/processed newest
first), `getPaymentProviderCallbackBacklog` for alerting, and
`requeuePaymentProviderCallback` after an operator fixed the cause of a rejection or
dead-lettering (resets the attempt count; audited as
`payment_provider_callback.requeued`). Requeue requires a signature-valid row with
a payment binding and normalized payload. Rejected adapter results cannot be
requeued even when their signatures were valid. Legacy rows without a normalized
snapshot also fail this check.

Callbacks are not merchant-scoped: never expose them to merchant APIs or assistant
tools. The default projection omits payloads and request content.
