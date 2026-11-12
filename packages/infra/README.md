# @software/infra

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
} from "@software/infra";
```

| Module       | Responsibility                                                       |
| ------------ | -------------------------------------------------------------------- |
| `health`     | Dependency checks and application-controlled readiness.              |
| `queue`      | pg-boss queues, validated payloads, retries and transactional sends. |
| `workers`    | Polling repository-owned inbox, outbox and delivery claims.          |
| `cache`      | Expiring read caches with memory and Redis adapters.                 |
| `rate-limit` | Token buckets with explicit Redis outage behavior.                   |
| `redis`      | Optional Redis connections and adapters.                             |

Applications own startup, shutdown and signal handling. Queues and polling workers expose their own `start()` and `stop()` methods. Redis uses explicit `connectRedis()` and `closeRedis()` functions; no component abstraction or lifecycle coordinator is required.

Business rules and provider dispatch belong in application modules. Database claims, financial idempotency and ledger posting remain in `@software/db`. Provider network calls go through `@software/gateways`.

## Jobs

The caller supplies validation, so the package does not depend on a schema library. For example, an application can use Zod:

```ts
import { z } from "zod";
import { defineJob } from "@software/infra";

const payload = z.strictObject({ refundId: z.uuid() });

export const submitRefund = defineJob({
  name: "refunds.submit",
  parse: (data) => payload.parse(data),
  queue: { retryLimit: 8, retryDelaySeconds: 30, expireInSeconds: 120 },
});
```

The built-in periodic job definitions are exported through `@software/infra`:

| Export | Queue name |
| --- | --- |
| `processSubscriptionsJob` | `process-subscriptions` |
| `expireCheckoutSessionsJob` | `expire-checkout-sessions` |

Both validate exactly `{ version: 1 }` through `@software/contract`. They follow
the existing batch-job settings: five retries, exponential backoff from five
seconds capped at 60 seconds, 120-second active-job expiry, 24-hour waiting-job
retention, one-hour completed-job retention and dead-letter queues. Business
state and idempotency remain in PostgreSQL.

Applications must register these definitions with their queue and supply bounded
handlers, periodic schedules and startup wake-ups.

A producer starts and stops its queue through its own bootstrap code:

```ts
import { JobQueue } from "@software/infra";
import { withTransaction } from "@software/db";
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
import { RedisRateLimiter, closeRedis, connectRedis, createRedisClient } from "@software/infra";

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

For Memorystore TLS, use an authenticated `rediss://` URL from Secret Manager
and pass `tls: { ca: instanceCaBundle }`. The CA bundle contains PEM certificates
with real newline characters, including both old and new CAs during rotation.
An optional `tls.servername` supplies the expected certificate DNS name when it
differs from the URL host. Certificate chain and hostname verification remain
enabled; the client enforces TLS 1.2 or later. TLS options are rejected for a
plain `redis://` URL.

The API bootstrap reads `REDIS_TLS_CA` and optional `REDIS_TLS_SERVERNAME` from
configuration and passes them to this client. Both settings require a
`rediss://` `REDIS_URL`. The runtime connection URL contains the AUTH credential
and must remain in secrets; its named configuration field is redacted in logs.
See the [Redis Terraform module](../../terraform/modules/redis/README.md)
for instance provisioning and state handling.

Memory rate limits apply to one process. Use a shared backend for security limits across multiple instances. Cache entries must not authorize access or decide balances, limits or money movements.

## Verification

```bash
pnpm --filter @software/infra build
pnpm --filter @software/infra test
```

Unit tests require no running services. Integration tests use explicit `INFRA_TEST_DATABASE_URL` and `INFRA_TEST_REDIS_URL` variables. They create and remove their own schema/key namespace; use disposable services.

## Remaining integration work

The API and worker still construct their existing runtime resources directly. This package is not yet their application bootstrap. Provider adapters and business job handlers must be implemented separately.

Error diagnostics are defined in `src/shared/logger.ts`. Logs, health reports and persisted job failures share generic error categories and approved technical codes. Raw error messages, stacks, causes and unknown error values are omitted. Applications must also keep their own logging context free of secrets and personal data.
