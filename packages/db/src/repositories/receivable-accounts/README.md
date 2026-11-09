# Payment provider receivable accounts

Internal platform setup and reconciliation reads. Import from
`@software/db`.

`provisionPaymentProviderReceivableAccount(trx, {payment_provider_id, mode, currency, actor})`
creates one debit-normal, non-overdraft receivable and zero balance cache for
that exact scope. It creates no funds or financial journal. New setup requires
an active payment provider; existing accounts remain readable/reusable after deactivation.
Call in `withTransaction`; repeated/concurrent setup preserves identity and money.

Provision these accounts during trusted payment provider setup, before claiming incoming
payments for gateway submission. `findPaymentProviderReceivableAccount` and
`findPaymentProviderReceivableBalance` are internal scoped reads. Missing caches with
existing history fail for reconciliation instead of silently becoming zero.

Capture debits this receivable and credits the seller's pending liability.
Settlement will credit the receivable, debit this payment provider's safeguarding asset,
and move pending to available; that settlement workflow is not part of this step.
New journal entries cannot use old pooled `platform:acquirer_receivable:*`
accounts. Historical rows are not assigned to a payment provider or moved automatically.
