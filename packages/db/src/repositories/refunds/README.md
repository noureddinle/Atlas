# Refund requests and reservations

Import from `@software/db`. Call mutations inside
`withTransaction` and propagate failures. Authentication supplies merchant/mode;
the business service authorizes the actor and user confirmation. Refund commands
are never assistant tools. No gateway calls, card details or bank/RIB destinations
are accepted here; refunds ultimately return through the original payment payment provider.

`requestRefund({merchant_id, mode, payment_id, amount_minor, currency: "MAD",
reason_code, idempotency_key, actor})` creates an unsent `requested` refund and
moves its exact principal from available to reserved in the same transaction.
Reason codes are technical values only: requested_by_customer, duplicate or
fraudulent. Free-form messages/card/provider payloads are not stored. Normal
reads omit fingerprints/internal keys and the legacy free-form reason field.

Only a managed, fully settled captured payment is supported at this stage. Wallet
and payment provider account must remain eligible for a new request. Routing comes from
the original payment; the caller cannot substitute a payment provider, wallet or recipient.
Refunds before settlement and already partially/refunded payment outcomes need
subsequent accounting support. Historical refunds of unknown accounting state
block automatic new requests until separately reconciled.

Partial refund requests are allowed. All requested/in-flight/successful amounts
count against the original payment principal; canceled/definitively failed amounts
do not. Locks serialize request budgeting, and deferred SQL checks independently
reject excess obligations. Sufficient available funds are required. Settlement
fees are not returned automatically: a merchant refunding full gross may need
available funds from other payments to cover previously deducted payment provider fees.
No platform fee or bank transfer is posted by requesting a refund.

Idempotency keys are merchant/mode scoped. Fingerprints cover payment, amount,
currency and normalized reason, excluding actor/trace IDs. Identical retries return
the original refund's current state without another hold/audit, including after
cancellation or later eligibility changes. Changed intent under the same key
conflicts. Never reuse a canceled request's key to create a new refund.

`cancelRefundRequest` cancels only an unsent `requested` refund. It exactly
reverses that refund's original hold, releases its refund budget, and appends an
audit in the same transaction. It remains available after wallet freeze/provider
deactivation; original history is retained and matching cancellation retries replay.
A processing transfer cannot use this cancellation method.

Migration 0016 preserves existing refunds without inferring journal/routing
metadata. Reads scope historical refunds through their stored owning payment,
while commands reject adoption of missing metadata. New refund intent and journal
links are immutable; exact hold/reversal linkage, per-payment limits and no
detached journals are checked by SQL. Populated rollback refuses data loss.
Additive refund-status enum labels remain after rollback; the shared type is not
recreated and the historical default remains unchanged. New requests explicitly
supply requested status.

This step exposes request, cancel and bounded scoped queries only. Submission
claiming, authenticated payment provider success/failure, payment refund counters/status
history, returns and durable dispatch/recovery are the next workflow. Until that
workflow is implemented, SQL blocks processing/success/failure transitions for
managed refunds. A pending payment provider response or timeout must never release funds
or count as a successful refund.
