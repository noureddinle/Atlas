# Confirmed settlements

Import from `@software/db`. Call
`recordConfirmedSettlement` in `withTransaction` and propagate all failures.
Only trusted payment provider-report/reconciliation workers may call it. The gateway
adapter verifies authenticity, the destination safeguarding account, payment provider
merchant account, and report totals; a browser redirect or uploaded arbitrary
report is not confirmation. No external calls or raw reports are stored here.

A batch contains 1-50 matched, whole, successfully captured payments for one
merchant, payment provider, mode, currency and wallet. Include the original payment ID,
payment provider transaction ID, full gross principal and nonnegative payment provider fee on each
line, plus provider batch reference, period, confirmed timestamp and exact gross,
fees and net header totals. Currency is MAD; every line must retain positive net.
Fees are borne by the merchant in this workflow. Other fee arrangements, partial
settlements, refunds/chargebacks, zero-net and unmatched adjustments need their
own accounting workflow. Never approximate or guess them into these inputs.

Each payment's settlement posts four entries atomically:

- Debit pending for full gross, credit available for net.
- Credit this payment provider's receivable for full gross, debit safeguarding for net.

The difference is the merchant-borne payment provider fee, reducing both the merchant
liability and actual payment provider assets. No platform fee revenue is recognized.
Capture and payment status/history remain unchanged. Frozen/closed wallets and
inactive payment providers can record actual confirmed settlements; their eligibility
state is preserved, so recording available funds does not unfreeze withdrawals.
Provision payment provider receivable/safeguarding accounts during trusted payment provider setup.
Missing/damaged balances or insufficient pending/receivable funds fail the entire
transaction for reconciliation, without resetting caches or forcing a balance.

Provider reference is unique per merchant/payments/mode. Financial fingerprints
cover periods, timestamp, totals and canonical sorted payment lines, excluding
actor, trace ID and confirmation source. Matching retries replay the recorded
batch, including after eligibility changes; changed facts conflict. A payment
cannot appear in another batch, even under another provider reference. Existing
legacy settlement lines also block automatic resettlement pending reconciliation.

Database guards require exact totals, four exact entries per payment, ownership,
provider and currency context, immutable headers/lines, one full settlement per
payment and no detached journal or standalone reversal. Corrections/returns need
a separately reviewed append-only accounting workflow; do not modify history.

Migration 0014 preserves old headers/lines without inventing mode, routing or
journal links. Mode-scoped repository reads exclude legacy rows with unknown mode.
It refuses rollback after confirmed metadata exists. Normal projections exclude
request fingerprints and raw report storage keys. Cursor pages are bounded and
tenant/mode scoped; serialize bigint amounts and line IDs as decimal strings.

This is persistence for already confirmed reports. Payment provider report retrieval,
unmatched-report staging, durable jobs, outbox/API integration and daily balance
reconciliation remain separate steps.
