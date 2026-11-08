# Partner receivable accounts

Internal platform setup and reconciliation reads. Import from
`@software/db/repositories/receivable-accounts`.

`provisionPartnerReceivableAccount(trx, {acquirer_id, mode, currency, actor})`
creates one debit-normal, non-overdraft receivable and zero balance cache for
that exact scope. It creates no funds or financial journal. New setup requires
an active partner; existing accounts remain readable/reusable after deactivation.
Call in `withTransaction`; repeated/concurrent setup preserves identity and money.

Provision these accounts during trusted partner setup, before claiming incoming
payments for gateway submission. `findPartnerReceivableAccount` and
`findPartnerReceivableBalance` are internal scoped reads. Missing caches with
existing history fail for reconciliation instead of silently becoming zero.

Capture debits this receivable and credits the seller's pending liability.
Settlement will credit the receivable, debit this partner's safeguarding asset,
and move pending to available; that settlement workflow is not part of this step.
New journal entries cannot use old pooled `platform:acquirer_receivable:*`
accounts. Historical rows are not assigned to a partner or moved automatically.
