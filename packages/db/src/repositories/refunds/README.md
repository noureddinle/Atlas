# Refund requests and outcomes

Import commands and types from `@software/db`. Run mutations inside
`withTransaction`, authorize the actor in the business service, and propagate
failures so journals, refund state, payment state, history and audits roll back
together. Refund mutations use the normal API confirmation flow; assistant tools
remain read-only. Provider adapters authenticate and normalize their results.

## Requests and cancellation

`requestRefund` supports managed, fully settled captured MAD payments, including
payments already partially refunded. Amounts are BIGINT centimes. Routing comes
from the original payment and remains pinned to its merchant, mode, wallet,
provider and merchant provider account. The caller supplies a technical reason:
`requested_by_customer`, `duplicate` or `fraudulent`.

The request moves the exact principal from merchant available to reserved.
Requested, processing, pending and successful refunds all consume the original
payment's refund budget. Failed and canceled refunds release that budget.
Merchant/payment locks serialize mutations and deferred SQL checks validate the
completed accounting state. Historical refunds with unknown accounting metadata
require separate reconciliation.

Sufficient available funds are required. Original settlement fees remain
unchanged, so refunding the full gross payment can require additional available
funds from other payments. There is no automatic fee rebate.

Idempotency keys are merchant/mode scoped. Fingerprints retain their existing
format and cover payment, amount, currency and normalized reason. Matching
retries return the current stored refund without another reservation or audit,
including after the payment becomes fully refunded. A changed request under the
same key conflicts. Never reuse a canceled request's key for a new refund.
Authorization precedes idempotent replay in the API.

`cancelRefundRequest` cancels an unsent `requested` refund by exactly reversing
its original hold. Cancellation remains possible after wallet/provider
deactivation. A queued job observes the terminal cancellation before dispatch.

## Submission and recovery

`claimRefundForProcessing` changes `requested` to `processing`, records an audit,
and returns `claimed: true`, the original provider payment reference, normalized
reason and stable `software:refund:<mode>:<id>` key. Commit this transaction before
provider I/O. Wallet, provider account and safeguarding readiness are checked for
the first submission.

Processing/pending retries return `claimed: false` with the same routing and key.
Use provider lookup or safe recovery of that same instruction. Recovery remains
available after eligibility changes. A timeout, unknown result, aborted job or
exhausted retry budget retains the reservation for recovery or review.

`recordRefundSubmission` binds an accepted reference to the original refund and
payment, then records `pending`. The database owns processing/submission
timestamps. A matching acknowledgement after a terminal result replays without
overwriting that result.

## Confirmed outcomes

`confirmRefundSucceeded` requires a provider refund reference and execution
timestamp. It debits merchant reserved and credits the original provider's
safeguarding asset for the exact principal. It updates the payment's cumulative
refunded total/status and appends a versioned `source: "refund"` payment event
with `data: { refund_id }`. Each successful refund advances the payment version,
including partial-to-partial changes. Original capture and settlement journals
and the original payment receipt remain intact.

`confirmRefundFailed` accepts only definitive normalized rejection codes:
`provider_rejected`, `payment_not_refundable`, `refund_window_expired`, or
`compliance_rejected`. It exactly reverses the original reservation. The provider
reference may be null if rejection preceded acceptance; the database records
`failed_at`. A known reference and a terminal outcome remain immutable.

Matching outcomes replay without another posting, payment increment, history
event or audit. Conflicting bindings, references, timestamps or terminal results
raise `RefundOutcomeConflictError`. Confirmed results can be recorded for frozen
wallets and inactive providers. Callers must retain failures for recovery or
review rather than convert an accounting error into a provider rejection.

## API and worker responsibilities

The API writes the request reservation, requested snapshot, processing job and
publication wakeup in one transaction. Cancellation and its snapshot/publication
wakeup also commit together. The worker submits outside database transactions,
then records the normalized result and public refund/payment snapshots in one
transaction. Replayed commands produce no additional events.

Public refund event types remain requested, pending, succeeded, failed and
canceled. Processing is an internal claim and audit. The worker is enabled only
with real `submitRefund` and `recoverRefund` adapters through
`configureProcessing`. Pending acknowledgements schedule another lookup after
30 seconds; uncertain recovery uses bounded queue retries and dead-letter review.

Migration `0028_refund_lifecycle` supplies the transition and accounting guards.
Pre-settlement refunds, fee rebates and returns of already executed refunds need
their own accounting workflows.
