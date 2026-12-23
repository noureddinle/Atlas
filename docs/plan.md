# Reusable backend, Docker, and SSE architecture

This guide describes the patterns implemented in Atlas and how to reuse
them in another project. It is an architecture reference and implementation plan;
it does not provision infrastructure or change application behavior.

The core choices are a feature-based monorepo, explicit dependency injection,
independently deployable applications, durable background jobs, and SSE streams
that expose authorized snapshots of existing workflows.

## 1. Workspace structure

```text
.
├── apps/
│   ├── api/                  # Fastify public API and browser SSE endpoints
│   ├── worker/               # Durable background processing with pg-boss
│   ├── chat/                 # Python/FastAPI inference orchestration and voice
│   └── models/               # Gemma and Whisper serving images
├── packages/
│   ├── contract/             # Zod schemas, DTOs, HTTP contracts, job payloads
│   ├── shared/               # Pure helpers and shared domain primitives
│   ├── config/               # Validated server configuration and log redaction
│   ├── crypto/               # Encryption, hashing, keys, and secret handling
│   ├── db/                   # SQL migrations, Kysely types, repositories
│   ├── gateways/             # External provider ports and adapters
│   └── infra/                # Queues, Redis, caching, notifications, SSE transport
├── scripts/                  # Workspace tooling
├── docs/                     # Behavior and architecture documentation
├── terraform/                # Infrastructure modules and environments
├── compose.yaml              # Local PostgreSQL
├── compose.chat.yaml    # Optional chat and model services
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
├── turbo.json
└── .dockerignore
```

Applications are deployment units. Packages are reusable libraries with explicit
public exports. Do not create a package for every helper: extract code when it has
a stable responsibility and multiple consumers.

The TypeScript backend uses ESM, NodeNext imports with `.js` specifiers, pnpm
workspaces, and Turbo. The current container toolchain uses Node 22 and pnpm
10.28.2. Pin the chosen versions consistently when adapting this to another project.

### Package boundaries

| Package    | Owns                                                                             | Boundary to preserve                                                |
| ---------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `contract` | Public schemas/types, route definitions, access metadata, jobs, stream envelopes | Browser-safe; no database clients, secrets, or Fastify dependencies |
| `db`       | Persistence, transactions, migrations, repository queries/commands               | No HTTP request/reply handling                                      |
| `gateways` | Provider interfaces, adapters, normalized responses, callback verification       | Business workflows stay in API/worker services                      |
| `infra`    | Runtime mechanisms such as queues, cache, notification listeners, stream framing | Feature authorization and state policy stay in feature modules      |
| `crypto`   | Encryption and verification primitives                                           | Secrets remain server-side                                          |
| `config`   | Environment parsing and runtime configuration                                    | Configuration is injected into services                             |
| `shared`   | Pure, stable helpers                                                             | No application startup or hidden connections                        |

Import packages through their public `@atlas/<package>` entry points. Within
a package, use direct internal imports. Avoid cross-package `src/` imports and
dependencies that force browser code to load server libraries.

## 2. API composition and feature folders

```text
apps/api/src/
├── server.ts                 # Process startup, signals, shutdown
├── app/
│   ├── build.ts              # Build/configure the Fastify application
│   ├── runtime.ts            # Own shared resources and their cleanup
│   ├── services.ts           # Construct feature services
│   ├── routes.ts             # Mount feature routes
│   ├── types.ts
│   └── index.ts
├── bootstrap/                # Bind clients, providers, queues, and policies
│   ├── notifications.ts
│   ├── cache.ts
│   ├── jobs.ts
│   └── chat/
│       ├── service.ts
│       ├── progress.ts
│       └── index.ts
├── clients/                  # External client factories
├── modules/<feature>/
├── middleware/               # Shared authentication/authorization primitives
├── plugins/                  # Fastify integration
├── http/                     # HTTP adapters, SSE, cookies
├── idempotency/
└── tests/                    # Mirrors the responsibilities under test
```

