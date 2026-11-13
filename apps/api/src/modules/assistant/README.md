# Assistant requests

Direct chat and voice keep their existing request/streaming contracts. User-requested
background work uses the same FastAPI `/internal/chat` endpoint and result shape.

The module follows the standard feature layout: `writes.ts` creates background
requests, `reads.ts` retrieves them, `mappers.ts` produces public DTOs, and
`service.ts` composes these operations with conversations and tool calls. The
database operations live in `packages/db/src/repositories/assistant/`. Queue
construction and enqueue wiring belong to bootstrap and shared infra.

## Background API

`POST /v1/merchants/:merchantId/:mode/assistant/jobs` accepts the existing chat body
(`message`, optional `locale` and optional `history`). It requires a merchant user
session and `Idempotency-Key`. A successful request returns `202 { job }`, a
`Location` header for polling and `Retry-After: 2`.

`GET /v1/merchants/:merchantId/:mode/assistant/jobs/:assistantJobId` returns
`200 { job }`. Poll until `status` is `succeeded` or `failed`. Successful jobs carry
the existing `{ reply, citations, actions }` result; failed jobs carry only a safe
`failureCode`. Both routes use `Cache-Control: no-store`.

Only the requesting user can retrieve the job, even when another user belongs to
the same merchant. Merchant/mode scope, current membership, verified email and an
active session are required. A new session for the same user can retrieve results;
execution requires the original session to remain valid. Idempotency is scoped
to the requesting user and concrete request path. Replays return the original
accepted response; poll `Location` for current state.

## Durability and privacy

Migration `0035_assistant_jobs` must be applied before deploying the API and worker.
The request row, idempotency response and pg-boss enqueue commit together. Requests
and results use `FieldEncryptor`, bound to the job, merchant, mode, user, original
session and field. Messages, history, results and grants never enter queue payloads.

The TypeScript worker claims a five-minute fenced lease and calls FastAPI outside
the transaction. It checks current access before inference and again before
publishing an answer. Every attempt issues a fresh short-lived read grant; existing
Fastify tool callbacks also check current authorization. Proposal cards still
require confirmation through the normal financial APIs.

Transient failures allow at most three execution attempts. Revoked access is
terminal. Retries reuse the durable job ID; successful/failed jobs are not executed
again. Inference is at least once after a crash, so it remains read-only and
proposal-only. Only the active lease can store an outcome.
The queue uses an exclusive key per durable job, so recovery does not accumulate
duplicate messages while that job is queued, retrying or executing.

The registered recovery worker runs at startup and every minute. It wakes abandoned
queued jobs and expired leases, fails exhausted or day-old nonterminal work, and
prunes terminal records after seven days. Recovery scans/prunes at most 100 records
per run. Retry settings and recovery definitions live under `@software/infra`.

The shared AI HTTP client, grant codec and encryption helpers also live in infra;
the API and worker use the same implementations. FastAPI needs no new job queue
or job storage. Existing AI URL, internal secret, signing key and encryption
configuration must match between API, worker and assistant as applicable.

## Validation

Run the real PostgreSQL/pg-boss integration suite against a disposable, fully
migrated database:

```sh
ASSISTANT_TEST_DATABASE_URL=postgresql://... pnpm --filter @software/api test tests/modules/assistant/jobs.integration.test.ts
```

This suite uses a synthetic AI HTTP server; it does not validate model inference
quality or a deployed FastAPI/model configuration.
