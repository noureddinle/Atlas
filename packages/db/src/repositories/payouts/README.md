# Payout requests and reservations

Call `requestPayout(trx, input)` or `cancelPayoutRequest(trx, input)` inside
`withTransaction`. Propagate failures; the payout, journal and audits must commit
or roll back together. Migration 0009 adds deferred database consistency checks.

The business service derives merchant/mode from authentication, authorizes the
actor, computes a trusted fee quote and obtains user confirmation before calling
the repository. Never expose arbitrary payout commands to the assistant.

`amount_minor` is the amount intended for the bank. `fee_minor` is additional.
The requested hold is their sum: debit merchant available, credit merchant
reserved. No fee revenue or safeguarding-asset movement is posted at this stage.

New requests require an active wallet, an active matching merchant/partner
account, sufficient current partner verification and an eligible bank account.
The total must fit BIGINT and the configured wallet single-transaction limit.
Routing and verification IDs are snapshotted and protected by composite foreign
keys. Request fingerprints cover the financial intent and exclude trace/actor
metadata. Exact retries return the original request's current state without
another hold or audit, including after cancellation or later eligibility changes.

Cancellation is allowed only while the request is unsent (`requested`). It
exactly reverses the original hold, restores available funds, and retains all
history. It remains available when the bank/partner is disabled or the wallet
is frozen. A processing transfer cannot be canceled through this method.

This module does not dispatch transfers or mark them paid. Before adding those
services, introduce partner-scoped safeguarding ledger accounts: the original
seeded safeguarding accounts aggregate all partners and must not be treated as
an individual partner's balance. Future dispatch must claim/commit processing
before network I/O and use a stable provider idempotency key. Confirm paid or
failed only through authenticated partner results; unknown transport outcomes
keep funds reserved for reconciliation rather than releasing them on a timeout.

Historical payouts without reservation metadata remain readable. Do not infer
their holds, partner or bank verification. They require a separate reviewed
reconciliation path, not automatic adoption into this workflow.

Normal projections exclude request fingerprints/internal idempotency keys and
contain no RIB or gateway credentials. JSON DTOs serialize bigint values as
decimal strings. New submission, completion and return handlers must preserve
the database's immutable intent and journal linkage checks.
