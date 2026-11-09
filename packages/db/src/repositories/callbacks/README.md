# Payment provider callback inbox

Import from `@software/db`. Store first, process later:
the HTTP callback route verifies the payment provider signature in the gateway adapter,
calls `recordPaymentProviderCallback` in its own short transaction, commits, and only
then answers the payment provider. Processing happens in a worker.

## Recording

`dedupe_key` is the payment provider's stable identity for the notification (for example
order reference + status + transaction ID), computed by the adapter after it
verified the signature. Payment provider retries hit the unique `(payment_provider_id,
dedupe_key)` and return `duplicate: true`; `payload_matches: false` means the
payment provider resent the same key with a different body. Log it, never overwrite.

Invalid signatures are terminal on arrival
(`process_error = "invalid_signature"`), receive a random `rejected:` key and
keep only a SHA-256 digest and UTF-8 byte count in `raw_body`, with empty
`headers`. No rejected body content is retained. An unauthenticated request therefore can
never occupy the dedupe key of the genuine notification that follows.
Migration 0018 permanently redacts previously stored invalid-signature bodies
and headers; rolling it back does not restore that content.
Rate-limit the callback route itself. Valid bodies are limited to 256 KiB. Store only
the headers the adapter needs; `authorization`, `cookie`, `set-cookie`,
`proxy-authorization` and `x-api-key` are refused.

## Processing

Process ONE callback per transaction (the claim's default limit is 1):

1. `claimPendingPaymentProviderCallbacks` locks a valid, due row with
   `FOR UPDATE SKIP LOCKED`; concurrent workers take other rows.
2. Process it in the SAME transaction: callback handling is database-only
   (normalize, then `confirmPayment*`, checkout completion, outbox events).
3. Finish with `markPaymentProviderCallbackProcessed` (optionally linking the payment,
   which must belong to the same payment provider) or `rejectPaymentProviderCallback` with a
   technical code for notifications that can never succeed as-is. Commit.

If processing throws, roll back and call `recordPaymentProviderCallbackFailure` in a
NEW transaction. The callback is retried with backoff
(`CALLBACK_RETRY_SCHEDULE_SECONDS`: 30 s up to 24 h) and dead-lettered after
`MAX_CALLBACK_ATTEMPTS` (8) failures, so one failing notification never blocks
the inbox. Retry scheduling uses the `attempts` and `next_attempt_at` columns
from migration 0017.

The current gateway callback interface must still map a verified callback to
the normalized outcome inputs of the payments repository. Never pass raw
bodies, authorization codes or provider messages into payment commands.

## Operations

`listPaymentProviderCallbacks` (pending oldest first; rejected/processed newest
first), `getPaymentProviderCallbackBacklog` for alerting, and
`requeuePaymentProviderCallback` after an operator fixed the cause of a rejection or
dead-lettering (resets the attempt count; audited as
`payment_provider_callback.requeued`). Invalid-signature rows cannot be
requeued. Callbacks are not merchant-scoped: never expose them to merchant
APIs or assistant tools. The default projection omits bodies and headers.
