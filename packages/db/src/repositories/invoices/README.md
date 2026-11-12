# Invoices

General invoices support manual lines and stored-price snapshots. Subscriptions
are an optional origin, handled by `createSubscriptionInvoice`. Every public
lookup and mutation is scoped by merchant and test/live mode.

- `commands.ts`: create drafts, update draft fields, and replace metadata.
- `items.ts`: resolve immutable price amounts, replace draft lines, and reconcile
  the subtotal. Arrays contain at most 200 items; positions follow array order.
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

Draft creation reports duplicate IDs/numbers/periods as conflicts. Public API
request idempotency belongs to its existing transaction wrapper. Renewal callers
can use `findSubscriptionInvoice` to recover an existing non-void cycle invoice.

Original capture receipts are append-only. Refunds and credit notes require
their own flows and do not rewrite the invoice's original captured balance.
Payment dispatch, capture integration, events, and collection workers are
separate application work.
