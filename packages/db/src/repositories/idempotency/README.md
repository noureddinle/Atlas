# HTTP idempotency

Import from `@atlas/db`. This layer makes HTTP
responses replayable for a client's `Idempotency-Key`. Business commands keep
their own idempotency (payments, payouts, refunds); never rely on this table
alone to prevent a double charge.

`beginIdempotentRequest` returns:

- `started`: process the request, then `completeIdempotentRequest` with the
  final 2xx/4xx response, or `releaseIdempotentRequest` on a 5xx or a
  transient refusal (408, 409, 425, 429) so the client can retry with the same
  key. Both require the returned `lock_token`;
- `replay`: return the stored status and body;
- `in_progress`: answer 409, the same key is being processed;
- `mismatch`: answer 422, the key was used for a different method, path or body.

`request_hash` is the SHA-256 of the canonical request computed by the service.
Merchant keys are stored as `http:merchant:<key>` and user keys as `http:user:<key>`.
Receipts use one request identity and encryption binding.

Two usage patterns:

- Database-only endpoints: begin, do the work and complete in ONE transaction.
  A concurrent request with the same key waits on the row, then replays.
- Endpoints with external I/O: begin in a short transaction and commit, so the
  key is visibly in flight; complete or release later. After
  `lock_timeout_seconds` (default 60) without a response, another request takes
  over (`recovered: true`) with a new lock token: the slow original can no
  longer complete or release the key (`lock_token` column, migration 0017).

Keys are forgotten after `retention_seconds` (default 24 h), but never while
a live request still holds them. Run
`pruneIdempotencyKeys` from the scheduler. Responses are limited to 256 KiB.
`findIdempotencyRecord` is a support view without the stored body.
