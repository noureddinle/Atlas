# Atlas architecture

Atlas is a learning project that separates transport, business workflows,
persistence, provider adapters and
runtime mechanisms. The applications share contracts and libraries while retaining
independent processes, resource lifecycles and deployment capacity.

## Applications

| Application   | Responsibility                                                                           |
| ------------- | ---------------------------------------------------------------------------------------- |
| `apps/api`    | Public Fastify HTTP API, current authorization, idempotent mutations, JSON reads and SSE |
| `apps/worker` | Durable queue consumers, processing claims, external I/O, recovery and recorded outcomes |
| `apps/chat`   | Python inference orchestration, voice and constrained calls to merchant read tools       |
| `apps/models` | Gemma and Whisper serving images, pinned model revisions and serving configuration       |

`apps/api/src/app/` owns composition. `clients/` creates external clients;
`bootstrap/` binds configuration and policies; `modules/<feature>/` owns routes,
handlers, reads, writes and optional stream iteration. Dependencies are injected.
See [API module conventions](../apps/api/src/modules/README.md).

The worker has its own composition root and feature modules. It does not import
API application code. Python owns its HTTP/model clients through application
lifespan and has no direct PostgreSQL connection.

## Shared packages

| Package    | Owns                                                                                         |
| ---------- | -------------------------------------------------------------------------------------------- |
| `contract` | Browser-safe Zod schemas, inferred DTOs, route metadata, queue payloads, stream envelopes    |
| `db`       | SQL-first migrations, Kysely client/types, repositories, transaction boundaries              |
| `gateways` | External provider interfaces, adapters and normalized callback/outcome shapes                |
| `infra`    | Redis, cache, queues, rate limiting, notification listeners, SSE framing and runtime helpers |
| `crypto`   | Field encryption, key providers, hashing, blind indexes, signatures and tokens               |
| `config`   | Validated server configuration and log redaction                                             |
| `shared`   | Pure domain helpers, exact money operations, errors and state transitions                    |

Import package roots under `@atlas/*`. Internal source paths and implementation
files are private; see [package imports](package-imports.md).

## Database schema

SQL migrations in `packages/db/sql/`, their TypeScript wrappers and the migration
provider define schema changes. `packages/db/schema.sql` is a generated reference.

After adding a migration, regenerate the snapshot:

```bash
pnpm db:schema-snapshot
```

Review and commit the snapshot alongside the migration. Make schema changes
through migrations rather than editing the snapshot directly.

Generation requires PostgreSQL 16 `pg_dump` and a connection with permission to
create databases. The command uses `DB_TEST_ADMIN_DATABASE_URL` when provided,
otherwise `DATABASE_URL`. It creates a disposable database, applies all registered
migrations, exports the schema and removes that database.

Check the committed snapshot with:

```bash
pnpm db:schema-snapshot:check
```

The PostgreSQL CI job runs this check and fails if the snapshot is missing or
outdated.

## Money and state

Amounts use integer minor units (`bigint`), with decimal integer strings at JSON
boundaries. A payment outcome, settlement, refund or payout must pass the existing
repository guards and ledger rules. Entries are append-only; corrections use
reversals rather than rewriting financial history.

The ledger models pending, available and reserved balances separately. A browser
redirect or elapsed time cannot establish payment success, settlement or expiry.
Those outcomes come from persisted transitions backed by authenticated provider
input and the owning workflow. External providers perform real payment execution;
synthetic adapters and tests do not demonstrate real fund movement.

## Merchant dataset and eligibility

Each merchant owns one financial dataset. Business URLs, DTOs, repository scopes,
queue payloads, caches, notifications and chat grants carry no test/live dimension;
merchant routes have the form `/v1/merchants/:merchantId/<resource>`. Every
financial operation (API-key issuance and authentication, provider accounts,
payments, checkout, payment links and payouts) requires an approved merchant that
is not suspended or rejected. There is no approval bypass for experimentation.
Checkout return origins must use HTTPS. The synthetic `cmi_test` gateway is
resolved only when trusted server configuration has a `NODE_ENV` other than
`production`.

