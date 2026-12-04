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

## Accounts, recipients and business accounts

Public names:

| Concept                                       | Public resource                            | Private storage                        |
| --------------------------------------------- | ------------------------------------------ | -------------------------------------- |
| Main account (one per business relationship)  | `accounts`, `kind: "main"`, id = wallet id | `wallets` + `business_accounts`        |
| Pot account (separate partner-backed account) | `accounts`, `kind: "pot"`, id = pot id     | `pots` (`merchant_pot` ledger account) |
| Outgoing destination                          | `recipients`                               | `recipients`                           |
| Onboarding attempt                            | `account-applications`                     | `account_applications`                 |

Migration `0062_account_operations` retires the former destination operations
(`accountsCreate`, `accountsList`, `accountsGet`, `accountsSetDefault`,
`accountsDisable`) and the pot routes. `/v1/merchants/:merchantId/accounts` now
returns Main and pot accounts; destinations are managed under
`/v1/merchants/:merchantId/recipients` with their existing ids. Ownership
verification moved to `/recipients/:recipientId/verifications`; it is
informational and never activates a recipient. Account, transfer, application and
recipient endpoints are session-only; the `pots:read` and `pots:write` API-key
permissions are withdrawn from existing keys.

Each account has its own ledger-backed balance. Reservations for transfers and
payouts move the amount from the source account to the wallet's reserved bucket
and are attributed to their source through the transfer or payout row.

- Applications move `draft → submitted → under_review → approved | rejected`, at
  most one open per merchant. Legal identity is copied from the approved merchant.
- Approval creates a `business_accounts` opening. The Main account (wallet) is
  bound only when the partner confirms the opening; it reuses an existing wallet
  of the same partner, so balances and history are preserved.
- Transfers (`/transfers`) move money Main→pot, pot→Main and pot→pot through the
  pot-transfer engine (`pot_transfers.source_pot_id` / `destination_pot_id`,
  NULL meaning Main). Closing a pot requires zero balance, no unfinished transfers
  or payouts, and a provider-confirmed closure.
- A payout names one `sourceAccountId` and one active `recipientId`. Recipients
  require explicit confirmation through a single-use challenge bound to the
  confirming user and the recipient details (user approval, not MFA). Moroccan
  RIBs are validated with the Bank Al-Maghrib key (Décision 321/W/2018).
- `account_reconciliations` compares one account's ledger position (own balance
  plus holds reserved but not completed at the cutoff) with the partner statement
  for that account's recorded partner reference.

Partner work runs in the worker. Without `BUSINESS_ACCOUNT_PROVIDER_CODE` the API
refuses applications; without injected partner callbacks the worker does not
register the application, opening, pot, transfer or account-reconciliation
processors, so requests wait and are never treated as accepted.

Apply the migrations and regenerate types before starting the new API and worker:

```sh
pnpm db:migrate
pnpm db:codegen
```

## Request identity

Payout fingerprints keep their historical keys: the source account id under
`wallet_id` (a Main account id is its wallet id) and the recipient under
`account_id`, so earlier requests stay replayable. Account-verification
retries derive `software:account-verification:<id>` from the verification UUID.
Workers accept only the current payload with `version: 1` and `accountId`.
Account ciphertext binds to its merchant and account identity.
