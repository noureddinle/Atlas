# Payout repository

All mutations run inside `withTransaction`; propagate failures. Authentication
supplies merchant/mode and the business service authorizes the actor, computes
the trusted fee and obtains user confirmation. No assistant may call these
mutations. The repository never contacts a gateway or decrypts a bank account.

## Request and cancel

`requestPayout` snapshots payment provider routing and verified bank destination, then
reserves principal plus fee: debit available, credit reserved. `amount_minor`
is the amount reaching the bank; `fee_minor` is charged in addition. No fee
revenue or safeguarding asset moves until confirmed success. Exact retries return
the original request's current state, including after cancellation, without
another hold. Different financial intent under the same key conflicts.

`cancelPayoutRequest` is only for unsent requests. Its exact reversal restores
available funds, preserving all journal history. It works after bank disablement,
provider deactivation or wallet freeze. Processing transfers cannot use it.

## Claim and dispatch boundary

`claimPayoutForProcessing` rechecks wallet/payments/identity eligibility, the pinned
bank verification, current single-transaction limit and safeguarding readiness.
It atomically claims requested -> processing, with a database timestamp and audit.
It returns `claimed` and a stable `provider_idempotency_key` derived from payout
ID and mode. Concurrent claims return one `claimed: true`; processing retries
return `claimed: false` with the original timestamp/key and keep the hold.

Commit this transaction before gateway I/O. Only the successful initial claim
allows first submission. A retry after a crash/timeout must first query the
payment provider using the same key/reference. Safe resubmission requires a gateway's
explicit idempotency guarantee. Otherwise leave the hold for reconciliation.
Do not create a new key, release funds, reset to requested, or assume an absent
response means the bank transfer failed. A readiness check is not a reservation
of physical bank funds and does not replace reconciliation.

`recordPayoutSubmission` stores an authenticated accepted/pending transfer
reference without changing balances. Its payment provider must match the pinned routing.
References are immutable and unique per payment provider/mode among managed payouts.
Matching late acknowledgments after a terminal result replay harmlessly.

## Confirmed outcomes

Only a trusted gateway adapter/worker may supply a normalized authenticated
payment provider outcome, never a browser request, raw HTTP status or model output.
The adapter binds payout ID and merchant to the stored dispatch key/reference;
it must verify destination/recipient and paid amount against the original
instruction. The repository additionally checks merchant/mode, payment provider,
transfer reference, exact principal and currency. Keep raw provider messages,
credentials and RIB data outside these commands and audit metadata.

`confirmPayoutPaid` requires processing state and a valid payment provider `paid_at`.
It atomically debits the exact principal+fee from reserved, credits principal
from this payment provider's safeguarding asset, and credits the fee to revenue. Zero
fees produce no zero-valued entry. Confirmed journal events remain recordable
when eligibility changes after dispatch. Insufficient or damaged ledger state
fails the whole transaction: keep the transfer processing for reconciliation,
never overwrite balances to force it through.

`confirmPayoutFailed` accepts only definitive normalized failure codes. It
exactly reverses the original hold and records the payment provider reference and code.
Timeout/unknown is not a failure code. A payment provider must guarantee the transfer
will not subsequently pay before the worker applies a failed result.

Matching terminal retries do not add journals/audits. Changed references,
amounts, currency, success timestamps, failure codes or contradictory terminal
results conflict. Database constraints check exact paid postings, linkage,
immutable terminal metadata and one transfer reference per payment provider/mode.
Post-payment returns need a separate reviewed accounting workflow.

## History and integration

Historical rows remain unchanged; missing routing/reservation/processing history
is not inferred. Such records need a reviewed reconciliation path. Migration
0011 adds no dispatches or opening balances and refuses rollback after processing
history exists. Normal reads omit private fingerprints/internal request keys;
DTOs serialize bigint centimes as decimal strings.

This module implements the persistence transitions. Payout gateway methods,
authenticated callback/polling normalization, durable pg-boss dispatch/recovery
and daily reconciliation are separate integration steps, still required before
real transfers can be enabled.
