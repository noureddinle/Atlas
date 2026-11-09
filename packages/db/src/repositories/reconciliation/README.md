# Payment provider reconciliation snapshots

Internal platform worker operations from `@software/db`.
Never expose payment provider-wide totals or these commands to a merchant assistant.

Fetch and authenticate the payment provider's normalized safeguarding statement through
`packages/gateways` first. Bind its payment provider, currency, environment, reference and
exact balance/cutoff before calling `recordReconciliationRun` in a fresh, short
READ COMMITTED transaction dedicated to reconciliation. No network calls, other
business mutations or long-running work belong in that transaction. Configure
appropriate statement/lock timeouts and retry lock/deadlock failures in the worker.

The command briefly blocks journal writers, drains in-flight postings, and reads
journal history, account definitions and current caches in one SQL snapshot. The single MVCC query keeps those committed reads consistent without
locking account/wallet/cache tables that posting preflight may already use. Journal `posted_at`
now uses database clock time after acquiring the INSERT lock; statements queued
behind the barrier cannot later appear with a pre-cutoff statement timestamp.
Keep the transaction short: the shared locks last until its commit/rollback.
This is a correctness-first daily snapshot; large installations will need a
checkpoint/materialized accounting design before increasing reconciliation load.

The ledger balance at `statement_as_of` uses database booking timestamps, not
provider success/effective dates. A late provider event booked after that cutoff
is excluded, even if its provider date is earlier. Such timing differences need
investigation; this snapshot never backdates or invents entries to make a match.
`run_date` is the statement cutoff's UTC date, returned as a `YYYY-MM-DD` calendar label rather than a process-local Date. A future cutoff is rejected.

The result keeps distinct findings:

- `status` / `difference_minor`: payment provider statement balance versus the scoped
  safeguarding journal balance only, retained for compatibility.
- `overall_status`: `integrity_error` for missing/damaged caches, invalid/missing
  account definitions or unallocated legacy funds; otherwise `mismatch` for a
  statement difference or liabilities exceeding safeguarding plus receivables;
  otherwise `ok`.
- Receivables back captured pending liabilities. Safeguarding need not equal all
  merchant liabilities before settlement. Surplus assets can include retained
  platform fees; they are not automatically treated as a shortfall.

Balances are derived from entries, never trusted from caches. Cache checks compare
current caches to all committed journal history, separately from the historical
statement-cutoff comparison. Legacy pooled assets and liabilities with unknown
payment providers are not attributed by guesswork; a nonzero unallocated balance blocks
an overall `ok` for affected mode/currency runs until separately reconciled.
Missing configured payment provider accounts are an integrity finding even at zero balance.
Totals remain bigint minor units; out-of-range/negative protected journal totals
fail rather than truncating. Projection excludes hashes/run keys/raw report JSON.

Run keys are payment provider/mode/currency scoped. Same key plus identical statement facts
replays the original snapshot and audit once. Changed statement facts conflict.
A new run key records a new immutable run, including reruns/revisions on the same
UTC day. Do not overwrite old findings. Historical runs retain unknown currency
and are excluded from the new currency-scoped queries; migration rollback refuses
to discard newly recorded snapshots.

The command records findings and an audit only. It never fixes balances, freezes
wallets, issues refunds, contacts a payment provider or moves money. `ok` is this balance
comparison's result, not proof that every payment provider transaction was matched. Report
retrieval, transaction-level matching, scheduling, durable recovery, alerts and
human review/remediation still require separate integrations.
