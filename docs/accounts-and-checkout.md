# Accounts and checkout ownership

Checkout sessions and approved redirect origins share one feature:

- API: `apps/api/src/modules/checkout/`, with one route plugin, handler factory,
  and service factory. `origins.ts` contains the internal origin operations.
- Contracts: `packages/contract/src/checkout/`, with `createOrigin`, `listOrigins`,
  `getOrigin`, and `updateOrigin` on `checkoutContract` alongside session operations.
- Database repositories: `packages/db/src/repositories/checkout/`, with origin
  implementation files under `origins/` and one public repository barrel.

The checkout HTTP operations keep their resource paths; merchant-scoped operations
no longer contain the former `/:mode` segment (for example
`/v1/merchants/:merchantId/checkout-origins`). Origin administration still requires
an owner/admin session; consolidating ownership grants no additional API-key or
developer permissions. Sessions and origins retain their distinct database tables.
Checkout origins must use HTTPS, and creating checkout sessions requires an
approved merchant.

Session creation is coordinated in `creation.ts`. Saved-price purchases resolve
catalogue terms in `prices.ts`; recurring purchases use `subscriptions.ts` and
`invoices.ts` to issue the first invoice before creating its checkout. The merchant
handler owns authorization, approved return origins and the idempotent transaction.
The same creator handles amount- and invoice-backed requests.

The public projection reads recurring terms from the invoice's pinned price.
Public GET and SSE use the same mapper and return `recurring: null` or a
`{ billingInterval, intervalCount }` object.

## Accounts rename

`accounts` means merchant bank payout destinations. Ledger, safeguarding,
receivable, and payment-provider accounts retain their separate domain names.
The new names apply to contracts, SQL tables, repositories, API services, gateway
interfaces, workers, chat tools, and external API consumers.

| Previous                                            | Current                              |
| --------------------------------------------------- | ------------------------------------ |
| `bank_accounts`                                     | `accounts`                           |
| `bank_account_verifications`                        | `account_verifications`              |
| `bank_account_id` / `bankAccountId`                 | `account_id` / `accountId`           |
| payout `bank_verification_id`                       | `account_verification_id`            |
| `BankAccountSchema` / `bankAccountsContract`        | `AccountSchema` / `accountsContract` |
| `bankVerificationsContract`                         | `accountVerificationsContract`       |
| `/v1/merchants/:merchantId/bank-accounts`           | `/v1/merchants/:merchantId/accounts` |
| `/:mode/bank-accounts/:bankAccountId/verifications` | `/accounts/:accountId/verifications` |
| `{ bankAccount: ... }`                              | `{ account: ... }`                   |

Verification paths are nested under `/v1/merchants/:merchantId` without the former
`/:mode` segment.

Payout requests, quotes, responses, and chat payout proposals use `accountId`.
Banking fields such as `bankName`, `holderName`, and `ribLast4` retain their meaning.

Apply migration `0037_accounts_naming` before starting the renamed application:

```sh
pnpm db:migrate
pnpm db:codegen
```

This is a coordinated database/API/worker/web/chat deployment: old binaries
query the previous SQL names, and existing API clients must adopt the new paths
and fields. Earlier migration files remain unchanged so existing and fresh
databases advance through the same history. The migration renames tables,
columns, constraints, indexes, trigger functions, triggers, and the verification
method enum in place; it refreshes PL/pgSQL guard bodies after column renames.

## Request identity

Payout fingerprints use the current `account_id` field. Account-verification
retries derive `software:account-verification:<id>` from the verification UUID.
Workers accept only the current payload with `version: 1` and `accountId`.
Account ciphertext binds to its merchant and account identity.
