# Checkout

Import from `@software/db`.

This repository owns checkout sessions and approved return origins. Session
operations live at the repository root; `origins/` contains origin queries, writes,
and validation. The root barrel exports both resources, whose database tables
remain separate. Origin changes retain merchant/mode scoping, merchant eligibility
checks, audit records, and caller-owned transactions.

## Create

`createCheckoutSession` takes a server-trusted payable amount (computed from the
service's own catalogue, never the browser), optional line items, an optional
payment link of the same merchant, mode and currency, HTTP(S) success/cancel URLs, branding
(`color`, `logo_url` only), up to 20 metadata string pairs, optional customer
prefill and a lifetime of 5 minutes to 24 hours. Up to 100 line items are supported.

Manual checkout preserves the legacy line-total check. Calculated checkout
requires lines, validates active scoped rates and the merchant VAT profile, and
checks the supplied amount against the calculated payable total. Omitted line
rates inherit the resolved default; null opts out. Half-up tax is calculated per
line using bigint centimes, including a snapshot for a selected zero rate.

`calculateCheckoutQuote` calculates a server-side payable total inside the same
transaction, for example when opening a link whose amount is the quoted base
price. Fixed link amounts match the quote subtotal; exclusive tax increases the
payable total. The link's stored tax configuration controls its new quotes.

Migration 0038 seals quote totals, lines and tax snapshots when their creation
transaction commits. Reads and payments use those snapshots after rate archival
or fiscal-profile changes. Payment collection binds to the checkout ID and saved
payable total. Invoice collection uses the invoice's frozen payable amount and
does not calculate VAT again.

`CreateCheckoutSessionInput` also accepts an invoice-backed branch with
`invoice_id`, wallet/token and normal routing options. Financial fields and the
customer are resolved from the locked invoice; callers cannot override them.
Creation locks merchant, optional subscription and invoice before the checkout.
Payments persist the same invoice origin and validate the pinned customer,
wallet, currency, amount and current remaining balance before submission.
Multiple uncharged quotes may exist, but only one unsettled payment may collect
the invoice. Invoice/checkout/payment origins remain immutable.

The public URL token is never stored: pass its SHA-256 digest as
`public_token_hash` (packages/crypto `createSecretToken`) and look the session
up with `findPublicCheckoutSessionByTokenHash`, which omits metadata and
internal IDs. Creation is audited.

## Lifecycle

`open` → `redirected` → `complete`, or `expired` / `canceled`.

- `attachCheckoutPayment` when the customer clicks "Pay", after `createPayment`
  for the same merchant, mode, amount, currency and link. The payment must be
  `created` or `pending` and not attached to any other session: one payment
  completes at most one session (unique index from migration 0017). A new
  payment may replace the previous one only after it definitively failed or
  was canceled. Replays with the same payment are no-ops.
- `completeCheckoutSession` after an authenticated payment success. An expired
  session still completes when its own payment succeeded: the money is real.
  Append `checkout.completed` only when `changed` is true.
- `cancelCheckoutSession` (merchant, audited) and the scheduler's
  `expireCheckoutSessions` both refuse sessions whose payment may still
  succeed, so a customer is never charged for a session the merchant believes
  ended. Expiry returns the expired sessions for `checkout.expired`
  events.

Lock order: every command locks merchant → session → payment, the same
merchant-first order as payment confirmation (`lockPaymentById`). Workers that
complete sessions after a payment outcome must use the payments repository's
locking, never lock a payment row directly first, or they can deadlock with a
concurrent cancel.

The public view returns customer contact prefill only while the session is
still payable (open/redirected and unexpired), and nothing at all once the
merchant may no longer operate in that mode.

Queries require merchant/mode except the public token lookup. Lists omit
customer contact fields; `findCheckoutSessionById` includes them with the line
items.
