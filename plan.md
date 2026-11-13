Implement the complete frontend API and hooks layer for this repository.

Work directly in the codebase and finish the implementation, provider wiring,
documentation, and focused validation. Start by inspecting the actual files,
contracts, route registrations, and applicable AGENTS.md instructions. Preserve
existing user changes.

This task covers frontend data access and hooks. The assistant backend capacity
work is a separate, unfinished task; do not expand this task into backend work.

1. Architecture

This is a Vite/React application. Put application code under apps/web/src/,
which is included by its TypeScript configuration.

Use this structure:

```text
apps/web/src/
  api/
    client.ts
    errors.ts
    auth.ts
    merchants.ts
    accounts.ts
    api-keys.ts
    checkout.ts
    products.ts
    plans.ts
    prices.ts
    assistant.ts
    ...other supported API modules

  hooks/
    auth/
    merchants/
    accounts/
    api-keys/
    checkout/
    products/
      keys.ts
      queries.ts
      mutations.ts
      index.ts
    plans/
    prices/
    assistant/
    ...other supported API modules

  lib/
    query-client.ts

  app/
    providers.tsx
```

File ownership:

- api/client.ts: shared HTTP transport.
- api/errors.ts: typed transport, API, and response-validation errors.
- api/<module>.ts: React-independent, typed endpoint functions.
- hooks/<module>/keys.ts: cache keys and invalidation prefixes.
- hooks/<module>/queries.ts: query option factories and read hooks.
- hooks/<module>/mutations.ts: write hooks and related cache updates.
- hooks/<module>/index.ts: intentional public exports.
- app/providers.tsx: provider composition and application wiring.

Create additional files only when responsibilities justify them. Keep endpoint
functions together in one module file initially; split larger modules by clear
responsibility when necessary.

Follow the agreed feature names and ownership throughout the implementation:

- Keep `api-keys` for merchant API credentials.
- Use `api/accounts.ts`, `hooks/accounts/`, `accountsContract`, `accountId`,
  and `{ account: ... }` for payout destinations and their verification flows.
  Payout requests, quotes, responses, and assistant proposals also use `accountId`.
- Checkout sessions and approved redirect origins share `api/checkout.ts`,
  `hooks/checkout/`, and `checkoutContract`. Import origin hooks through the
  checkout barrel; do not recreate a separate checkout-origins feature module.
  Keep separate cache keys for sessions and origins and retain mode scoping.
- Existing checkout URLs and operation IDs retain their current spelling.
  Historical queue, encryption, event, and audit formats are handled by the
  backend compatibility boundaries documented in `docs/accounts-and-checkout.md`.

2. Scope and coverage

Inventory packages/contract/src/ and the API's actual route registrations.

Implement all currently registered browser-facing operations needed by the
merchant application and public checkout. Include authentication, MFA/session
operations, merchant access, catalogue, customers, billing, payments, financial
resources, assistant jobs, and other supported merchant modules.

Use actual registrations to distinguish usable endpoints from contract-only or
unfinished endpoints. Document gaps rather than inventing routes or silently
omitting operations.

Exclude backend-only callbacks, internal service endpoints, queue payloads,
worker administration, and unrelated health tooling.

Keep assistant HTTP operations inside api/assistant.ts and hooks/assistant/.
Assistant jobs belong to the assistant module; do not create a generic frontend
jobs framework.

3. Contracts and transport

Reuse @software/contract for request types, response schemas, enums, pagination,
and endpoint definitions. Add the workspace dependency to the web app.

Do not duplicate API DTOs or introduce a replacement contract system.
Do not import database, infrastructure, server crypto, or service secrets into
the browser.

Implement a small fetch-based client supporting:

- A validated public API base URL using existing Vite environment conventions.
- Explicit authentication context for authenticated operations.
- Correct path encoding and query-string serialization.
- JSON request handling and appropriate success status codes.
- Schema validation of successful responses.
- Parsing the existing API error envelope.
- Network failures, malformed responses, and cancellation.
- AbortSignal propagation from query functions.
- Idempotency headers where required by the contract.

Preserve monetary strings, nullable fields, timestamp formats, concurrency
fields, and string-valued pagination parameters. Do not introduce lossy money
conversions or assume offset pagination.

Do not add a generic CRUD framework, multiple HTTP clients, or Axios unless an
existing requirement makes it necessary.

4. Authentication and scope isolation

Inspect the current authentication contracts before implementation. The
existing API uses bearer sessions; do not assume cookie authentication or
invent a refresh-token endpoint.

Use a dedicated session provider for bearer credentials. Default to in-memory
credential storage and document the resulting reload behavior. Do not add
localStorage/sessionStorage persistence for credentials.

Consume authentication credentials into the session provider and expose
sanitized user/session results to cached hooks. Keep bearer tokens out of query
keys, query/mutation cached results, logs, and URLs.