The composition root creates resources once and passes dependencies explicitly.
`clients/` constructs external connections; `bootstrap/` binds configuration and
policies; `app/` assembles the running application. Feature modules receive the
operations they need instead of constructing Redis, queues, or provider SDKs.

A typical feature has this shape:

```text
modules/<feature>/
├── index.ts                  # Public module entry point
├── routes.ts                 # Register contract routes and route options
├── handlers.ts               # Translate HTTP input/output into service calls
├── service.ts                # Compose reads, writes, and streams
├── reads.ts                  # Authorized queries and public projections
├── writes.ts                 # Mutations, transactions, idempotency, audit
├── stream.ts                 # Feature-specific SSE lifecycle
├── mappers.ts                # Domain/database values → contract DTOs
└── types.ts                  # Types shared inside this feature
```

Create only files with a real responsibility. Add `access.ts`, `validation.ts`,
`resources.ts`, or workflow-specific files when needed. Keep a helper used by one
file private to that file. Read-only modules do not need `writes.ts`.

Code outside a feature imports its `index.ts`; implementation files import their
siblings directly. Use `import type` for type-only dependencies to avoid runtime
cycles. Related subfeatures stay under their owning module rather than duplicating
routes and composition roots. Existing examples include checkout origins and
verification cases.

See [module conventions](../apps/api/src/modules/README.md) and the
[application composition root](../apps/api/src/app/).

## 3. Persistence and background processing

```text
packages/db/
├── sql/                      # Versioned SQL migrations
├── src/
│   ├── client/
│   ├── generated/db.ts       # Generated Kysely database types
│   ├── migrations/           # Migration wrappers, provider, SQL registration
│   ├── repositories/<feature>/
│   └── cli/                  # Migration/code-generation entry points
└── tests/

apps/worker/src/
├── index.ts                  # Process entry point
├── app.ts                    # Worker lifecycle
├── bootstrap/                # Database, queue, modules, provider composition
├── clients/
├── modules/<feature>/        # Job handlers and processing workflows
└── tests/
```

The database is SQL-first. Add a new migration and register it through the existing
migration mechanism; preserve already-applied migrations. Regenerate database
types after schema changes that affect them. Repositories own persistence, while
services own the workflow that uses those repositories.

Job contracts live centrally in `packages/contract/src/jobs/`. Queue payloads carry
the identifiers required to reload authorized, current state. Persist the business
mutation and enqueue its job in the same database transaction when atomicity is
required. A queue name does not automatically require a separate business table.
Validate payloads against the current contract and move invalid work to the
dead-letter queue. Development resets discard obsolete queued work; workers do
not normalize previous business-data partitions.

Workers run independently from API requests. Handlers adapt queue deliveries to
processors; processors coordinate domain operations and injected providers. Commit
claims before external I/O, use provider idempotency keys, and fence completion
writes against stale attempts. Retries and recovery schedules belong to the durable
workflow. Opening an SSE stream never starts or retries that workflow.

The Python application follows the same separation with `api/`, `chat/`,
`inference/`, `voice/`, `config/`, and `core/` under `apps/chat/src/`. Shared
clients are owned by application lifespan; request authorization is checked per
call. Fastify remains the authority for public business operations. Model servers,
Python orchestration, and background workers have separate capacity limits.

## 4. Docker patterns

### One image for each executable responsibility

| Dockerfile                                                                              | Build context                    | Runtime responsibility      |
| --------------------------------------------------------------------------------------- | -------------------------------- | --------------------------- |
| [API](../apps/api/Dockerfile)                                                           | Repository root                  | `node dist/server.js`       |
| [Worker](../apps/worker/Dockerfile)                                                     | Repository root                  | `node dist/index.js`        |
| [Database job](../packages/db/Dockerfile)                                               | Repository root                  | Finite migration command    |
| [Chat](../apps/chat/Dockerfile)                                                         | `apps/chat`                      | `python -m src`             |
| [Documents](../apps/documents/Dockerfile)                                               | `apps/documents`                 | Uvicorn and Tesseract OCR   |
| [Gemma](../apps/models/gemma/Dockerfile) / [Whisper](../apps/models/whisper/Dockerfile) | Their own Dockerfile directories | Dedicated inference servers |

