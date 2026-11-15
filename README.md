# Software

A payments and wallet platform foundation for Moroccan sellers. Licensed payment providers process payments and hold funds; the platform records wallet balances in its append-only ledger. The repository contains database repositories, Zod contracts, API modules, cryptography and shared runtime infrastructure. Provider adapters and business job handlers remain under development.

## Prerequisites

- Node.js 22 LTS, at least 22.12 (`nvm install && nvm use`).
- pnpm 10.28.2 (`corepack enable`; `packageManager` pins the version).
- Docker with Docker Compose and an available local port 5432.
- Python 3.12 and uv 0.10.4 or newer.

## Setup

Run from the repository root:

```sh
cp .env.example .env
pnpm install
docker compose up -d --wait postgres
pnpm db:migrate
pnpm db:codegen
pnpm build
pnpm dev
```

The API listens on `http://localhost:3000`, Next.js on `http://localhost:5173`, and workers connect to the same local Postgres instance. `pnpm dev` builds once, then watches the applications and shared packages concurrently. A compiler error appears in its terminal; fix it before trusting a running process's previous output.

`.env.example` contains synthetic local credentials and deliberately unusable production secrets. `.env` is ignored. Configure fresh secrets through your deployment's secret store. `ENCRYPTION_KEY` must contain exactly 32 bytes as 64 hexadecimal characters; encryption itself is a TODO. `WEB_ORIGIN` is one exact allowed browser origin, with no trailing slash. Node entry points load the root `.env` and validate configuration with Zod before starting.

## Running each part

```sh
pnpm --filter @software/api start
pnpm --filter @software/worker start
pnpm --filter @software/web dev
```

Start the internal AI service separately. From the root, export the synthetic development variables for the child process; avoid putting real secrets in command history:

```sh
cd services/ai
uv sync --frozen
set -a
. ../../.env
set +a
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-access-log
```

Or run the optional Compose profile, explicitly loading the root environment:

```sh
docker compose --env-file .env --profile ai up -d --build
```

Compose gives AI only its internal secret and environment name. The Python application has no payments database client or credentials. It validates document types and HTTP(S) URLs but never downloads files. Its only result is a mock; confidence `0.0` is a model score, not money. The caller supplies `X-Internal-Secret`. Keep this service internal when deployed.

The Next.js web app preserves the `/dashboard` and `/c/[token]` page shells. App Router handles deep links and missing pages. Production uses the [frontend HTTPS edge](terraform/modules/edge/README.md) to route `/v1` to Fastify on the app origin. Never expose backend secrets through `NEXT_PUBLIC_*` variables. See [web setup and container deployment](apps/web/README.md).

## API examples

```sh
curl -fsS localhost:3000/health
curl -fsS localhost:3000/health/db
curl -fsS localhost:3000/v1/_echo \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: synthetic-example' \
  -d '{"message":"hello"}'
```

Both health endpoints return `{"status":"ok"}` when healthy. The database check executes `select 1`; it returns HTTP 503 if Postgres is unavailable. Echo demonstrates Zod request and response schemas. The idempotency hook validates the header only; lookup, merchant scoping, request hashing, locking, response replay, and storage are explicit TODOs. It does **not** prevent duplicates yet.

## Database workflow

The supplied root `schema.sql` was moved unchanged to `packages/db/sql/0001_initial.sql`. Kysely's built-in Migrator applies it transactionally as `0001_initial`. The database user must be able to install `pgcrypto` and `citext`, or an administrator must install those extensions first.

```sh
pnpm db:migrate
pnpm db:codegen
# Destructive: reverses the most recent migration in the configured database.
pnpm db:rollback
```

Rollback explicitly drops the initial tables and enums with `RESTRICT`, including their dependent indexes and sequences. It preserves Kysely bookkeeping, the separate pg-boss schema, and potentially shared extensions. Review `DATABASE_URL` before rolling back; never use a shared or production database for a local reset.

Generated types are committed in `packages/db/src/generated/db.ts`. Regenerate after every schema migration; do not hand-edit them. CI checks for drift. Both the pg parser and code generator map Postgres `int8` to `bigint`, preserving money and large identifiers exactly. Numeric model confidence remains a Postgres numeric/string value. `withTransaction(db, fn)` commits on success and rolls back on failure.

Create later migrations in `packages/db/src/migrations` and register them in `src/migrations/provider.ts`. Command entry points live in `src/cli/`. Do not change the initial SQL after it has been deployed.

## Packages and processes

```text
apps/api/          Fastify 5 API, Zod schemas, health checks, error handling
apps/worker/       Independent pg-boss process; four logging-only placeholder handlers
apps/web/          Next.js App Router, React, Tailwind CSS; two page shells
services/ai/       Python 3.12 FastAPI mock, uv lockfile, pytest
packages/db/       Kysely client, transaction helper, migrations, generated types
packages/gateways/ PaymentGateway interface, registry, cmi-test stub
packages/shared/   bigint money helpers, stable errors, status transitions
packages/config/   Zod environment validation and shared log redaction
packages/contract/ Zod HTTP schemas, DTO types, endpoint definitions
packages/infra/    Runtime health checks, job queues, polling, caching and rate limiting
compose.yaml       Local PostgreSQL 16 service
```

