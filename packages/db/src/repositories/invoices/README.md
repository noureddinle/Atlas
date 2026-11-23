# Invoices

General invoices support manual lines and stored-price snapshots. Subscriptions
are an optional origin, handled by `createSubscriptionInvoice`. Every public
lookup and mutation is scoped by merchant.

- `commands.ts`: create drafts, update draft fields, and replace metadata.
- `items.ts`: resolve immutable price amounts, replace draft lines, and reconcile
  the subtotal. Arrays contain at most 200 items; positions follow array order.
- `taxes.ts`: resolve tax defaults and scoped active rates, allocate discounts,
  and calculate line taxes with exact integer arithmetic.
- `tax-snapshots.ts`: persist calculated discounts and tax snapshots, preserving
  line IDs when recalculating a draft.
- `documents.ts`: issue, void, and mark invoices uncollectible. The database
  freezes issued contents and marks zero-total invoices paid automatically.
- `payments.ts`: record authenticated managed captures and replay existing
  receipts, including after later refunds. Capture amounts come from payments.
- `subscriptions.ts`: create a draft for an expected subscription period with
  its original price and quantity, plus optional additional lines.
- `queries.ts`: public/private reads, cursor pages, line and receipt reads,
  subscription-period lookups, and balances including overpayments.

The caller owns each transaction and must roll back any thrown error. Deferred
database checks validate complete totals at commit. Writes use the lock order
merchant, optional subscription, invoice, then payment. Before confirming an
invoice-bound payment in the same transaction, lock the merchant and invoice
before entering the payment confirmation flow, then record its receipt.

`id` is allocated by the caller before encrypting the issuer/recipient snapshot.
Plaintext validation and encryption belong to the API. Default reads and write
results omit the encrypted snapshot; private reads and locking reads expose it.
Encryption binds the snapshot to its merchant and invoice UUID.

## VAT calculation

Omitting both calculation mode and selectors preserves manual invoice taxation.
An explicit rate selector (including `null`) or `tax_calculation: "rates"` enables
calculated taxation. On activation, an omitted document default resolves the
merchant's default once. Later draft updates retain the stored
selection; changing merchant settings does not rewrite existing invoices.
An omitted line selector inherits the invoice default. An explicit `null` opts
that line out, while a zero-percent rate still produces a tax snapshot.

Calculated drafts require a configured merchant VAT status. Only registered
merchants can select rates. Exempt and out-of-scope merchants use no selected
rates and no tax snapshots; the API freezes their exemption reason and reference
in the encrypted issuer profile at issuance. Unknown status blocks calculation.
Manual tax amounts cannot be supplied when calculation is enabled, and calculated
invoices cannot return to manual taxation.

Discounts are allocated proportionally using bigint division. Remaining centimes
go to the largest fractional remainders, with ties resolved by line order. Each
discounted line uses half-up tax rounding. Inclusive tax is extracted from quoted
amounts and subtracted when computing the final payable total. Totals and snapshot
amounts are checked again by deferred PostgreSQL constraints at transaction end.

Issuance refreshes draft tax snapshots using active scoped rates under shared
locks, then freezes the document. Rate locks follow UUID order after the merchant
and invoice locks. The application must validate and encrypt the issuer's current
merchant fiscal profile before issuing and pass it as `issuer_tax_profile` to
`finalizeInvoice`; the repository checks it against the locked merchant. This is
an internal assertion from the encryption owner, never a client-supplied claim.
API issuance and subscription-worker recovery both perform this step.
Mutation response adapters also keep pre-VAT idempotency records replayable by
adding the legacy manual defaults to responses that contain no tax fields. They
do not reinterpret old amounts or rewrite stored responses from current settings.

`listInvoiceItems` reads line amounts and tax snapshots in one SQL statement and
returns a nullable `tax` for each line. Issued snapshots are never hydrated from
current catalogue labels or merchant settings. Payment receipts, metadata changes,
and idempotent replays preserve the issued document.

Draft creation reports duplicate IDs/numbers/periods as conflicts. Public API
request idempotency belongs to its existing transaction wrapper. Renewal callers
can use `findSubscriptionInvoice` to recover an existing non-void cycle invoice.

Original capture receipts are append-only. Refunds and credit notes require
their own flows and do not rewrite the invoice's original captured balance.
Invoice-backed checkout collection uses the existing payment submission and
callback workers. It resolves the original capture balance under invoice locks,
pins the invoice/customer context, and collects the frozen payable amount without
recalculating VAT. Admission and void guards are added by migration 0039.
Pending/unknown provider outcomes block a competing payment and invoice voiding;
failed/canceled attempts can be replaced. Authentic captures record receipts and
activate subscriptions transactionally through the existing callback pipeline.
Refund/credit-note collection policies remain separate flows.
