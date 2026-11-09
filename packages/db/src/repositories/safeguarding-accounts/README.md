# Payment provider safeguarding accounts

Internal platform setup and reconciliation reads. Import from
`@software/db`.

Call `provisionPaymentProviderSafeguardAccount(trx, {payment_provider_id, mode, currency, actor})`
in `withTransaction`. It creates one debit-normal, non-overdraft account and a
zero cache for that exact payment provider/environment/currency. It does not create a
financial journal, acquire funds, contact a gateway or dispatch a transfer.
Provisioning retries preserve account IDs and balances. New provisioning requires
an active payment provider; existing accounts remain accessible after deactivation.

`findPaymentProviderSafeguardAccount` and `findPaymentProviderSafeguardBalance` require the complete
scope. They are platform/worker operations, not merchant-wide totals exposed to
an assistant. Balance reads fail on missing caches rather than reporting zero.

Migration 0010 leaves all historical accounts and entries unchanged. New entries
cannot use the old `platform:partner_safeguard:*` accounts. The existing
`findPlatformLedgerAccount` remains available for historical reads and other
platform account types; use the new scoped lookup for safeguarding postings.
Existing pooled balances are not copied, split or guessed. Reconciliation and a
separately reviewed append-only reclassification are required before assigning
historical funds to individual payment providers. Reversals that touch historical pooled
assets also need that reconciliation path; this generic posting API rejects them.

Each new journal involving safeguarding assets must use exactly one payment provider.
Its wallets, payments, payouts and refund payments must match that payment provider.
Database checks enforce this regardless of entry order or repository bypass.
Ledger accounts and wallet payment provider identities cannot be reassigned. Confirmed
journal events and exact reversals remain recordable for inactive payment providers.
New wallet funding/settlement handlers must select these scoped accounts from
stored routing; never accept a payment provider/account ID chosen by a model.

Provisioning adds no ledger entries or opening balances. A new account at zero
is not evidence that payment provider funds exist. Settlement and confirmed payout
completion must post their actual events before reconciliation can report them.
This step does not implement payment provider transfer dispatch or daily reconciliation.
