# API modules

Each directory is a feature module (or, for `crypto`, an infrastructure module).
`customers` is the reference layout. `app/routes.ts` mounts the feature routes and
is the source of truth for their registration order. `app/services.ts` constructs
the services. Configured service factories in
`bootstrap/` bind shared clients, queue producers and deployment-specific policies.

## File responsibilities

- `index.ts`: explicit public exports. Code outside a module uses its public index
  or a documented public submodule index, such as `merchants/access/index.js` and
  `auth/identity/index.js`.
- `routes.ts`: registers `@atlas/contract` routes and binds them to handlers.
- `handlers.ts`: translates Fastify requests/replies (params, headers, status codes) to
  service calls.
- `service.ts`: small factory that constructs dependencies, builds the operation groups
  and returns the service object. Exports `create<Name>Service`, `<Name>Service` and
  `<Name>ServiceOptions`.
- `reads.ts`: read operations (`create<Name>ReadService`).
- `stream.ts`: authorized snapshot/progress iterators for a feature's SSE endpoints.
  HTTP framing, headers and connection cleanup stay in the shared transport.
- `writes.ts`: mutations (`create<Name>WriteService`): idempotency, fresh authorization,
  transactions, audit logs.
- `mappers.ts`: database/domain values to existing contract DTOs.
- `access.ts`: module-specific actor/scope and authorization helpers.
- `validation.ts`: identifier, cursor and body parsing that maps to `validation_error`.
- `errors.ts`: domain error to `AppError` mapping.
- `resources.ts`: shared "load or 404" lookups used by both reads and writes.
- `encryption.ts`: field encryption contexts and AAD bound to the merchant and
  resource identity.
- `types.ts`: types shared by several files in the module.

Only create a file when the module has that responsibility. Read-only modules
(`audit-logs`, `ledger`, `settlements`, `wallets`) have `reads.ts` and no `writes.ts`.
A helper used by a single file stays private in that file.

Transport schemas and DTO types come from `@atlas/contract`; database access from
`@atlas/db`. Feature modules do not define their own transport schemas.

## Public exports

`index.ts` exports, where they exist:

- `<name>Routes` and `type <Name>RoutesOptions`
- `create<Name>Service`, `type <Name>Service` and `type <Name>ServiceOptions`

Anything else is exported only when another module or a composition root uses it,
for example `toUserDto` (auth), `toSessionDto` (sessions), `toPaymentDto` (customers),
`createCustomerEncryption` (checkout), the payments/payouts read services and the
chat factories (`bootstrap/chat/`). Do not add a global barrel for all
modules.

## Import rules

- Across modules, import from the target's public `index.js`:
  `import { createUsersService, usersRoutes } from "./modules/users/index.js";`
- Shared layers are also imported through their index: `../../middleware/index.js`,
  `../../idempotency/index.js`, `../../clients/index.js`.
- Inside a module, import sibling files directly. Never import the module's own
  `index.js` from its implementation files.
- Runtime imports flow from `service.ts` to its parts. A part may import a type from
  `service.ts` or `types.ts` with `import type`.
- `verbatimModuleSyntax` is enabled: `import { type X }` still loads the module at
  runtime, so type-only imports must use `import type`.
- Use NodeNext `.js` specifiers. No path aliases.
- Merchant authorization lives in `merchants/access/`, exported through its own
  `index.ts`. Session/principal context and verified-user checks live in
  `auth/identity/`, also exported through its own `index.ts`. Middleware and feature
  services import these helper entrypoints directly; helpers never import middleware
  or their feature's route/service facade. Feature-specific business rules remain local.
- `middleware/` owns request authentication, route-policy orchestration and rate
  limiting. Its types describe the HTTP pipeline; identity types belong to auth.

## Workflow and infrastructure exceptions

