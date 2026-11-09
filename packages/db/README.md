# @software/db

SQL migrations, generated Kysely types and transaction-aware repositories. Application consumers import from the package root:

```ts
import {
  createDatabase,
  findPaymentProviderById,
  lockActiveMerchantPaymentProviderAccount,
  withTransaction,
} from "@software/db";
```

## Payment provider naming

The external institution is a **payment provider**. Its merchant association is a **merchant payment provider account**. Current identifiers include:

| Concept | Identifier |
| --- | --- |
| Institution table | `payment_providers` |
| Merchant association table | `merchant_payment_provider_accounts` |
| Provider scope | `payment_provider_id` |
| Pinned merchant association | `merchant_payment_provider_account_id` |
| Payout transfer reference | `provider_transfer_reference` |
| Captured payment reference | `provider_transaction_reference` |
| Reconciliation statement balance | `provider_reported_minor` |

Migration `0022_payment_provider_naming` renames the existing objects and refreshes affected trigger functions in place. It does not update or delete financial rows. Migrations `0001`–`0021` retain their original names and contents.

This is a coordinated schema and code upgrade: stop API/worker processes using the old names, then run from the repository root:

```bash
pnpm --filter @software/db build
pnpm --filter @software/db db:migrate
pnpm --filter @software/db db:codegen
pnpm build
```

Restart the updated applications after the migration succeeds. Consumers of verification contracts must use `paymentProviderCode`; the hosted identity-verification method is now `provider_kyc`.

## Persisted compatibility

Some encoded identifiers deliberately keep their historical bytes:

- Ledger account codes and journal records remain unchanged.
- Version 1 reconciliation/settlement fingerprints retain their original serialized field names and order.
- Worker actor identities retain the values used in existing journal fingerprints. The worker also drains the historical callback queue name.
- `paymentProviderCredentialsContext` retains the authenticated context of previously encrypted credentials.
- Historical outcome source tags and audit records remain readable. New operations use the current source names.

The rollback restores the old schema and trigger functions. It refuses once new immutable callback/report source tags have been recorded; those records must not be rewritten to make old code run.
