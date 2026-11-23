# Chat and durable runs

`chat` is the feature name across Fastify, the worker, Python, contracts, browser
client integrations, infrastructure adapters, and Docker. A `chat_run` is one durable,
user-requested background execution. It stores the encrypted request/result and
the ownership and processing state required to authorize reads and recover work.

## Ownership

| Location                             | Owns                                                                         |
| ------------------------------------ | ---------------------------------------------------------------------------- |
| `packages/contract/src/chat/`        | HTTP input/output, read grants/tools, internal generation events, public SSE |
| `packages/contract/src/jobs/chat/`   | ID-only processing payloads and recovery wakeups                             |
| `packages/db/src/repositories/chat/` | `chat_runs`, authorized lookups, claims, results, retention                  |
| `packages/infra/src/chat/`           | HTTP client, grants, encrypted records and optional Redis progress           |
| `packages/infra/src/jobs/chat/`      | Shared queue definitions and delivery compatibility                          |
| `apps/api/src/modules/chat/`         | Public authorization, commands, reads, tools and stream iteration            |
| `apps/api/src/bootstrap/chat/`       | Configured service and progress reader                                       |
| `apps/worker/src/modules/chat/`      | Processing, progress publication and recovery                                |
| `apps/chat/src/chat/`                | Python orchestration and scoped read tools                                   |

The existing pg-boss infrastructure still handles delivery, scheduling and retries
for every feature. `chat_runs` is application persistence, not another queue. A
queue delivery references `chatRunId`; processing reloads that run and checks its
session, merchant access, ownership and current lease before exposing or storing
results. Business persistence and enqueue remain atomic.

## Public surface

All merchant paths begin with `/v1/merchants/:merchantId`:

| Method | Path                           | Behavior                                                      |
| ------ | ------------------------------ | ------------------------------------------------------------- |
| POST   | `/chat/messages`               | Direct chat response                                          |
| POST   | `/chat/runs`                   | Idempotently submit background work; return 202 and `{ run }` |
| GET    | `/chat/runs/:chatRunId`        | Read the requesting user's run and result                     |
| GET    | `/chat/runs/:chatRunId/events` | Authorized SSE snapshots and progress                         |
| POST   | `/chat/voice-token`            | Existing bounded voice admission flow                         |

The public stream emits `chat.run.snapshot`, `chat.run.progress`, and
`chat.stream.error`. Snapshots wrap `{ run }`; progress identifies `chatRunId`.
The safe inference failure code is `chat_unavailable`. Internal Python generation
events use `chat.reply.delta`, `chat.reply.complete`, and `chat.reply.error`.
Fastify/worker calls use `X-Chat-Workload`; Python read tools call
`/internal/chat/tools`. See [SSE lifecycle and authorization](sse.md).

## Coordinated upgrade

This is a coordinated API/schema rename; old public paths and exported TypeScript
symbols are removed. Update callers and services together.

1. Stop old API and worker processes before changing the schema. Let active
   generation stop or finish; the durable run remains available for recovery.
2. Rename `ASSISTANT_TOOL_SIGNING_KEY` to `CHAT_TOOL_SIGNING_KEY` in local/runtime
   configuration, keeping its existing secret value. `AI_SERVICE_URL` and
   `AI_SERVICE_SECRET` retain their current names. Terraform runtime configuration
   uses `chat_url`; secret references use the new signing-key variable name.
3. Build and apply migration `0051_chat_runs_naming` through the normal migration
   runner. It renames the table, constraints, indexes, failure-code value and
   notification trigger in place. IDs, encrypted bytes, ownership, leases and
   timestamps remain intact. Its down migration restores the previous names.
4. Deploy/start the updated API, worker and Python chat service together. Update
   external clients against the updated contracts. Existing stored idempotency
   fingerprints are retained: keys for old paths are not silently repurposed for
   the new endpoints.
5. Reconnect observers to the new GET endpoint using the same stored run ID.

`compose.chat.yaml` and `apps/chat/Dockerfile` replace the previous service paths.
For local model execution, use `docker compose -f compose.chat.yaml up -d --build`
after supplying the existing service/model configuration.

### Merchant scope and storage

Chat paths, read grants, tool sessions, prompts, voice tokens, queue payloads and
progress are scoped by merchant. Read grants use the `chat-read` prefix with
`{ userId, sessionId, merchantId }` claims. Voice tokens use `voice+jwt` and carry
no payment-mode claim.

Chat requests and results use one authenticated encryption binding containing the
merchant, chat run, user and session IDs. Provisional progress uses the same
identity plus attempt and sequence, under the `chat:progress` Redis namespace.
SQL owns final results and execution state. Workers accept only the current
`{ version: 1, merchantId, chatRunId }` payload.

Rebuild development databases with the current migrations, then run the API,
worker and Python chat service against the same contracts. See the
[database guide](../packages/db/README.md#single-merchant-dataset).
