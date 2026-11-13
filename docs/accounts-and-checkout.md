# Accounts and checkout ownership

Checkout sessions and approved redirect origins share one feature:

- API: `apps/api/src/modules/checkout/`, with one route plugin, handler factory,
  and service factory. `origins.ts` contains the internal origin operations.
- Contracts: `packages/contract/src/checkout/`, with `createOrigin`, `listOrigins`,
  `getOrigin`, and `updateOrigin` on `checkoutContract` alongside session operations.
- Database repositories: `packages/db/src/repositories/checkout/`, with origin
  implementation files under `origins/` and one public repository barrel.
- Web: `apps/web/src/api/checkout.ts` and `apps/web/src/hooks/checkout/`.

The ten checkout HTTP operations retain their existing paths. Origin administration still requires
an owner/admin session; consolidating ownership grants no additional API-key or
developer permissions. Sessions and origins retain their distinct database tables.

## Accounts rename

`accounts` means merchant bank payout destinations. Ledger, safeguarding,
receivable, and payment-provider accounts retain their separate domain names.
The new names apply to contracts, SQL tables, repositories, API services, gateway
interfaces, workers, assistant tools, and web API functions/hooks.

| Previous                                            | Current                                    |
| --------------------------------------------------- | ------------------------------------------ |
| `bank_accounts`                                     | `accounts`                                 |
| `bank_account_verifications`                        | `account_verifications`                    |
| `bank_account_id` / `bankAccountId`                 | `account_id` / `accountId`                 |
| payout `bank_verification_id`                       | `account_verification_id`                  |
| `BankAccountSchema` / `bankAccountsContract`        | `AccountSchema` / `accountsContract`       |
| `bankVerificationsContract`                         | `accountVerificationsContract`             |
| `/v1/merchants/:merchantId/bank-accounts`           | `/v1/merchants/:merchantId/accounts`       |
| `/:mode/bank-accounts/:bankAccountId/verifications` | `/:mode/accounts/:accountId/verifications` |
| `{ bankAccount: ... }`                              | `{ account: ... }`                         |

Payout requests, quotes, responses, and assistant payout proposals use `accountId`.
Banking fields such as `bankName`, `holderName`, and `ribLast4` retain their meaning.

Apply migration `0037_accounts_naming` before starting the renamed application:

```sh
pnpm db:migrate
pnpm db:codegen
```

This is a coordinated database/API/worker/web/assistant deployment: old binaries
query the previous SQL names, and existing API clients must adopt the new paths
and fields. Earlier migration files remain unchanged so existing and fresh
databases advance through the same history. The migration renames tables,
columns, constraints, indexes, trigger functions, triggers, and the verification
method enum in place; it refreshes PL/pgSQL guard bodies after column renames.

## Durable compatibility

- Existing RIB ciphertext keeps the `bank_account:<merchant>:<account>` binding.
  Renaming this authenticated value would prevent decryption.
- Payout request fingerprints retain their historical serialized
  `bank_account_id` key, and provider verification retries retain their existing
  `software:bank-verification:...` operation keys.
- `processAccountVerificationJob` retains its durable `process-bank-verification`
  queue name. New payloads use version 2 and `accountId`; version 1 payloads with
  `bankAccountId` are validated and normalized before reaching worker handlers.
- Existing audit rows remain untouched. Reads normalize old account and
  verification action/target names; new audit writes use the new names.
- New payout events use `accountId`. Historical event snapshots retain
  `bankAccountId` and remain deliverable without rewriting an existing event.
- Previously encrypted assistant payout proposals normalize `bankAccountId` on
  read and then validate against the current response contract.

The generated database type snapshot reflects the new schema. Regenerate it
against the migrated target database as part of the deployment steps above.