Keep the Dockerfile beside its application, while choosing a context that contains
its build dependencies. Workspace applications need the root context to resolve
local packages. The Python service can use a smaller context.

### TypeScript service build

API and worker images use this sequence:

1. Start a build stage with the pinned Node/pnpm toolchain.
2. Copy the root manifests and lockfile before application source.
3. Run `pnpm fetch --frozen-lockfile` to cache dependency downloads in a Docker layer.
4. Copy source, then run an offline, frozen install.
5. Build the target and its workspace dependencies with `pnpm --filter <app>... build`.
6. Deploy its production dependency closure into `/out` using `pnpm deploy`.
7. Copy `/out` into a fresh runtime stage and run the compiled entry point.

The current Dockerfiles use `pnpm deploy --prod --legacy`; retain this only with
a compatible pnpm/workspace configuration. Build stages contain compilers and dev
dependencies; runtime stages contain the application's required artifacts and
production dependencies. The database image also includes its SQL migration files.

Runtime processes run as a non-root user and use exec-form commands so the process
receives termination signals directly. HTTP services listen on the configured
`PORT` and an externally reachable interface. The current worker is a background
process without an HTTP listener; hosting must support that execution model.

### Python and model differences

- **Python:** `uv.lock` is installed with `uv sync --locked --no-dev --no-install-project`
  in a build stage. A BuildKit cache mount preserves package downloads. The final
  stage copies the virtual environment and source, then runs as UID/GID 10001.
- **Inference:** model servers use pinned vLLM images, including image digests in
  the current model Dockerfiles. Configuration and entry points are separate from
  application orchestration. Named volumes retain downloaded models and caches;
  model weights are not assumed to be baked into application images.

The repository `.dockerignore` excludes credentials, local environment files,
dependency directories, and generated output. The Python and database builds also
use narrower ignore rules. Secrets are supplied through runtime configuration or
secret references rather than image layers or public build arguments.

Example builds from the repository root:

```bash
docker build -f apps/api/Dockerfile -t example-api:local .
docker build -f apps/worker/Dockerfile -t example-worker:local .
docker build -f packages/db/Dockerfile -t example-migrations:local .
docker build -f apps/chat/Dockerfile -t example-chat:local apps/chat
```

### Local orchestration and release order

The current base `compose.yaml` starts PostgreSQL 16 with a named data volume,
loopback-only port binding, and a readiness check. It does not start API, worker, or Redis. The separate chat Compose file starts Python and its model
services with readiness dependencies, persistent model caches, and GPU allocation.
Its default model configuration expects two GPU device IDs; adapt it to the target
hardware.

```bash
docker compose up -d --wait postgres
# Optional: requires chat configuration and compatible GPU capacity.
docker compose -f compose.chat.yaml up -d --build
```

Release schema changes through the separate migration job before deploying code
that requires them. Do not run migrations independently inside every API replica.
Build once, publish an immutable image, and promote that artifact between
environments. Runtime identities and secrets should be scoped to each service.
Infrastructure provisioning and application rollout remain explicit separate steps.

## 5. SSE: ownership and data flow

SSE provides one-way server-to-client updates for long-running work and resource
state. Normal HTTP endpoints submit commands and read history; workers perform
durable work. PostgreSQL is authoritative for persisted status and results.

```mermaid
flowchart TD
    Command[HTTP command or provider callback] --> Commit[Business transaction commits]
    Queue[Durable queue] --> Worker[Worker processor]
    Worker --> Commit
    Commit --> SQL[(PostgreSQL state)]
    Commit --> Hint[PostgreSQL NOTIFY: scoped IDs only]
    Worker --> Progress[(Optional encrypted Redis progress)]
    Progress --> RedisHint[Redis Pub/Sub: scoped IDs only]
    Hint --> Hub[API instance listener and local subscription hub]
    RedisHint --> Hub
    Hub --> Read[Fresh authorized feature read]
    Fallback[Periodic reconciliation] --> Read
    SQL --> Read
    Progress --> Read
    Read --> Snapshot[Validated public snapshot or progress envelope]
    Snapshot --> Transport[Shared HTTP SSE transport]
    Transport --> Client[Browser or API consumer]
```