- `merchants/access`: shared merchant actors, scope checks, fresh membership/role
  reads, scope validation and transaction-locked authorization. It exposes helpers without routes or
  a service factory; it uses verified-user checks from `auth/identity`. A merchant
  scope is `{ merchantId }` (plus the role for sessions); there is no test/live
  dimension. Financial operations additionally require an approved merchant.
- `auth/identity`: principal/context types, session-principal extraction and fresh
  verified-user reads/locks. Credential parsing and cookie/CSRF handling stay in the
  HTTP middleware.
- `auth`: `service.ts` composes `sessions.ts`, `registration.ts`, `passwords.ts` and
  `verification.ts` over a shared `runtime.ts`. `email.ts` schedules auth emails and is
  exported for `app/runtime.ts`.
- `callbacks`: `receipts.ts` holds the receive workflow (signature verification, storage,
  transactional enqueue). `validation.ts` checks the raw body, and `parser.ts` keeps the
  body as an unparsed buffer for signature verification.
- `chat`: `conversations.ts` (chat, voice tokens) and `tool-calls.ts` (signed tool
  callback) sit on top of `access.ts`, `grants.ts` and `tools.ts`. Background job
  submission lives in `writes.ts`, authorized job/progress reads in `reads.ts`, and
  SSE iteration in `stream.ts`. `bootstrap/chat/service.ts` assembles the service;
  `bootstrap/chat/progress.ts` manages the optional encrypted Redis progress reader.
- `checkout`: `service.ts` composes `origins.ts`, `merchant.ts`, `public.ts`, `stream.ts`,
  `payments.ts` and `links.ts`. `origins.ts` manages approved merchant return domains
  through the same routes, handlers, facade and public index. Checkout sessions and
  origins keep separate database tables and authorization rules.
  `bootstrap/checkout.ts` supplies URLs, redirect-origin reads and the configured
  provider resolver. The shared access middleware uses the checkout authenticator.
  SSE reuses the public read and its restricted DTO.
- `webhooks`: `service.ts` composes `endpoints.ts` and `deliveries.ts`. See
  `webhooks/README.md`.
- `payments`: JSON history uses `createPaymentEventsReadService`; SSE uses
  `createPaymentStreamReadService` and `stream.ts`. Both are composed in `service.ts`,
  so the shared `PaymentsReadService` used by the chat keeps its `list`/`get` shape.
- `payment-links`, `refunds`: `mappers.ts` provides a DTO-mapper factory because mapping
  needs configuration (public base URL) or a database lookup (currency).
- `payouts`: `events.ts` appends public snapshots. New requests enqueue processing
  and outbox publication in the business transaction; cancellations append a
  snapshot and publication wakeup. Replays produce no extra jobs or events.
- `crypto`: infrastructure only. `create.ts` builds crypto utilities from an injected
  key provider; `types.ts` defines its ports. Configuration lives in
  `bootstrap/crypto.ts`, with no HTTP layer.

See `bootstrap/README.md` for required public URL configuration, job producers and
the `configureIntegrations` composition hook. Provider adapters and payout fees
are explicit injected policies; missing policies return unavailable errors.

## Server-sent events

Chat runs, payments, payouts, refunds, invoices, subscriptions, verification cases
and public checkout expose SSE. Contracts live
in each feature's `stream.ts` under `@atlas/contract`. Feature handlers delegate
to `apps/api/src/http/sse/response.ts`; the reusable Node response transport is
`createSseStream` from `@atlas/infra`.

The shared adapter acquires merchant/credential or public checkout/IP capacity
before opening a source. It applies the overall deadline and releases leases on
completion, error, disconnect and shutdown. Feature streams perform an authorized
initial read before sending SSE headers and refresh access on notification wakeups
and fallback reads. The route plugin's `preClose` signal also stops its subscribers. SSE observes stored state; jobs, provider outcomes and money mutations
continue through their existing transactional workflows.

See the [SSE guide](../../../../docs/sse.md) for endpoint paths, event envelopes,
terminal states, reconnect rules, deployment checks and future candidates.