Each package groups code by the feature or responsibility that owns it. Tests live in each package's `tests/` folder, which mirrors `src/` (for example `src/money/amount.ts` is tested by `tests/money/money.test.ts`); shared test helpers and fixtures live in `tests/support/`. Tests are excluded from production builds. `index.ts` files only export the public API. Import public APIs from each `@software/*` package root; internal folder paths are not public APIs.

| Package    | Source modules                                 | Responsibility                                                                                                                 |
| ---------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `contract` | `common/`, `health/`, `echo/`, `payments/`     | HTTP schemas and inferred DTOs. Each feature separates `schemas.ts`, `requests.ts`, `responses.ts`, and `routes.ts` as needed. |
| `config`   | `env/`, `logging/`                             | Environment schema and loading, separately from log redaction.                                                                 |
| `shared`   | `money/`, `errors/`, `payments/`               | Domain helpers, stable error definitions, payment transitions.                                                                 |
| `db`       | `client/`, `migrations/`, `generated/`, `cli/` | Connection/transaction helpers, migrations, generated types, command entry points.                                             |
| `gateways` | `payments/`, `registry/`, `adapters/cmi-test/` | Payment gateway interface, adapter selection, provider implementation.                                                                |

Fastify feature handlers live in `apps/api/src/modules/`, with base routes in `src/routes/` and shared plugins in `src/plugins/`; `src/app/` composes them. They import endpoint definitions from `@software/contract`. Frontend callers can import DTO types from the same package without depending on Fastify or Node. Contract code declares data shapes; request execution, database access, and domain state changes belong to their owning apps or packages. Shared runtime infrastructure lives in `packages/infra/`; local Compose configuration lives in root `infra/`.

`getPaymentGateway("cmi-test")` and `getPaymentGateway("cmi_test")` resolve the same stub; the latter matches the SQL seed. A caller must supply `hostedPageUrl` explicitly to get a synthetic redirect/form shape. No real endpoints or credentials are included. Callback verification always returns `valid: false` and an untrusted pending status until the payment provider's actual signing specification is implemented. Refunds return only a synthetic pending reference. Never send real jobs to the placeholder worker handlers: they currently log metadata and acknowledge work.

Money helpers accept `bigint` centimes. `toMinor("299.50")` returns `29950n`; commas, negative decimal input, exponent notation, and more than two fractional digits are rejected. Addition and MAD formatting do not convert money to floating point. When adding a JSON API for money, serialize integer centimes as decimal strings because JSON does not support `bigint`.

Logging redacts authorization, card, RIB, CIN, password, and secret fields, including the request body. Handlers must still avoid logging bodies, callback headers, job payloads, SQL errors, or environment values. Keep `AppError` messages safe for clients.

## Validation

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
cd services/ai
uv run --frozen pytest
```

Node tests include money edge cases and large values, every payment-status pair, gateway failure behavior, configuration validation, Fastify `inject()` checks, and real Postgres health/transaction checks. DB integration tests run when `DATABASE_URL` is present (the root test script loads `.env`); they are skipped when no database is configured. CI always supplies Postgres 16 and applies the initial migration before tests.

## Containers and Cloud Run

Build from the repository root:

```sh
docker build -f apps/api/Dockerfile -t software-api .
docker build -f apps/web/Dockerfile -t software-web .
docker build -f apps/worker/Dockerfile -t software-worker .
docker build -t software-ai services/ai
```

Images use multiple stages, production-only dependencies, and unprivileged runtime users. The API and AI bind to `0.0.0.0` and honor `PORT` for Cloud Run services. Deploy the continuously polling worker to a **Cloud Run worker pool** (or another continuously running process host); it has no HTTP listener and is not a request-driven Cloud Run service. Provision database networking and real secrets separately. Run migrations as a separate controlled deployment step, not automatically in every API instance. SIGINT/SIGTERM close the API's pool and stop pg-boss gracefully.

## Rules

1. Money is always integer centimes. Never floats.
2. We never store or log card numbers. Card entry happens on the payment provider's hosted page.
3. RIBs, gateway credentials and secrets are encrypted at the application level and never logged.
4. Payment status only changes through `canTransition` + a `payment_events` row, inside a transaction.
5. The AI service never writes to the payments database. Workers save its results.
6. Business code talks to payment providers only through `packages/gateways`.
7. No real credentials or personal data in the repo. Synthetic test data only.

## Next steps

Implement merchant authentication and application-level encryption, then transactional payment/event persistence and complete idempotency protection. Obtain the payment provider's test specification before replacing the CMI stub. Implement and test queue handlers and outbox publication before sending real work. Add real document checks only after storage URL access, timeouts, and worker-owned persistence are defined.

# checkout

## API contracts and OpenAPI

`packages/contract` owns browser-safe Zod schemas and inferred DTOs. Fastify validates
requests and responses with those schemas. Unknown body and response properties
are rejected; HTTP headers remain extensible. Money stays decimal integer strings
on the wire. Environment validation remains in `packages/config`.

Export OpenAPI 3.1 from registered routes without database access or secrets:

```sh
pnpm --filter @software/api... build
pnpm --filter @software/api openapi:export
```

Output defaults to `apps/api/openapi.json`; pass a path after `openapi:export` to
choose another destination. Export tooling belongs to `apps/api`, not the shared
contract package.