Migration `0054_remove_env_mode` establishes this schema for a rebuilt development
database. API and workers use one set of contracts and encryption bindings, with
no old-mode adapters. See the [database guide](../packages/db/README.md#single-merchant-dataset).

## Main account limits

`account_limit_profiles` holds one policy per payment provider and currency.
An approved application must have a configured policy before its account opening
can be created. `main_account_openings.limit_profile_id` binds that policy to the
opening and is immutable. The policy's amounts can change; its provider
and currency must match the account. Main and its pots share these limits.
The wallet's verification tier still determines identity eligibility.

Migration `0067_business_account_limits` seeds these experimental defaults for
providers registered at migration time and binds existing openings (stored in
`business_accounts` until `0071_account_naming` renamed it to
`main_account_openings`) without changing their lifecycle, timestamps or
financial history:

| Limit                                      |        MAD | Stored centimes |
| ------------------------------------------ | ---------: | --------------: |
| Combined Main and pots balance             | 10,000,000 |    `1000000000` |
| Monthly incoming payments                  | 50,000,000 |    `5000000000` |
| Single payment, payout or account transfer |  1,000,000 |     `100000000` |

Providers added afterward need an explicit profile before a Main account
opening. Missing or invalid account limit profiles block the operation; they never
fall back to wallet-tier caps. Wallets without a Main account opening continue to use
`wallet_tier_limits`, including legacy wallet provisioning.

Payment admission counts Main pending, available and reserved balances plus all
pot balances once. Pending payment admissions also consume balance and incoming
capacity. Monthly incoming volume uses the UTC calendar month and excludes
internal account transfers. The single-operation cap applies to a payment or
transfer's amount, and to payout principal plus fee.

SQL guards and repository checks resolve the same policy through
`wallet_effective_limits`; repository consumers use `findWalletLimits` with the
merchant, wallet and currency. Wallet limits reads and merchant onboarding use
this lookup too. Migration `0068_wallet_limits_read_only` retains policy row
locks until commit in read-write transactions while allowing read-only callers
to use their transaction snapshot.

Current limits are checked before the first provider dispatch. Recovery of an
already-dispatched instruction retains its provider idempotency key, and tighter
limits do not prevent recording its actual outcome. A confirmed payment capture
that breaches the current policy remains recorded and freezes the wallet with
`payment_limit_review` for review.

## Transactions and external I/O

A command authorizes current access, claims its idempotency key, and commits
business persistence with its queue wakeup where atomicity is required. Replays
must authorize again before returning a stored private response.

A worker claims durable state, commits the claim, then performs provider I/O.
Completion writes check ownership/lease and normalize the outcome. Provider
idempotency keys and recovery logic handle retries; a retry must not blindly repeat
an uncertain financial instruction. Payments, refunds, payouts and account
verifications derive stable provider retry keys from immutable resource UUIDs.
An outbox separates
committed business events from delivery attempts.

Transport queues are shared. Feature tables hold business resources: for example,
`payments`, `verification_cases`, and `chat_runs`. A generic delivery queue does not
replace resource ownership, encrypted results or domain lifecycle state.

Related infrastructure implementations live with their capability:
`cache/`, `rate-limit/` and `concurrency/` each own their Redis adapter and public
`index.ts`. The shared `redis/` folder owns connections and TLS. In the API,
`http/sse/` groups admission and response handling. Merchant authorization is
owned by `modules/merchants/access/`; identity context and verified-user checks
are owned by `modules/auth/identity/`. Both expose pure helper entrypoints for
middleware and feature services. They do not import HTTP handlers, route facades
or middleware. Middleware retains credential parsing, route-policy orchestration
and HTTP rate limits. Application bootstrap remains
responsible for composition and resource lifecycles.

## Cache and live observation

Cache keys and invalidation follow merchant/resource scope. Authorization is
not derived from cached UI state. Redis is optional for selected local workflows;
SQL remains authoritative for durable outcomes.

SSE handlers use a shared HTTP adapter and transport. Feature streams perform an
authorized preflight read, subscribe to scoped hints, reread to close the race,
and emit a snapshot when the public projection changes. Every refresh authorizes
again. PostgreSQL notifications are delivered after commit; Redis can wake readers
of encrypted chat progress. Fallback reads recover missed hints and related access
changes. Slow clients, disconnects and shutdown release resources.

The shared HTTP adapter admits streams through merchant/credential or public
checkout/IP capacity limits before opening a source. Atomic Redis leases share
capacity across API instances; the memory implementation serves local workflows.
The 60-second deadline includes admission and preflight reads, and expiring leases
recover slots after crashes. Admission stops during `preClose`, before runtime
cleanup releases owned leases and closes its dedicated Redis client.

See [SSE](sse.md) for exact endpoints, completion policies, limits and reconnection.
These streams return current state and do not promise durable event replay.

## Security and provider boundaries

- Opaque browser sessions, cookie/CSRF controls, merchant memberships and API-key
  permissions remain distinct from authentication metadata declared in contracts.
- Sensitive business fields are encrypted. Keys, tokens, customer data and raw
  private provider payloads must not appear in logs, public DTOs or queue payloads.
- Card entry and identity-document collection stay with hosted providers.
- Hosted KYB/KYC stores normalized case state and encrypted hosted-link details.
  Provider environment (`sandbox` or `production`) is evidence provenance; sandbox
  evidence never establishes a merchant's production approval.
- Verification decisions use normalized provider evidence and versioned policies,
  rather than treating merchant assertions as verification proof.
- Chat uses bounded read-only grants. It can propose actions, but normal
  authenticated APIs own execution and user confirmation. Public search receives
  public-topic queries rather than private merchant context.

See [sessions](browser-sessions.md), [KYB](kyb-decisions.md), and [chat](chat.md).

## Runtime and deployment

API, worker, Python, model servers and migrations have separate container
responsibilities. Node builds deploy production dependency closures; Python uses
a locked uv environment. Runtime users are non-root.
Gemma, Whisper and embeddings each build from their model directory under `apps/models/`.
Migrations run as an explicit release step before consumers that need the schema.

[Terraform modules](../terraform/README.md) describe the AWS infrastructure: ECS,
RDS PostgreSQL, ElastiCache, KMS, SNS and SQS. The manual
[images workflow](../.github/workflows/images.yml) pushes images to ECR tagged
with their commit SHA and target architecture. Terraform deploys the selected digests.
Model hosting, provider credentials, secret versions and actual release images
require explicit environment configuration. No local test or example configuration
is a claim that a public or production deployment exists.

Client applications are external consumers of the API and browser-safe contracts.
The backend retains cookie/CSRF, CORS, public checkout and SSE support; the removed
frontend is not required to expose or test those APIs.
