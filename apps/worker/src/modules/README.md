# Worker modules

Worker modules implement asynchronous workflows supported by the database repositories.
They use the same public-index and composition rules as the API.

- `index.ts` explicitly exports the service/handler factories and their public types.
- `service.ts` is the small factory composing the processing workflow.
- `processing.ts` orchestrates database commands and provider I/O.
- `handler.ts` adapts a typed queue payload and job context to the service, logs technical
  identifiers, schedules polling/wakeups, and classifies permanent versus retryable failures.
- `errors.ts` contains domain-specific failure classification and recovery errors.
- `types.ts` describes provider dependencies and normalized results when needed.
- `events.ts` writes validated public snapshots in the business transaction.
- `mappers.ts` converts stored values into shared contract DTOs when reused.

Only create files with a responsibility. Callbacks retain `workflow.ts` for their inbox
transaction orchestration and `processing.ts` for authenticated payment-outcome application.
Email processing is already implemented in shared infra; its worker handler delegates to it.

Import across modules through the target's `index.js`. Import sibling implementation
files directly. Transport/job schemas come from `@software/contract`; queue definitions
come from `@software/infra`; database mutations come from `@software/db`.

## Supported workflows

| Module         | Work                                                                                          |
| -------------- | --------------------------------------------------------------------------------------------- |
| assistant      | Run private background requests through FastAPI with fresh grants, fenced leases and recovery |
| emails         | Decrypt, enforce expiry, send with the stable email idempotency key, clear plaintext          |
| callbacks      | Claim authenticated inbox snapshots, apply outcomes, publish outbox snapshots                 |
| outbox         | Create delivery rows and mark events published atomically                                     |
| webhooks       | Lease deliveries, sign requests, send through the public HTTPS sender, record results         |
| payments       | Claim payment admission, commit, submit once or recover the same provider instruction         |
| payouts        | Claim a reserved request, submit/recover, record authenticated outcomes and outbox events     |
| refunds        | Claim a reserved refund, submit/recover, record payment refund accounting and public events   |
| verifications  | Claim bank verification dispatch, submit/recover, persist references and outcomes             |
| settlements    | Fetch an authenticated report, bind its scope, record ledger settlement and an event          |
| reconciliation | Fetch an authenticated statement, record an immutable bounded ledger comparison               |

## Runtime composition

`app.ts` owns the database, encryption, mail transport, queue, and startup/shutdown.
`bootstrap/modules.ts` composes typed worker registrations through module indexes.
`bootstrap/jobs.ts` defines periodic reference-free recovery wakeups.
Each recovery schedule and initial wakeup is registered once.

`bootstrap/database.ts` waits up to 120 seconds for an authenticated database
connection before queue startup. It retries connection failures every two seconds,
fails immediately for invalid authentication, database selection or access grants,
and honors the runtime shutdown signal. The driver-level probe in `@software/db`
uses a dedicated connection with five-second connection and query timeouts, then
closes it. No consumers or recovery schedules start during this wait.

The default entry point runs email, callback, outbox, webhook, checkout expiry,
subscription and assistant workers.
`clients/email.ts` selects the configured email transport. `createWorkerApp` also
accepts an `emailTransport` implementation; only the default Resend transport
requires `RESEND_API_KEY`. Shared delivery and retry logic stays in `@software/infra`.
Provider-backed modules are enabled by supplying `configureProcessing(runtime)` to
`createWorkerApp`. The callback receives the shared database/encryption clients and
returns real provider operations described by `WorkerProcessingOptions`. A configured
module validates its required operations before consumers start. Enabled queue names
are reported in the readiness log.

Payment/payout/refund/verification jobs carry scoped IDs; settlement/reconciliation jobs carry
provider statement references. Enqueue request jobs in the same transaction as the
corresponding business write. Statement jobs are produced when an authenticated source
identifies a stable statement; they are not scheduled with a changing "latest" reference.

Provider adapters must authenticate and normalize their results, enforce pinned routing
and recipient identity, use the supplied provider idempotency key, and honor abort signals.
First submission occurs after the durable claim commits. An uncertain retry performs
recovery; it never invents a new key or assumes a timeout means failure.

Pending payout, refund and account-verification acknowledgments schedule another lookup after
30 seconds. Unknown recovery results use the queue's bounded retries and dead-letter
review. Recovery preserves financial holds. Only definitive authenticated payout
and refund failures release reservations through the repository's accounting commands.

Financial state changes and public outbox snapshots commit together. Periodic outbox
recovery covers a crash between committing an event and sending its immediate wakeup.
Settlement period labels come from validated report dates, preserving calendar dates
across process timezones.

Reconciliation fetches its statement before opening a dedicated READ COMMITTED
transaction. The ledger snapshot uses transaction-local lock/statement timeouts.
Findings are recorded and logged for review; this worker does not repair ledger balances.

## Refund dispatch

Refund dispatch requires migration `0028_refund_lifecycle` and real `submitRefund`
and `recoverRefund` adapters in `WorkerProcessingOptions.refunds`. Results bind
the refund, merchant/mode, original payment/provider transaction, provider, amount
and currency. Pending and successful results require a provider refund reference;
a definitive rejection can precede reference assignment.

Processing is an internal claim/audit. Pending and terminal refund snapshots use
the existing event contracts. A successful refund also publishes the updated
payment snapshot, with both events in the outcome transaction. Replayed outcomes
do not duplicate accounting or public events. A delayed pending acknowledgement
preserves an already recorded terminal result.
