# @atlas/infra

Shared runtime infrastructure for the API and workers. Import every public API from the package root:

```ts
import {
  Cache,
  HealthRegistry,
  JobQueue,
  MemoryCacheStore,
  MemoryRateLimiter,
  PollingWorker,
  RedisCacheStore,
  RedisRateLimiter,
  createRedisClient,
  defineJob,
  readinessCheck,
} from "@atlas/infra";
```

| Module          | Responsibility                                                       |
| --------------- | -------------------------------------------------------------------- |
| `health`        | Dependency checks and application-controlled readiness.              |
| `queue`         | pg-boss queues, validated payloads, retries and transactional sends. |
| `workers`       | Polling repository-owned inbox, outbox and delivery claims.          |
| `cache`         | Expiring read caches with memory and Redis adapters.                 |
| `concurrency`   | Atomic capacity leases with memory and Redis implementations.        |
| `rate-limit`    | Token buckets with explicit Redis outage behavior.                   |
| `redis`         | Optional Redis connections, TLS and health helpers.                  |
| `http`          | SSE encoding, response writes, backpressure and connection limits.   |
| `notifications` | Scoped resource wakeups and dedicated PostgreSQL/Redis listeners.    |
| `event`         | Domain event publishing to SNS and consumption from SQS.             |

Each capability owns its implementations and exports them through a local
`index.ts`: `cache/redis.ts`, `rate-limit/redis.ts` and `concurrency/redis.ts`.
`redis/` provides shared connection utilities. Applications keep importing public
names from `@atlas/infra`; storage keys and runtime behavior remain unchanged.

Applications own startup, shutdown and signal handling. Queues and polling workers expose their own `start()` and `stop()` methods. Redis uses explicit `connectRedis()` and `closeRedis()` functions; no component abstraction or lifecycle coordinator is required.

Business rules and provider dispatch belong in application modules. Database claims, financial idempotency and ledger posting remain in `@atlas/db`. Provider network calls go through `@atlas/gateways`.

## Jobs

Each job definition accepts a payload validator. Built-in jobs reuse the shared
`@atlas/contract` schemas; applications can also supply their own validator:

```ts
import { z } from "zod";
import { defineJob } from "@atlas/infra";

const payload = z.strictObject({ refundId: z.uuid() });

export const submitRefund = defineJob({
  name: "refunds.submit",
  parse: (data) => payload.parse(data),
  queue: { retryLimit: 8, retryDelaySeconds: 30, expireInSeconds: 120 },
});
```

The built-in periodic job definitions are exported through `@atlas/infra`:

| Export                      | Queue name                 |
| --------------------------- | -------------------------- |
| `processSubscriptionsJob`   | `process-subscriptions`    |
| `expireCheckoutSessionsJob` | `expire-checkout-sessions` |

Both validate exactly `{ version: 1 }` through `@atlas/contract`. They follow
the existing batch-job settings: five retries, exponential backoff from five
seconds capped at 60 seconds, 120-second active-job expiry, 24-hour waiting-job
retention, one-hour completed-job retention and dead-letter queues. Business
state and idempotency remain in PostgreSQL.

Applications must register these definitions with their queue and supply bounded
handlers, periodic schedules and startup wake-ups.

A producer starts and stops its queue through its own bootstrap code:

```ts
import { JobQueue } from "@atlas/infra";
import { withTransaction } from "@atlas/db";
import { submitRefund } from "./jobs.js";

const queue = new JobQueue({
  connectionString: config.DATABASE_URL,
  jobs: [submitRefund],
  role: "producer",
});

await queue.start();

await withTransaction(db, async (trx) => {
  const refund = await refundService.request(trx, input);
  await queue.send(submitRefund, { refundId: refund.id }, { transaction: trx });
});

// Application shutdown must stop producers/workers before closing their database pools.
await queue.stop();
```

Queues are provisioned at startup. pg-boss owns its own schema. Job payloads contain identifiers, never plaintext RIBs, credentials or merchant snapshots. Delivery is at least once: handlers must reload persisted state and respect dispatch/recovery decisions before contacting a payment provider. Queue retries alone do not make money operations idempotent.

Use `PollingWorker` for work already owned by repository inbox/outbox tables. A lock-held claim must be completed in the same transaction. A lease or durable dispatch claim must be committed before an external network call. Keep one persisted owner of each operation.

## Redis