Handle MFA challenges and one-time secret responses deliberately; do not turn
them into reusable cached reads.

On logout or session replacement:

- Cancel outstanding private reads.
- Clear private cached data and credentials.
- Prevent responses from an older session from updating the new session.
- Ensure a delayed 401 from an old request cannot log out a newer session.

Only authenticated failures associated with the current credential may expire
that session. A permission-denied 403 must remain distinguishable from an
expired session.

Merchant hooks must explicitly capture session identity, merchantId, and mode.
Include all response-affecting scope and filters in query keys, for example:

["session", sessionId, "merchant", merchantId, mode,
 "products", "list", filters]

Never place raw credentials in keys. Prevent previous merchant or mode data
from appearing as placeholder data after switching scope.

Mutations must capture their target scope at submission time. If scope changes
while a request is pending, its completion must update the original scope's
keys rather than the currently selected merchant.

5. Query and mutation behavior

Add TanStack Query using a compatible version and consult its official
documentation for the installed version.

Create one stable QueryClient for the running application and wire its provider
into the existing entry point.

Use typed queryOptions/infiniteQueryOptions factories where appropriate so
hooks and future route prefetching can share definitions.

Provide:

- List and detail queries.
- Cursor pagination using actual nextCursor semantics.
- Distinct keys for ordinary and infinite query results.
- Disabled queries when required scope or identifiers are unavailable.
- Deliberate freshness policies by resource.
- Bounded retries for eligible transient read failures.
- No retries for cancellation, invalid credentials, permission denial,
  validation errors, or malformed contract responses.
- Mutation retries disabled by default.
- Targeted invalidation or validated cache updates after successful writes.

Generate one idempotency key per logical submission before executing the
request. Reuse that key and the same submitted input for retries. Never create
a fresh key inside each transport attempt.

Keep financial outcomes server-authoritative. Avoid optimistic updates that
pretend a payment, refund, payout, invoice, or subscription transition succeeded.

Keep navigation, notifications, dialogs, and form presentation in consumers.
Hooks should return typed results and errors without imposing UI behavior.

6. Assistant behavior

Implement the existing public assistant endpoints:

- Direct chat as a mutation.
- Background job creation as a mutation.
- Job retrieval as a scoped query.
- Polling while a job is queued/running.
- Stop polling on succeeded/failed, access loss, or unavailable scope.

Keep polling bounded and respect relevant retry guidance from the API.

Treat assistant action cards as proposals requiring explicit user confirmation.
Never execute financial actions automatically from an assistant response.

If public voice endpoints and a supported WebSocket protocol are implemented,
place connection and cleanup behavior in a dedicated assistant voice hook.
Use the existing protocol and clean up sockets, audio resources, listeners, and
pending work on cancellation or unmount. Document missing backend capabilities.

Browser code must call public Fastify endpoints, never internal FastAPI routes
or model services.

7. Implementation and verification

Implement the foundation first, then complete modules incrementally:
transport/errors → providers/session → merchant scope → catalogue →
remaining modules → assistant.

Keep existing page appearance and routing while wiring the required providers.
Do not build or redesign product screens as part of this task.

Use established TypeScript, import, formatting, and dependency conventions.
Avoid any, blanket type assertions, disabled lint rules, and unnecessary
abstractions. Update package manifests and pnpm-lock.yaml consistently.

After the implementation, add focused tests using the repository's test tools.
Prioritize:

- Authorization and idempotency headers.
- API errors and response-schema failures.
- Cancellation.
- Session/merchant/mode cache isolation.
- Logout and stale-response races.
- Mutation invalidation and captured target scope.
- Cursor pagination.
- Assistant polling termination.

Do not add repetitive tests that merely mirror trivial wrappers.

Run the relevant checks, including:

pnpm --filter @software/web... build
pnpm --filter @software/web typecheck
pnpm --filter @software/web lint

Add and run a scoped web test command if one does not exist. Run additional
affected-package checks when justified by the changes.

8. Completion

Add apps/web/HOOKS.md documenting:

- Architecture and import boundaries.
- Provider/environment setup.
- Representative query and mutation usage.
- Authentication storage and reload behavior.
- An operation-to-client-function-and-hook coverage table.
- Unsupported endpoints and remaining integration gaps.

Finish with a concise report of:

- What was implemented and the main files changed.
- Operation coverage and exclusions.
- Exact checks run and their results.
- Any unresolved blockers.

Distinguish mocked validation from live backend verification. Do not claim
production readiness from typechecks or synthetic tests.

Proceed autonomously with routine implementation decisions. Do not stop after
a plan, scaffolding, or one example module. Complete all supported operations
within this scope. Do not commit, deploy, run migrations, or modify production
configuration.
