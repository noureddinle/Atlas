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

The external institution is a **payment provider**. A merchant's connection to it is a **provider account**, scoped by merchant and payment provider. Current identifiers include:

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
(`sandbox` or `production`). This is server-configured evidence provenance;
merchant financial data has no test/live partition. Merchant KYB is one business
approval; sandbox evidence must never establish production approval.

Migration `0046_verification_provider_environment` converts the earlier case and
decision `mode` columns: `test` becomes `sandbox`, and `live` becomes `production`.
Current policies use `providerEnvironment`; both the contract and database reject
payment-mode fields in policy snapshots.

The worker requires an explicit `KYB_POLICY_JSON` policy for production business
evaluation and validates its environment against the evidence. KYC does not load
a KYB policy. Payment-provider verifications, wallets and payment
resources belong to the merchant's single financial dataset and require an
approved merchant.

## Single merchant dataset

Each merchant has one financial dataset. Migration `0054_remove_env_mode`
removes the development test/live partition, its columns and enum, and rebuilds
merchant, wallet, provider and currency constraints without that dimension.
Wallets are unique per `(merchant_id, currency)`. Checkout origins require HTTPS.

This project is in development. Rebuild development databases when adopting this
schema; there are no old-data conversions or compatibility readers. After rebuilding,
run `pnpm db:migrate`, `pnpm db:codegen` and `pnpm build`.

Merchant URLs use `/v1/merchants/:merchantId/<resource>`. API keys use
`sk_<32 base62 characters>`. Financial operations require an approved merchant,
including during local development.

Worker jobs and webhook events each have one supported payload shape. Notifications
use `resource_changes` and contain identifiers only; verification cases add
`providerEnvironment`. API and workers must use the same contracts.

Field encryption binds ciphertext to the merchant and resource UUID. Provider retry
keys are derived from immutable resource UUIDs. HTTP and business idempotency use
one request fingerprint and one key namespace, so matching retries replay the
existing result and changed requests conflict.

Platform ledger accounts are resolved by `(type, currency)`. Payment-provider
safeguard and receivable accounts are resolved by `(payment_provider_id, currency,
type)` and use `partner:<payment_provider_id>:<safeguard|receivable>:<currency>` codes.
