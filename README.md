# Atlas

**A learning project exploring backend architecture, payments, billing, and AI chat.**

Atlas is a hands-on backend learning project built around a merchant payments
platform. It brings hosted checkout, wallets, an append-only double-entry ledger,
recurring billing, hosted verification, and merchant chat into one monorepo.

The goal is to practice building reliable systems across process boundaries:
modeling financial state, designing typed contracts, coordinating background work,
and delivering live updates with current authorization. The examples and tests use
synthetic data to make these ideas concrete and reproducible.

## What it demonstrates

- **Payments and accounting:** hosted checkout, payment links, callback ingestion,
  refunds, payout reservations, settlement, and balanced ledger posting.
- **Billing:** products, prices, plans, invoices, subscriptions, tax rates, frozen
  invoice-line tax details, and integer minor-unit calculations.
- **Access control:** opaque browser sessions, secure cookie/CSRF handling, merchant
  memberships, permission-scoped API keys, merchant isolation over one financial
  dataset per merchant, and approval-gated financial operations.
- **Durable processing:** transactional enqueue, pg-boss workers, processing claims,
  fenced completion writes, retries, recovery schedules, and an outbox.
- **Live state:** SSE snapshots for chat runs, payments, checkout, payouts, refunds,
  verifications, invoices, and subscriptions, driven by scoped database notifications.
- **Merchant chat:** self-hosted inference, bounded read grants, optional encrypted
  Redis progress, cited public-information search, and action proposals that require
  confirmation through normal API endpoints.
- **Operational separation:** independent API, worker, Python, model,
  and migration processes with explicit resource lifecycles.

## Architecture

```mermaid
flowchart LR
    Client[External API clients] --> API[Fastify API]
    API --> DB[(PostgreSQL)]
    DB --> Queue[pg-boss]
    Queue --> Worker[Worker]
    Worker --> DB
    Worker --> Providers[Payment / verification / email adapters]
    Worker --> Chat[FastAPI chat]
    Chat --> Models[Gemma / vLLM and Whisper]
    Chat -->|Scoped read tools| API
    DB -->|Commit-bound notifications| API
    Worker --> Redis[(Redis)]
    API -->|Shared rate and stream limits| Redis
    Redis -->|Progress hints| API
    API -->|Authorized SSE snapshots| Client
```

PostgreSQL owns durable business state. Redis accelerates selected reads and holds
provisional chat progress. It also shares request quotas and simultaneous SSE
connection limits across API instances; production SSE admission requires a shared
backend. Notifications are wakeup hints; every SSE refresh checks
current access and reads an approved projection. The chat service has no direct
database access or authority to move money.

See [architecture](docs/architecture.md), [SSE](docs/sse.md), and
[chat](docs/chat.md) for the boundaries and failure-handling details.

## Stack

| Layer              | Technologies                                             |
| ------------------ | -------------------------------------------------------- |
| API                | Fastify 5, Zod, OpenAPI 3.1                              |
| Persistence        | PostgreSQL 16, Kysely, SQL-first migrations              |
| Background work    | pg-boss, transactional outbox, independent workers       |
| Cache and progress | Redis, scoped invalidation, encrypted provisional output |
| Chat and voice     | Python 3.12, FastAPI, Gemma/vLLM, Whisper                |
| Tooling            | pnpm workspaces, Turbo, Vitest, pytest, Biome, Docker    |
| Infrastructure     | Terraform and Google Cloud modules                       |

## Explore locally

Prerequisites: Node.js 22.12+ within Node 22, pnpm 10.28.2, and Docker Compose.
Python 3.12 and uv are needed only for the chat service; model execution also
requires suitable inference capacity.

Install dependencies and build the backend applications:

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm --filter @atlas/api... --filter @atlas/worker... build
```

Follow [the local development guide](docs/getting-started.md) to configure secrets,
start PostgreSQL, apply migrations, and run the API/worker. Financial operations
require an approved merchant, so local exercises also approve a development
merchant explicitly. The API listens on
`http://localhost:3000`. The optional Python service listens on port 8000.
Client applications live outside this repository and integrate through HTTP,
OpenAPI contracts, browser sessions and SSE.

## Repository map

```text
apps/
  api/             Fastify API, authorization, feature services, SSE
  worker/          Durable processors, provider workflows, recovery
  chat/            Python chat, merchant read tools, voice, model images
packages/
  contract/        Browser-safe schemas, HTTP contracts, jobs, stream envelopes
  db/              SQL migrations, generated types, repositories, transactions
  gateways/        External provider interfaces and adapters
  infra/           Queues, caching, notifications, SSE transport, runtime clients
  crypto/          Field encryption, key providers, hashing, signatures
  config/          Validated runtime configuration and log redaction
  shared/          Pure domain helpers, money, errors, transitions
docs/             Architecture, workflows, setup, and integration notes
terraform/        Environment roots and reusable infrastructure modules
scripts/          Workspace development tooling
```

Applications are deployment units. Feature folders own their routes, reads, writes,
and workflows. Shared packages expose public entry points under `@atlas/*`; code
does not import another package's private implementation files.

## Development and verification

```bash
# Build backend applications and their workspace dependencies.
pnpm --filter @atlas/api... --filter @atlas/worker... build

# Run the backend suites. External-service integration tests are opt-in.
pnpm --filter @atlas/contract --filter @atlas/config --filter @atlas/crypto \
  --filter @atlas/shared --filter @atlas/db --filter @atlas/infra \
  --filter @atlas/gateways --filter @atlas/api --filter @atlas/worker test
```

The [testing guide](docs/testing.md) distinguishes unit checks, disposable
PostgreSQL/Redis acceptance, model availability, and real provider acceptance.
Workspace-wide `pnpm build`, `pnpm typecheck`, and `pnpm lint` cover the remaining
TypeScript applications and shared packages.

## Documentation

- [Documentation index](docs/README.md)
- [Local development](docs/getting-started.md)
- [Architecture and design decisions](docs/architecture.md)
- [API contracts](docs/api-contracts.md)
- [Browser sessions and CSRF](docs/browser-sessions.md)
- [SSE lifecycle](docs/sse.md)
- [Chat and durable runs](docs/chat.md)
- [Hosted verification and KYB decisions](docs/kyb-decisions.md)
- [Infrastructure](terraform/README.md)
- [Contributing](CONTRIBUTING.md)

## Licensing

Dependencies retain their respective licenses and notices.
