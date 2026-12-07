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

## Accounts, recipients and account onboarding

Public names:

| Concept                                       | Public resource                            | Private storage                        |
| --------------------------------------------- | ------------------------------------------ | -------------------------------------- |
| Main account (one per partner opening)        | `accounts`, `kind: "main"`, id = wallet id | `wallets` + `main_account_openings`    |
| Pot account (separate partner-backed account) | `accounts`, `kind: "pot"`, id = pot id     | `pots` (`merchant_pot` ledger account) |
| Outgoing destination                          | `recipients`                               | `recipients`                           |
| Onboarding attempt                            | `accounts/applications`                    | `account_applications`                 |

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
- Approval creates a `main_account_openings` record. The Main account (wallet) is
  bound only when the partner confirms the opening; it reuses an existing wallet
  of the same partner, so balances and history are preserved. `mainAccountId`
  identifies the wallet-backed Main account; `mainAccountOpeningId` (and an
  application's `mainAccountOpening.id`) identifies the partner opening record.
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

Partner work runs in the worker. Without `ACCOUNT_ONBOARDING_PROVIDER_CODE` the API
refuses applications; without injected partner callbacks the worker does not
register the application, opening, pot, transfer or account-reconciliation
processors, so requests wait and are never treated as accepted.

For the `0071_account_naming` cutover, finish pending opening jobs and delivery
of existing account-application events with the prior release. Retire its
`recover-business-account-openings` schedule. Switch clients to
`/accounts/applications` together with the API, worker, and webhook service.
Account application retries using a key bound to the prior URL conflict at the
new URL. Check the existing application before issuing a new mutation.

Apply the migrations and regenerate types before starting the updated services:

```sh
pnpm db:migrate
pnpm db:codegen
```

## Local partner simulator

The simulator plays the partner side of account onboarding, pots and transfers,
checkout payments, settlements, refunds, recipient verification, payouts, payout
returns and reconciliation, so the whole flow runs locally through the existing
API, worker, job queue and database.

- Partner behavior: `packages/gateways/src/simulator/`. It keeps no state: every
  provider reference is derived from the stored operation IDs and retry keys, so
  submission and recovery return the same outcome from any adapter instance. A
  stored reference that does not match the instruction's merchant, provider,
  operation, amount, currency or destination is rejected.
- Wiring: `apps/api/src/bootstrap/simulator.ts` (checkout, callbacks, recipient
  verification) and `apps/worker/src/bootstrap/simulator/` (worker callbacks). Only
  records whose provider is `simulator` are processed.
- Activation: `ACCOUNT_ONBOARDING_PROVIDER_CODE=simulator`, which also needs
  `SIMULATOR_CALLBACK_SECRET` (64 hex characters) and `SIMULATOR_FIXTURES_FILE`
  (an absolute path). It is refused when `NODE_ENV=production`. The simulator
  API listens on `127.0.0.1` and the worker handles email jobs locally without a
  Resend connection.
- Payment confirmation: the checkout redirect points to the unserved
  `https://partner.simulator.invalid` origin. The partner notifies
  `/v1/callbacks/payments/:paymentId` with a JSON body signed in the
  `x-simulator-signature: v1=<hex HMAC-SHA256 of the raw body>` header. Unsigned or
  wrongly signed bodies get 401. A capture reference with mismatched order,
  amount, or currency gets 400. Direct API payments use the same signed callback
  flow after the payment worker claims the instruction.
- Fixtures: settlement reports, payout returns, provider and account statements,
  and payouts that fail for a named recipient come only from the JSON fixture file.
  The worker reads it on each request; the demo runner writes it. Statements carry
  their own reported balance, so reconciliation measures a real difference. Payout
  fees follow Atlas's `FEE_BASIS_POINTS` policy.

### Running the demo

Start from a fresh local database and export the usual local variables from
`.env.example`. The demo supplies its own sender address and runs email jobs
without mail credentials.

```sh
docker run -d --rm --name atlas-simulator-db -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=atlas -p 127.0.0.1:55440:5432 postgres:16
export DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55440/atlas
export ACCOUNT_ONBOARDING_PROVIDER_CODE=simulator
export SIMULATOR_CALLBACK_SECRET="$(openssl rand -hex 32)"
export SIMULATOR_FIXTURES_FILE="$(mktemp -d)/atlas-simulator-fixtures.json"

pnpm build
pnpm db:migrate
pnpm simulator:seed                 # idempotent; safe to repeat
pnpm --filter @atlas/api start &
pnpm --filter @atlas/worker start &
pnpm simulator:demo
```

`simulator:seed` creates the active `simulator` provider and its MAD limit
profile, the synthetic approved merchant with a verified identity, its owner
(`owner@simulator.atlas.invalid`, password `simulator-local-demo-password`), an
active provider account and the provider ledger accounts. Main starts at zero.

`simulator:demo` signs in as that owner and calls the API at
`http://127.0.0.1:$PORT`. It submits the account application and waits for the
active Main account. It pays a 1,500 MAD checkout through signed callbacks: an
unsigned callback is rejected and a duplicate is accepted once. It then settles
the payment with a 30 MAD partner fee and opens a pot. It moves 400 MAD to the pot
and 100 MAD back, and refunds 200 MAD. It confirms and verifies a recipient, pays
out 500 MAD with the Atlas fee, and records the payout-return fixture. Last, it
enqueues provider and per-account reconciliation. Provider and Main differences
are 0. The pot statement deliberately reports 10 MAD less, so its difference is
`-1000`. Each run adds new records; it can be repeated once the previous run has
finished.

The end-to-end suite runs the same flows against a disposable PostgreSQL. It
adds duplicate delivery, retries after lost responses, a definitive payout
failure, unsigned and mismatched callbacks, and the disabled default. The other
binding mismatches are covered in `packages/gateways/tests/simulator/`:

```sh
DB_TEST_ADMIN_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55440/postgres \
  pnpm --filter @atlas/workflow-tests exec vitest run simulator
```

## Request identity

Payout fingerprints keep their historical keys: the source account id under
`wallet_id` (a Main account id is its wallet id) and the recipient under
`account_id`, so earlier requests stay replayable. Account-verification
retries derive `software:account-verification:<id>` from the verification UUID.
Workers accept only the current payload with `version: 1` and `accountId`.
Account ciphertext binds to its merchant and account identity.