Notifications tell the API to reread a resource. They contain no user-facing state
and provide neither authorization nor durable replay. Missed notifications are
recovered by fresh reads, including after reconnecting the notification listener.

### Source layout

| Layer                  | Location                                    | Responsibility                                            |
| ---------------------- | ------------------------------------------- | --------------------------------------------------------- |
| Public contract        | `packages/contract/src/<feature>/stream.ts` | Strict event envelopes and inferred types                 |
| HTTP contract          | Feature `routes.ts` in `contract`           | GET path, access metadata, SSE success and JSON errors    |
| Database notifications | Versioned SQL migrations                    | Filtered, commit-delivered resource hints                 |
| Notification runtime   | `packages/infra/src/notifications/`         | PostgreSQL/Redis listeners and scoped local hub           |
| Runtime wiring         | `apps/api/src/bootstrap/notifications.ts`   | Shared listeners, startup, shutdown                       |
| Authorized projection  | Feature `reads.ts`                          | Fresh access checks and approved snapshot data            |
| Feature stream         | Feature `stream.ts`                         | Subscribe/read/deduplicate/wait/finish policy             |
| Fastify adapter        | `apps/api/src/http/sse/response.ts`         | Preflight, hijacking, headers, safe failures, disconnects |
| Transport              | `packages/infra/src/http/sse/`              | Encoding, heartbeats, backpressure, limits, cleanup       |

Keep feature status rules out of the generic transport. Reuse existing public DTOs
and authorization functions instead of introducing a second resource model for SSE.

### Notification scopes

Each API runtime owns one PostgreSQL listener and one local resource-change hub.
When Redis is configured, it also owns a dedicated Redis subscriber socket, separate
from command clients. Browser connections share these listeners.

PostgreSQL listens on `resource_changes`. Notifications use a strict,
ID-only schema. Subscriptions are isolated by resource kind, merchant and resource
ID; each merchant has one financial dataset. Verification cases add their stored
`providerEnvironment: sandbox | production` provenance. Publishers and listeners
use the same current contract. Another project should use its own actual
tenant/environment model.

Triggers notify only on relevant changes. Timestamp-only updates and worker lease
heartbeats stay quiet. Changes in related tables must wake the owning resource:
an invoice capture, for example, publishes its invoice ID. PostgreSQL delivers
notifications after commit, so rolled-back mutations do not wake consumers.

`LISTEN` requires a persistent database session. A transaction-pooling connection
cannot be assumed to preserve that registration. After reconnecting and registering
again, listeners wake existing subscribers to reconcile current state.

### Connection lifecycle

1. Authenticate and read before committing SSE response headers. Initial failures
   remain normal JSON errors.
2. When the async iterator is consumed, subscribe using the scope obtained from
   that authorized read. An unconsumed iterator allocates no watcher.
3. Reread after subscribing, before emitting the first snapshot. This closes the
   gap between the preflight read and subscription registration.
4. Emit a validated public envelope. Compare complete snapshot contents and emit
   subsequent snapshots only when they change.
5. Wait for a scoped hint or the fallback timer. Preserve hints arriving during
   a read so concurrent updates are not silently lost.
6. Recheck current authorization on every refresh. Notification contents never
   grant access. Related access changes without a hint are detected on fallback.
7. Apply feature-specific completion rules. After streaming begins, emit only safe
   `access_denied` or `stream_unavailable` errors when possible, then close.
8. Release watchers, timers, listeners, and iterators on disconnect, cancellation,
   completion, failure, or application shutdown.

Current reconciliation uses a 15-second fallback with notifications. Without a
notification source, most features poll every two seconds; chat runs poll
every two seconds while queued and every 250 ms while running. Notifications reduce
routine polling, while fallback reads preserve eventual reconciliation. Access
revocation on an idle stream is therefore bounded by refresh timing, not immediate.

