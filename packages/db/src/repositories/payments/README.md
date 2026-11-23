# Payments repository

Import from `@atlas/db`. Run mutations in
`withTransaction` and propagate failures: payment, versioned event, journal and
audits must commit or roll back together. Authentication supplies the merchant;
services authorize actors and server-trusted prices. The chat has no access
to these commands. Gateways alone contact/verify the licensed payment provider.

## Create and claim

`createPayment` pins immutable amount/currency, wallet, payment provider account and
optional same-owner/currency payment link. It creates one stable order
reference and one initial event/audit without moving money. Same-key financial
intent replays the existing state, including after later eligibility changes;
changed intent conflicts. Actor and trace IDs are excluded from the fingerprint.
Claims return a stable provider retry key derived from the payment UUID,
`software:payment:<id>`.

Invoice collection pins the server-resolved `invoice_id` and checkout reference
in the request fingerprint. It requires a matching checkout/customer/wallet and
the invoice's remaining original capture balance. Existing invoice IDs are never
attached to a payment after creation. New admissions lock merchant, optional
subscription, invoice and payment in that order; only one unsettled payment may
collect an invoice. Pending claims recover their original provider instruction.
Authentic callbacks record invoice receipts and subscription activation in the
same transaction as capture and checkout completion. Migration 0039 also guards
direct SQL admissions and invoice voiding during an unsettled payment.

`claimPaymentForProcessing` rechecks wallet/payments/verification, payment link and
single-transaction eligibility. Provision a scoped payment provider receivable through
`@atlas/db` before claiming submissions.
Claim admission includes current pending+available+reserved wallet liabilities,
all unresolved pending payment admissions and the new principal. Monthly capacity
includes gross confirmed incoming amounts plus unresolved admissions. Claims are
serialized per wallet; concurrent requests cannot consume the same capacity.
Creation consumes no incoming capacity; a pending payment retains its admission
until an authenticated definitive result. A timeout releases nothing.

The gross incoming policy uses the UTC calendar month when confirmation is
recorded (`confirmed_at`, server time), not provider timestamps. It counts gross
captures without decrementing future refunds. These are application accounting
rules; align the configuration/policy with the payment provider before production use.

Only one concurrent claim returns `claimed: true`. Pending retries preserve the
order reference, database pending timestamp and provider idempotency key. Commit
before gateway I/O. The gateway must implement documented idempotency/reference
lookup; after an unknown response/crash, recover the same instruction rather
than blindly submitting another charge or inventing a failed result.

## Confirm authenticated payment provider outcomes

Only trusted adapters/workers may provide normalized outcomes. The adapter must
verify authenticity and bind recipient/merchant, order, amount and currency to
the stored gateway instruction. Browser redirects and model output prove nothing.
The current gateway callback interface still needs amount/currency/source and
recovery integration; these repository commands do not add that integration.
Never pass raw callback bodies, authorization codes or provider error messages.

`confirmPaymentSucceeded` checks scoped payment ID, payment provider, original order,
transaction reference, exact principal/currency and valid success timestamp. In
the same transaction it debits that payment provider's receivable, credits the wallet's
pending liability, records immutable capture linkage, advances status/version,
and appends the outcome event/audit. It does not credit available funds, move
safeguarding assets, or recognize fees; confirmed settlement handles those later.

Confirmed receipts remain recordable after a freeze, deactivation or tier/limit
change. If actual balances/monthly gross volume exceed current configuration,
or relevant wallet cache/configuration is inconsistent, the receipt remains in
pending and an active wallet freezes with `payment_limit_review` plus one audit.
Existing frozen/closed states are preserved. Review happens before returning
from the command and is also enforced by deferred SQL validation. A missing or
invalid pending/receivable cache still fails posting for reconciliation; never
reset a cache with history or discard real funds to force a limit check to pass.

`confirmPaymentFailed`/`confirmPaymentCanceled` accept only definitive normalized
codes and produce no financial posting. They release incoming admission capacity
by moving the payment out of pending. The payment provider must guarantee the payment
will not subsequently capture; timeout/unknown and unsigned customer redirects
are not definitive outcomes. Failed outcomes may have no provider transaction ID.

Matching terminal retries return the recorded result without another credit,
event or audit; another authenticated source may replay the same facts. Changed
amount/order/reference/currency, timestamp, failure code or contradictory outcome
conflicts. Transfer IDs are unique per payment provider among managed payments.

## Database invariants and history

Intent/routing, terminal outcomes and confirmation/capture links are immutable.
Versioned event history is append-only and must exactly match the payment state.
Deferred SQL requires exactly two capture entries for the full principal and the
correct wallet/payment provider. Detached/duplicate captures and standalone capture
reversals cannot commit; refunds/returns need their own reviewed workflow.
Legacy rows/accounts remain readable without fabricated routing or journal links.
New postings cannot use pooled legacy receivable/safeguarding accounts. Migration
0013 refuses rollback after new outcome or scoped receivable metadata exists.

Queries require the merchant; order lookup also requires the payment provider. Cursor
pages are bounded/scoped. Projections omit private hashes/keys, raw event JSON,
customer contact fields, authorization codes and provider messages. DTOs encode
bigint centimes and IDs as decimal strings.

Settlement, refunds/returns, durable callback/outbox handling, gateway recovery
and API routes remain separate integration steps.
