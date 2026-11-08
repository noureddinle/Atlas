# Transactional outbox

Import from `@software/db/repositories/outbox`. Call `appendOutboxEvent` in the
SAME transaction as the state change it describes, so an event exists if and
only if the change committed. `data` is the public snapshot merchants receive:
the same shape as the API DTO, money and IDs as strings (bigint is rejected),
at most 64 KiB, never secrets, contact data or provider payloads.

Event types come from `outboxEventTypes`. Webhook subscriptions are validated
against the same catalogue in `@software/shared/events`, also used by the API
contracts. Checkout events use `checkout.completed`, `checkout.expired` and
`checkout.canceled`; audit action names are separate.

## Publishing

One publisher transaction does all three steps:

1. `claimUnpublishedOutboxEvents` (oldest first, `FOR UPDATE SKIP LOCKED`);
2. `enqueueWebhookDeliveries(trx, event.id)` from the webhooks repository for each event;
3. `markOutboxEventsPublished` with the claimed IDs.

Concurrent publishers claim disjoint batches. A rollback leaves events in the
outbox for the next poll, and fan-out is idempotent per endpoint and event.

## Reads

`listMerchantOutboxEvents` is the merchant event history (newest first,
optional type filter, cursor on the last event ID). `getOutboxBacklog`
reports unpublished count and age for alerting.