Compound snapshots must be consistent. Invoice summary and capture balance are
read together in a read-only repeatable-read transaction. Money remains integer
minor units internally and decimal strings in JSON.

### Transport and client contract

Successful responses use `text/event-stream; charset=utf-8`,
`Cache-Control: no-store, no-transform`, and `X-Accel-Buffering: no`. The adapter
preserves security and CORS headers established before Fastify response hijacking.
Each event's JSON `data` contains the complete typed envelope:

```text
event: checkout.stream.error
data: {"type":"checkout.stream.error","data":{"code":"stream_unavailable"}}

```

Current shared limits are heartbeat comments every 15 seconds, a 60-second
connection lifetime, a ten-second write timeout, and a 256 KiB encoded-frame limit.
Writes await backpressure. Configure reverse proxies to permit streaming and keep
their timeouts compatible with this connection lifetime; headers alone do not
guarantee every proxy will flush output.

Browser fetch streams include the expected session credentials and `X-Session-Id`.
Native `EventSource` cannot supply arbitrary authorization headers. Choose the
client transport to match authentication rather than placing merchant credentials
in URLs. Public checkout uses its existing capability token and restricted DTO.

Reconnect the same GET with bounded backoff and jitter after transient failures.
Stop on access denial until credentials/access are resolved. Reconnection never
resubmits the command that created the work. Current endpoints send no SSE IDs and
do not replay `Last-Event-ID`; they return the latest snapshot. Use durable history
endpoints when every intermediate transition is required.

### Current streams and completion policies

The API currently streams chat runs, payments, payouts, refunds, public
checkout, verification cases, invoices, and subscriptions. Exact paths, permissions,
and event names are listed in [the SSE reference](sse.md).

Most streams close after their workflow's persisted terminal state. Invoice and
subscription streams observe all statuses because public fields can still change
after payment, voiding, pausing, or cancellation. They reconnect after connection
rotation while observation is desired. Neither server nor client invents outcomes
from elapsed time or a scheduled cancellation flag.

Chat progress is optional, encrypted Redis state containing cumulative text,
an attempt, and a monotonic sequence. An accepted progress update and its ID-only
notification are atomic in one Lua script. Stale writes do not publish. The API
checks the SQL job's ownership and lease before exposing progress. Consumers
replace text on newer sequences, reset on newer attempts, and take the final SQL
result as authoritative. Missing Redis does not remove SQL snapshots or results.
Disconnecting a subscriber does not cancel the durable job.

## 6. Implementation order for another project

1. **Define boundaries:** select deployment units, feature owners, public package
   exports, and tenant/environment scopes. Reuse names that fit the target domain.
2. **Build durable workflows:** implement ordinary reads, mutations, queue contracts,
   idempotent processing, and authoritative final results before exposing streams.
3. **Containerize each process:** add minimal runtime stages, pinned lockfiles,
   narrow build contexts, non-root execution, and graceful shutdown. Keep migration
   execution separate from API startup.
4. **Define one stream contract:** start with one useful asynchronous feature.
   Specify its public snapshot, safe errors, permissions, and completion policy.
5. **Implement shared transport:** framing, heartbeat, backpressure, bounded lifetime,
   disconnect/shutdown cancellation, and cleanup. Keep business rules elsewhere.
6. **Add authorized iteration:** preflight, subscribe/reread, deduplication, fresh
   access checks, and a fallback read. Polling can bootstrap this stage if the
   notification hub is introduced next.
7. **Add commit-driven wakeups:** filtered PostgreSQL notifications, one listener
   per API instance, scoped hub subscriptions, and reconnect reconciliation. Add
   Redis progress only if provisional output is useful.
8. **Add a client adapter:** parse frames, replace snapshots/progress, reconnect the
   observation GET, and release connections when the consumer stops observing.
9. **Verify and deploy:** apply required migrations, validate authorization and
   cleanup, then verify real proxy behavior and multiple API replicas. Extend to
   other features through the same contracts/reads/stream/transport separation.
