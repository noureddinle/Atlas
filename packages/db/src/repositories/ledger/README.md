# Merchant ledger repository

Use `postLedgerTransaction(trx, input)` and `reverseLedgerTransaction(trx, input)`
inside the existing `withTransaction` helper. Propagate failures so the caller's
entire transaction rolls back. A returned posting is durable only after commit;
PostgreSQL's deferred balance and reversal checks execute at that boundary.

The repository records accounting events. Business services authenticate the
source event, derive merchant/mode and account IDs from trusted state, enforce
permissions and wallet limits, and arrange payment provider operations through gateways.
Do not expose these functions as model tools or accept arbitrary browser entry
batches. Recording a journal does not itself move funds at the payment provider.

Each posting accepts 2-200 positive bigint entries, balanced separately per
currency. Header business references and account ownership/mode/currency must
match. Payment, refund and payout event types require their corresponding source
reference. Cashflow-specific wallet status and tier policies belong in the business
service so confirmed external facts are not silently omitted from accounting.

The caller supplies a raw idempotency key; storage namespaces it by merchant and
mode. The fingerprint includes the actor, technical reason, references and sorted
entry multiset. Entry order and request IDs do not change it. A different actor,
reason, amount or reference under the same key conflicts. Request IDs are trace
metadata only. Exact retries reuse the original journal and create no new audit.

Reversals exactly flip the original entries and use the normal posting path.
Insufficient protected balances reject the correction. A different key cannot
create a second direct reversal; the original reversal key replays its result.
Original entries and headers are never edited.

Lock ordering starts with the merchant, then business references, wallets, ledger
accounts and cached balances. Account locks are ordered by ID within a posting.
Services must use the same parent-first order. Prefer one complete journal batch
per business event; for transactions combining multiple independent postings,
plan locks consistently and retry the whole transaction on PostgreSQL deadlock
or serialization failure rather than retrying only its final statement.

Only empty accounts can receive a missing zero cache. Missing cache rows with
existing journal history fail for reconciliation; existing balances are never
reset. No public API updates balances directly. Account increases are inserted
before decreases to avoid a false transient overdraft for a valid atomic batch.

Queries require merchant and mode. Ordinary transaction projections exclude
stored fingerprints, posting transaction IDs and internal idempotency keys.
Legacy journal rows without ownership metadata are not inferred into a tenant.
Amounts and entry IDs are bigint; serialize them as decimal strings in HTTP DTOs.
