# @atlas/db

SQL migrations, generated Kysely types and transaction-aware repositories. Application consumers import from the package root:

```ts
import {
  createDatabase,
  findPaymentProviderById,
  lockActiveProviderAccount,
  withTransaction,
} from "@atlas/db";
```

## Payment provider naming

The external institution is a **payment provider**. A merchant's connection to it is a **provider account**, scoped by merchant, payment provider and mode. Current identifiers include:

| Concept                          | Identifier                       |
| -------------------------------- | -------------------------------- |
| Institution table                | `payment_providers`              |
| Merchant association table       | `provider_accounts`              |
| Provider scope                   | `payment_provider_id`            |
| Pinned merchant association      | `provider_account_id`            |
| Payout transfer reference        | `provider_transfer_reference`    |
| Captured payment reference       | `provider_transaction_reference` |
| Reconciliation statement balance | `provider_reported_minor`        |

Migration `0022_payment_provider_naming` introduced the payment-provider terminology.
Migration `0040_provider_accounts_naming` shortens the account table to `provider_accounts`
and its references to `provider_account_id`, retaining `payment_providers` and
`payment_provider_id`. It refreshes affected guard functions and renames constraints
and indexes in place. Existing rows, IDs, encrypted credentials and fingerprints
remain unchanged. Previously applied migrations retain their original contents.

This is a coordinated schema and code upgrade: stop API/worker processes using the old names, then run from the repository root:

```bash
pnpm --filter @atlas/db build
pnpm --filter @atlas/db db:migrate
pnpm --filter @atlas/db db:codegen
pnpm build
```

Restart the updated applications after the migration succeeds. Consumers of verification contracts must use `paymentProviderCode`; the hosted identity-verification method is now `provider_kyc`.

## Verification provider environments

Hosted KYB/KYC workflow setup, endpoints and current provider acceptance gaps are
documented in [docs/kyb-decisions.md](../../docs/kyb-decisions.md).

Hosted KYB/KYC cases and KYB decision history record `provider_environment`
(`sandbox` or `production`). This is server-configured evidence provenance,
independent of the payment API's `test`/`live` mode. Merchant KYB is one business
approval; sandbox evidence must never establish production approval.

Migration `0046_verification_provider_environment` converts the earlier case and
decision `mode` columns: `test` becomes `sandbox`, and `live` becomes `production`.
It preserves case IDs, encrypted links, decision history and existing policy
snapshots and hashes. Historical snapshots retain their original `mode` key;
new policies use `providerEnvironment`, and the current contract rejects payment
mode fields. The database policy constraint understands both snapshot formats.

The worker requires an explicit `KYB_POLICY_JSON` policy for production business
evaluation and validates its environment against the evidence. KYC does not load
a KYB policy. Payment-provider verifications, wallets and payment
resources retain their existing payment-mode isolation.

## Persisted compatibility

Some encoded identifiers deliberately keep their historical bytes:

- Ledger account codes and journal records remain unchanged.
- Version 1 reconciliation/settlement fingerprints retain their original serialized field names and order.
- Worker actor identities retain the values used in existing journal fingerprints. The worker also drains the historical callback queue name.
- `paymentProviderCredentialsContext` retains the authenticated context of previously encrypted credentials.
- Historical outcome source tags and audit records remain readable. New operations use the current source names.

The historical `0022` rollback restores its old schema and trigger functions and
refuses once new immutable callback/report source tags have been recorded. The
`0040` account rename is forward-only, following the recent naming migrations.
Historical audit rows are preserved and exposed using the current names on read.