Redis is optional. Core imports do not load its driver; `createRedisClient` is asynchronous and loads `ioredis` only when requested:

```ts
import { RedisRateLimiter, closeRedis, connectRedis, createRedisClient } from "@atlas/infra";

const redis = await createRedisClient({
  url: config.REDIS_URL,
  keyPrefix: "software:test:",
});
await connectRedis(redis);

const loginLimiter = new RedisRateLimiter({
  client: redis,
  name: "login",
  rule: { capacity: 5, refillPerSecond: 1 / 60 },
  whenUnavailable: "deny",
});

// Application shutdown:
await closeRedis(redis);
```

For TLS, use an authenticated `rediss://` URL from Secrets Manager. ElastiCache
certificates are publicly trusted, so it needs no CA bundle. For a server whose
CA is private, pass `tls: { ca: caBundle }`. The CA bundle contains PEM certificates
with real newline characters, including both old and new CAs during rotation.
An optional `tls.servername` supplies the expected certificate DNS name when it
differs from the URL host. Certificate chain and hostname verification remain
enabled; the client enforces TLS 1.2 or later. TLS options are rejected for a
plain `redis://` URL.

The API bootstrap reads `REDIS_TLS_CA` and optional `REDIS_TLS_SERVERNAME` from
configuration and passes them to this client. Both settings require a
`rediss://` `REDIS_URL`. The runtime connection URL contains the AUTH credential
and must remain in secrets; its named configuration field is redacted in logs.
See the [Redis Terraform module](../../terraform/modules/redis) and
[terraform/README.md](../../terraform/README.md) for provisioning and token rotation.

Memory rate limits apply to one process. Use a shared backend for security limits across multiple instances. Cache entries must not authorize access or decide balances, limits or money movements.

## Domain events

The worker relays outbox events with `createSnsEventPublisher({ topicArn })`. Each
publish sends the message body and the String attributes `eventId` and `eventType`,
and resolves only after SNS returns a message ID; the relay marks an event relayed
only then. Webhooks reads the raw-delivery SQS subscription with
`createSqsEventQueue({ queueUrl })`: long-polled batches of up to ten messages, deletion
by receipt handle and visibility extension while a message is processed. The topic
ARN and queue URL are validated, and both clients take their region from them.
Credentials come from the SDK's default provider chain, which is the ECS task role on
AWS. Each factory accepts an injected client for tests; `close()` releases only a
client the factory created.

## Server-sent events

`createSseStream` and the `SseMessage`/`SseStream` types are exported from the package
root. The transport frames named events as UTF-8, honors response backpressure,
and supports cancellation. Defaults are a 15-second heartbeat, 60-second connection
lifetime, ten-second write timeout and 256 KiB maximum encoded frame. It sets
no-store/no-transform and no-buffering response headers.

The API's `http/sse/response.ts` adapts Fastify replies to this transport. Feature modules
own access checks, snapshot projection, notification subscriptions and closing states; workers keep
ownership of business processing. Chat provisional progress uses separate
encrypted Redis storage while SQL retains the job and final result. Accepted progress
writes publish ID-only Redis hints in the same Lua script, and SQL updates notify
through migrations 0041 (payments, checkout sessions and chat runs) and
0042 (payouts) and 0043 (refunds). Since migration 0054 every hint uses the
`resource_changes` channel, scoped by resource, merchant and ID with no test/live
mode; verification cases add their provider environment. Listeners share a local hub; consumers reread authorized
state after hints, reconnection and a 15-second fallback. Redis channels include
the configured key prefix and database number. See the
[SSE guide](../../docs/sse.md) for the implemented endpoints and lifecycle.

## Verification

```bash
pnpm --filter @atlas/infra build
pnpm --filter @atlas/infra test
```

Unit tests require no running services. Integration tests use explicit `INFRA_TEST_DATABASE_URL` and `INFRA_TEST_REDIS_URL` variables. They create and remove their own schema/key namespace; use disposable services.

## Application composition

API and worker bootstrap code construct shared runtime resources from this package
and close the resources they own. Application modules supply business job handlers
and provider operations; importing infra does not register consumers or enable a
provider integration. See the API and worker module guides for those boundaries.

Error diagnostics are defined in `src/shared/logger.ts`. Logs, health reports and persisted job failures share generic error categories and approved technical codes. Raw error messages, stacks, causes and unknown error values are omitted. Applications must also keep their own logging context free of secrets and personal data.
